use std::fs::{File, OpenOptions};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{anyhow, Result};
use garaga_rs::calldata::full_proof_with_hints::zk_honk::{
    get_zk_honk_calldata, HonkVerificationKey, ZKHonkProof,
};
use num_bigint::BigUint;
use serde::Serialize;
use sha2::{Digest, Sha256};
use zk_interface::{ProofPayload, ProofResponse, ProofSystem};

const BN254_MODULUS_DEC: &str =
    "21888242871839275222246405745257275088548364400416034343698204186575808495617";
const MAX_HEADER_B64_BYTES: usize = 256;
const MAX_PAYLOAD_B64_BYTES: usize = 1536;
const MAX_ISS_B64_BYTES: usize = 256;
const MAX_SIGNED_JWT_BYTES: usize = 2048;
const RSA_BYTES: usize = 256;
const RSA_EXP_BYTES: usize = 4;
const BB_CRS_URL: &str = "https://crs.aztec.network/g1.dat";
const BB_CRS_FILENAME: &str = "bn254_g1.dat";
const BB_CRS_BOOTSTRAP_BYTES: u64 = 64_000_000;
const G1_BYTES_PER_POINT: u64 = 64;

#[derive(Debug, Clone)]
pub struct NoirProofInput {
    pub session_pubkey: [u8; 32],
    pub session_expiry: u64,
    pub address_seed: [u8; 32],
    pub iss_b64: Vec<u8>,
    pub iss_index: u64,
    pub iss_payload_index: u64,
    pub iss_index_mod_4: u64,
    pub header_b64: Vec<u8>,
    pub payload_b64: Vec<u8>,
    pub signed_jwt: Vec<u8>,
    pub signature: Vec<u8>,
    pub jwk_modulus: Vec<u8>,
    pub jwk_exponent: Vec<u8>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "snake_case")]
struct NoirProofFixture {
    proof: Vec<String>,
    public_inputs: Vec<String>,
}

pub fn generate_noir_proof(input: NoirProofInput) -> Result<ProofResponse> {
    let bb_crs_path = ensure_tooling()?;

    let (eph_public_key0, eph_public_key1) = split_u256_to_u128(&input.session_pubkey);
    let address_seed = BigUint::from_bytes_be(&input.address_seed);
    let max_epoch = BigUint::from(input.session_expiry);

    let iss_b64_f = sha256_to_field(&input.iss_b64);
    let header_f = sha256_to_field(&input.header_b64);
    let modulus_f = sha256_to_field(&input.jwk_modulus);
    let iss_index_mod_4 = BigUint::from(input.iss_index_mod_4);

    let payload = ProofPayload {
        eph_public_key0: eph_public_key0.to_string(),
        eph_public_key1: eph_public_key1.to_string(),
        address_seed: address_seed.to_string(),
        max_epoch: max_epoch.to_string(),
        iss_b64_f: iss_b64_f.to_string(),
        iss_index_mod_4: iss_index_mod_4.to_string(),
        header_f: header_f.to_string(),
        modulus_f: modulus_f.to_string(),
    };

    let noir_dir = noir_project_dir()?;
    let target_dir = noir_dir.join("target");
    let artifacts_dir = target_dir.join("noir_artifacts");
    std::fs::create_dir_all(&artifacts_dir)?;

    let run_id = unique_run_id()?;
    let prover_name = format!("Prover_{run_id}");
    let prover_path = noir_dir.join(format!("{prover_name}.toml"));
    let witness_name = format!("witness_{run_id}");

    let proof_dir = target_dir.join("noir_proofs").join(&run_id);
    std::fs::create_dir_all(&proof_dir)?;

    let prover_toml = build_prover_toml(
        &input,
        &payload,
        &input.session_pubkey,
        input.session_expiry,
        &input.address_seed,
    )?;
    std::fs::write(&prover_path, prover_toml)?;

    let result = (|| -> Result<ProofResponse> {
        ensure_circuit_built(&noir_dir, &target_dir)?;
        ensure_bb_crs_for_circuit(&target_dir, &bb_crs_path)?;
        let vk_path = ensure_vk_cached(&target_dir, &artifacts_dir, &bb_crs_path)?;
        run_nargo_execute(&noir_dir, &prover_name, &witness_name)?;
        run_bb_prove(&target_dir, &proof_dir, &witness_name, &vk_path, &bb_crs_path)?;
        run_bb_verify(&proof_dir, &vk_path, &bb_crs_path)?;

        let public_inputs_bytes = std::fs::read(proof_dir.join("public_inputs"))?;
        let public_inputs_from_bb = bytes_to_fields_decimal(&public_inputs_bytes)?;
        if public_inputs_from_bb.len() != 8 {
            return Err(anyhow!(
                "unexpected public input count: {}",
                public_inputs_from_bb.len()
            ));
        }

        let expected_public_inputs = vec![
            payload.eph_public_key0.clone(),
            payload.eph_public_key1.clone(),
            payload.address_seed.clone(),
            payload.max_epoch.clone(),
            payload.iss_b64_f.clone(),
            payload.iss_index_mod_4.clone(),
            payload.header_f.clone(),
            payload.modulus_f.clone(),
        ];

        if public_inputs_from_bb != expected_public_inputs {
            return Err(anyhow!(
                "public inputs mismatch: expected {:?}, got {:?}",
                expected_public_inputs,
                public_inputs_from_bb
            ));
        }

        let proof = build_noir_calldata(&proof_dir, &vk_path)?;
        write_proof_fixture(&proof_dir, &proof, &public_inputs_from_bb)?;

        Ok(ProofResponse {
            proof,
            public_inputs: public_inputs_from_bb,
            payload,
            proof_system: Some(ProofSystem::Noir),
        })
    })();

    // Best-effort cleanup of per-run prover file (both success and failure paths).
    let _ = std::fs::remove_file(&prover_path);
    result
}

fn ensure_tooling() -> Result<PathBuf> {
    let nargo_bin = resolve_nargo_bin()?;
    let bb_bin = resolve_bb_bin()?;

    ensure_command_exists(&nargo_bin, "nargo")?;
    ensure_command_exists(&bb_bin, "bb")?;
    ensure_bb_crs_available(BB_CRS_BOOTSTRAP_BYTES)
}

fn resolve_nargo_bin() -> Result<String> {
    resolve_tool_bin("NARGO_BIN", "nargo", ".nargo/bin/nargo", "nargo")
}

fn resolve_bb_bin() -> Result<String> {
    resolve_tool_bin("BB_BIN", "bb", ".bb/bb", "bb")
}

fn ensure_bb_crs_for_circuit(target_dir: &Path, crs_dir: &Path) -> Result<()> {
    let required_bytes = estimate_required_bn254_g1_bytes(target_dir)?;
    ensure_bb_crs_min_bytes(&crs_dir.join(BB_CRS_FILENAME), required_bytes)
}

fn estimate_required_bn254_g1_bytes(target_dir: &Path) -> Result<u64> {
    let bb_bin = resolve_bb_bin()?;
    let output = Command::new(bb_bin)
        .arg("gates")
        .arg("-b")
        .arg(target_dir.join("noir.json"))
        .output()
        .map_err(|err| anyhow!("failed to run bb gates for CRS estimation: {err}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "bb gates failed while estimating CRS requirements: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let json_start = stdout
        .find('{')
        .ok_or_else(|| anyhow!("failed to parse bb gates output for circuit size"))?;
    let gates_json: serde_json::Value = serde_json::from_str(&stdout[json_start..])
        .map_err(|err| anyhow!("failed to decode bb gates json: {err}"))?;
    let circuit_size = gates_json
        .get("functions")
        .and_then(|v| v.get(0))
        .and_then(|v| v.get("circuit_size"))
        .and_then(|v| v.as_u64())
        .ok_or_else(|| anyhow!("bb gates output missing functions[0].circuit_size"))?;

    let subgroup_size = circuit_size.next_power_of_two();
    let required_bytes = subgroup_size.saturating_mul(G1_BYTES_PER_POINT);
    Ok(required_bytes.max(BB_CRS_BOOTSTRAP_BYTES))
}

fn ensure_bb_crs_available(min_required_bytes: u64) -> Result<PathBuf> {
    let crs_dir = resolve_or_default_bb_crs_path()?;
    std::fs::create_dir_all(&crs_dir)?;
    ensure_bb_crs_min_bytes(&crs_dir.join(BB_CRS_FILENAME), min_required_bytes)?;
    Ok(crs_dir)
}

fn ensure_bb_crs_min_bytes(crs_file: &Path, min_required_bytes: u64) -> Result<()> {
    let min_bytes_override = std::env::var("BB_CRS_MIN_BYTES")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value > 0);
    let required_bytes = min_bytes_override
        .map(|value| value.max(min_required_bytes))
        .unwrap_or(min_required_bytes);
    bootstrap_bb_crs_slice(crs_file, required_bytes)
}

fn resolve_or_default_bb_crs_path() -> Result<PathBuf> {
    if let Ok(value) = std::env::var("BB_CRS_PATH") {
        if !value.trim().is_empty() {
            return Ok(PathBuf::from(value));
        }
    }

    let home = std::env::var("HOME")
        .map_err(|_| anyhow!("HOME not set; provide BB_CRS_PATH to locate bb CRS directory"))?;
    Ok(PathBuf::from(home).join(".bb").join("crs"))
}

fn bootstrap_bb_crs_slice(target_file: &Path, bytes: u64) -> Result<()> {
    if !command_available("curl") {
        return Err(anyhow!(
            "missing {BB_CRS_FILENAME}; install curl or pre-download CRS and set BB_CRS_PATH"
        ));
    }

    if bytes == 0 {
        return Err(anyhow!("invalid CRS bootstrap byte length"));
    }

    let current_size = std::fs::metadata(target_file)
        .map(|meta| meta.len())
        .unwrap_or(0);
    if current_size >= bytes {
        return Ok(());
    }

    let tmp_file = target_file.with_extension("download");
    let range = format!("{current_size}-{}", bytes - 1);
    let output = Command::new("curl")
        .arg("-L")
        .arg("--fail")
        .arg("--silent")
        .arg("--show-error")
        .arg("--range")
        .arg(&range)
        .arg("--output")
        .arg(&tmp_file)
        .arg(BB_CRS_URL)
        .output()
        .map_err(|err| anyhow!("failed to run curl for CRS bootstrap: {err}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow!(
            "failed to bootstrap {BB_CRS_FILENAME} from {BB_CRS_URL}: {stderr}"
        ));
    }

    let downloaded = std::fs::metadata(&tmp_file)?.len();
    let expected = bytes - current_size;
    if downloaded < expected {
        return Err(anyhow!(
            "downloaded CRS slice is too small: got {downloaded} bytes, expected at least {expected}"
        ));
    }

    if current_size == 0 {
        std::fs::rename(tmp_file, target_file)?;
    } else {
        let mut out = OpenOptions::new()
            .create(true)
            .append(true)
            .open(target_file)?;
        let mut part = File::open(&tmp_file)?;
        std::io::copy(&mut part, &mut out)?;
        std::fs::remove_file(tmp_file)?;
    }

    Ok(())
}

fn resolve_tool_bin(env_key: &str, default_name: &str, home_fallback: &str, label: &str) -> Result<String> {
    if let Ok(value) = std::env::var(env_key) {
        if !value.trim().is_empty() {
            return Ok(value);
        }
    }

    if command_available(default_name) {
        return Ok(default_name.to_string());
    }

    if let Ok(home) = std::env::var("HOME") {
        let fallback = PathBuf::from(home).join(home_fallback);
        if let Some(path) = fallback.to_str() {
            if command_available(path) {
                return Ok(path.to_string());
            }
        }
    }

    Err(anyhow!(
        "{label} not found in PATH; set {env_key} or install {label}"
    ))
}

fn command_available(cmd: &str) -> bool {
    Command::new(cmd)
        .arg("--version")
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

fn ensure_command_exists(cmd: &str, label: &str) -> Result<()> {
    let output = Command::new(cmd)
        .arg("--help")
        .output()
        .map_err(|err| anyhow!("failed to execute {label}: {err}"))?;
    if !output.status.success() {
        return Err(anyhow!(
            "{label} not available (exit {}): {}",
            output.status,
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    Ok(())
}

fn noir_project_dir() -> Result<PathBuf> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let noir_dir = manifest_dir
        .parent()
        .ok_or_else(|| anyhow!("missing noir script parent"))?
        .to_path_buf();
    Ok(noir_dir)
}

fn unique_run_id() -> Result<String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| anyhow!("system time error: {err}"))?;
    Ok(format!("{}", now.as_nanos()))
}

fn build_prover_toml(
    input: &NoirProofInput,
    payload: &ProofPayload,
    session_pubkey: &[u8; 32],
    session_expiry: u64,
    address_seed: &[u8; 32],
) -> Result<String> {
    let header_b64_bytes =
        right_pad_bytes(&input.header_b64, MAX_HEADER_B64_BYTES, "header_b64")?;
    let payload_b64_bytes =
        right_pad_bytes(&input.payload_b64, MAX_PAYLOAD_B64_BYTES, "payload_b64")?;
    let iss_b64_bytes = right_pad_bytes(&input.iss_b64, MAX_ISS_B64_BYTES, "iss_b64")?;
    let signed_jwt_bytes =
        right_pad_bytes(&input.signed_jwt, MAX_SIGNED_JWT_BYTES, "signed_jwt")?;
    let signature_bytes = left_pad_bytes(&input.signature, RSA_BYTES, "signature")?;
    let jwk_modulus_bytes = left_pad_bytes(&input.jwk_modulus, RSA_BYTES, "jwk_modulus")?;
    let jwk_exponent_bytes =
        left_pad_bytes(&input.jwk_exponent, RSA_EXP_BYTES, "jwk_exponent")?;

    let mut table = toml::map::Map::new();

    table.insert(
        "eph_public_key0".to_string(),
        toml::Value::String(payload.eph_public_key0.clone()),
    );
    table.insert(
        "eph_public_key1".to_string(),
        toml::Value::String(payload.eph_public_key1.clone()),
    );
    table.insert(
        "address_seed".to_string(),
        toml::Value::String(payload.address_seed.clone()),
    );
    table.insert(
        "max_epoch".to_string(),
        toml::Value::String(payload.max_epoch.clone()),
    );
    table.insert(
        "iss_b64_f".to_string(),
        toml::Value::String(payload.iss_b64_f.clone()),
    );
    table.insert(
        "iss_index_mod_4".to_string(),
        toml::Value::String(payload.iss_index_mod_4.clone()),
    );
    table.insert(
        "iss_index".to_string(),
        toml::Value::String(input.iss_index.to_string()),
    );
    table.insert(
        "iss_payload_index".to_string(),
        toml::Value::String(input.iss_payload_index.to_string()),
    );
    table.insert(
        "header_f".to_string(),
        toml::Value::String(payload.header_f.clone()),
    );
    table.insert(
        "modulus_f".to_string(),
        toml::Value::String(payload.modulus_f.clone()),
    );

    table.insert(
        "session_pubkey_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(session_pubkey)),
    );
    table.insert(
        "session_expiry".to_string(),
        toml::Value::String(session_expiry.to_string()),
    );
    table.insert(
        "address_seed_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(address_seed)),
    );

    table.insert(
        "header_b64_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(&header_b64_bytes)),
    );
    table.insert(
        "header_b64_len".to_string(),
        toml::Value::String(input.header_b64.len().to_string()),
    );
    table.insert(
        "payload_b64_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(&payload_b64_bytes)),
    );
    table.insert(
        "payload_b64_len".to_string(),
        toml::Value::String(input.payload_b64.len().to_string()),
    );
    table.insert(
        "iss_b64_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(&iss_b64_bytes)),
    );
    table.insert(
        "iss_b64_len".to_string(),
        toml::Value::String(input.iss_b64.len().to_string()),
    );
    table.insert(
        "signed_jwt_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(&signed_jwt_bytes)),
    );
    table.insert(
        "signed_jwt_len".to_string(),
        toml::Value::String(input.signed_jwt.len().to_string()),
    );
    table.insert(
        "signature_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(&signature_bytes)),
    );
    table.insert(
        "jwk_modulus_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(&jwk_modulus_bytes)),
    );
    table.insert(
        "jwk_exponent_bytes".to_string(),
        toml::Value::Array(bytes_to_toml_array(&jwk_exponent_bytes)),
    );

    let value = toml::Value::Table(table);
    Ok(toml::to_string(&value)?)
}

fn bytes_to_toml_array(bytes: &[u8]) -> Vec<toml::Value> {
    bytes
        .iter()
        .map(|value| toml::Value::Integer(i64::from(*value)))
        .collect()
}

fn right_pad_bytes(input: &[u8], target_len: usize, label: &str) -> Result<Vec<u8>> {
    if input.len() > target_len {
        return Err(anyhow!(
            "{label} length {} exceeds max {}",
            input.len(),
            target_len
        ));
    }

    let mut out = vec![0_u8; target_len];
    out[..input.len()].copy_from_slice(input);
    Ok(out)
}

fn left_pad_bytes(input: &[u8], target_len: usize, label: &str) -> Result<Vec<u8>> {
    if input.len() > target_len {
        return Err(anyhow!(
            "{label} length {} exceeds max {}",
            input.len(),
            target_len
        ));
    }

    let mut out = vec![0_u8; target_len];
    let start = target_len - input.len();
    out[start..].copy_from_slice(input);
    Ok(out)
}

fn run_nargo_execute(noir_dir: &Path, prover_name: &str, witness_name: &str) -> Result<()> {
    let nargo_bin = resolve_nargo_bin()?;
    let output = Command::new(nargo_bin)
        .current_dir(noir_dir)
        .arg("execute")
        .arg(witness_name)
        .arg("--prover-name")
        .arg(prover_name)
        .output()
        .map_err(|err| anyhow!("failed to run nargo execute: {err}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "nargo execute failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    Ok(())
}

fn run_nargo_build(noir_dir: &Path) -> Result<()> {
    let nargo_bin = resolve_nargo_bin()?;
    let output = Command::new(nargo_bin)
        .current_dir(noir_dir)
        .arg("build")
        .output()
        .map_err(|err| anyhow!("failed to run nargo build: {err}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "nargo build failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    Ok(())
}

fn ensure_circuit_built(noir_dir: &Path, target_dir: &Path) -> Result<()> {
    let circuit_path = target_dir.join("noir.json");
    if circuit_path.exists() && !is_noir_source_newer(noir_dir, &circuit_path)? {
        return Ok(());
    }
    run_nargo_build(noir_dir)
}

fn is_noir_source_newer(noir_dir: &Path, artifact_path: &Path) -> Result<bool> {
    let artifact_mtime = std::fs::metadata(artifact_path)?.modified()?;
    let nargo_toml = noir_dir.join("Nargo.toml");
    if std::fs::metadata(&nargo_toml)?.modified()? > artifact_mtime {
        return Ok(true);
    }
    dir_has_newer_nr_file(&noir_dir.join("src"), artifact_mtime)
}

fn dir_has_newer_nr_file(dir: &Path, artifact_mtime: std::time::SystemTime) -> Result<bool> {
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let meta = entry.metadata()?;
        if meta.is_dir() {
            if dir_has_newer_nr_file(&path, artifact_mtime)? {
                return Ok(true);
            }
        } else if path.extension().and_then(|ext| ext.to_str()) == Some("nr") {
            if meta.modified()? > artifact_mtime {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

fn ensure_vk_cached(target_dir: &Path, artifacts_dir: &Path, crs_path: &Path) -> Result<PathBuf> {
    let circuit_path = target_dir.join("noir.json");
    let vk_path = artifacts_dir.join("vk");

    let needs_regen = if !vk_path.exists() {
        true
    } else {
        let circuit_mtime = std::fs::metadata(&circuit_path)?.modified()?;
        let vk_mtime = std::fs::metadata(&vk_path)?.modified()?;
        vk_mtime < circuit_mtime
    };

    if needs_regen {
        run_bb_write_vk(target_dir, artifacts_dir, crs_path)?;
    }

    Ok(vk_path)
}

fn run_bb_write_vk(target_dir: &Path, output_dir: &Path, crs_path: &Path) -> Result<()> {
    let bb_bin = resolve_bb_bin()?;
    let circuit_path = target_dir.join("noir.json");
    let mut cmd = Command::new(bb_bin);
    cmd.arg("write_vk")
        .arg("-s")
        .arg("ultra_honk")
        .arg("-b")
        .arg(circuit_path)
        .arg("-o")
        // bb writes `vk` and `vk_hash` under the provided output directory.
        .arg(output_dir)
        .arg("--oracle_hash")
        .arg("keccak")
        .arg("-c")
        .arg(crs_path);
    let output = cmd
        .output()
        .map_err(|err| anyhow!("failed to run bb write_vk: {err}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "bb write_vk failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    Ok(())
}

fn run_bb_prove(
    target_dir: &Path,
    output_dir: &Path,
    witness_name: &str,
    vk_path: &Path,
    crs_path: &Path,
) -> Result<()> {
    let bb_bin = resolve_bb_bin()?;
    let circuit_path = target_dir.join("noir.json");
    let witness_path = target_dir.join(format!("{witness_name}.gz"));

    let mut cmd = Command::new(bb_bin);
    cmd.arg("prove")
        .arg("-s")
        .arg("ultra_honk")
        .arg("-b")
        .arg(circuit_path)
        .arg("-w")
        .arg(witness_path)
        .arg("-k")
        .arg(vk_path)
        .arg("--oracle_hash")
        .arg("keccak")
        .arg("-o")
        .arg(output_dir)
        .arg("-c")
        .arg(crs_path);
    let output = cmd
        .output()
        .map_err(|err| anyhow!("failed to run bb prove: {err}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "bb prove failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    Ok(())
}

fn run_bb_verify(output_dir: &Path, vk_path: &Path, crs_path: &Path) -> Result<()> {
    let bb_bin = resolve_bb_bin()?;
    let proof_path = output_dir.join("proof");
    let public_inputs_path = output_dir.join("public_inputs");

    let mut cmd = Command::new(bb_bin);
    cmd.arg("verify")
        .arg("-s")
        .arg("ultra_honk")
        .arg("-k")
        .arg(vk_path)
        .arg("-p")
        .arg(proof_path)
        .arg("-i")
        .arg(public_inputs_path)
        .arg("--oracle_hash")
        .arg("keccak")
        .arg("-c")
        .arg(crs_path);
    let output = cmd
        .output()
        .map_err(|err| anyhow!("failed to run bb verify: {err}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "bb verify failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    Ok(())
}

fn build_noir_calldata(output_dir: &Path, vk_path: &Path) -> Result<Vec<String>> {
    let vk_bytes = std::fs::read(vk_path)?;
    let vk = HonkVerificationKey::from_bytes(&vk_bytes)
        .map_err(|err| anyhow!("failed to parse honk vk: {err}"))?;

    let proof_bytes = std::fs::read(output_dir.join("proof"))?;
    let public_inputs_bytes = std::fs::read(output_dir.join("public_inputs"))?;
    let proof = ZKHonkProof::from_bytes(&proof_bytes, &public_inputs_bytes, vk.log_circuit_size)
        .map_err(|err| anyhow!("failed to parse honk proof: {err}"))?;

    let calldata = get_zk_honk_calldata(&proof, &vk)
        .map_err(|err| anyhow!("failed to build honk calldata: {err}"))?;
    let calldata = trim_starknet_length_prefix(calldata);

    Ok(calldata
        .into_iter()
        .map(|value| format!("0x{:x}", value))
        .collect())
}

fn trim_starknet_length_prefix(mut calldata: Vec<BigUint>) -> Vec<BigUint> {
    // garaga_rs emits starkli-style calldata for Honk: [len, ...payload].
    // Our SumoLogin ABI passes `proof: Array<felt252>` and re-serializes it as Span,
    // so we must store payload-only here (without the outer Starknet length word).
    if calldata.len() > 1 {
        let prefix = calldata[0].to_string();
        if let Ok(expected_len) = prefix.parse::<usize>() {
            if expected_len + 1 == calldata.len() {
                calldata.remove(0);
            }
        }
    }
    calldata
}

fn bytes_to_fields_decimal(bytes: &[u8]) -> Result<Vec<String>> {
    const FIELD_SIZE: usize = 32;
    if bytes.len() % FIELD_SIZE != 0 {
        return Err(anyhow!(
            "byte length {} not multiple of {FIELD_SIZE}",
            bytes.len()
        ));
    }

    Ok(bytes
        .chunks(FIELD_SIZE)
        .map(|chunk| BigUint::from_bytes_be(chunk).to_string())
        .collect())
}

fn write_proof_fixture(output_dir: &Path, proof: &[String], public_inputs: &[String]) -> Result<()> {
    let fixture = NoirProofFixture {
        proof: proof.to_vec(),
        public_inputs: public_inputs.to_vec(),
    };

    let fixture_path = output_dir.join("proof_fixture.json");
    std::fs::write(fixture_path, serde_json::to_string_pretty(&fixture)?)?;
    Ok(())
}

fn split_u256_to_u128(bytes: &[u8; 32]) -> (BigUint, BigUint) {
    let high = BigUint::from_bytes_be(&bytes[0..16]);
    let low = BigUint::from_bytes_be(&bytes[16..32]);
    (high, low)
}

fn sha256_to_field(input: &[u8]) -> BigUint {
    let digest = Sha256::digest(input);
    reduce_mod_bn254(&digest)
}

fn reduce_mod_bn254(bytes: &[u8]) -> BigUint {
    let modulus = bn254_modulus();
    let value = BigUint::from_bytes_be(bytes);
    value % modulus
}

fn bn254_modulus() -> BigUint {
    BigUint::parse_bytes(BN254_MODULUS_DEC.as_bytes(), 10)
        .expect("bn254 modulus")
}
