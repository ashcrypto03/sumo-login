use std::path::PathBuf;
use std::process::Command;

use anyhow::{anyhow, Result};
use num_bigint::BigUint;
use serde::Serialize;
use sp1_sdk::{include_elf, HashableKey, ProverClient, SP1ProofWithPublicValues, SP1Stdin};
use sumo_lib::{decode_public_inputs, ProofInput, U256Bytes};
use zk_interface::{ProofPayload, ProofResponse, ProofSystem};

pub const SUMO_ELF: &[u8] = include_elf!("sumo-program");

#[derive(Debug, Serialize)]
#[serde(rename_all = "snake_case")]
struct SumoProofFixture {
    vkey: String,
    public_values: String,
    proof: String,
}

pub fn program_vkey() -> Result<String> {
    let client = ProverClient::from_env();
    let (_, vk) = client.setup(SUMO_ELF);
    Ok(vk.bytes32())
}

pub fn generate_proof(input: ProofInput) -> Result<ProofResponse> {
    let client = ProverClient::from_env();

    let mut stdin = SP1Stdin::new();
    stdin.write(&input);

    println!("Generating SP1 Groth16 proof...");

    let (pk, vk) = client.setup(SUMO_ELF);
    let proof = client.prove(&pk, &stdin).groth16().run()?;

    client.verify(&proof, &vk)?;

    println!("Proof generated & verified successfully.");

    let public_values = proof.public_values.to_vec();
    let decoded = decode_public_inputs(&public_values)
        .ok_or_else(|| anyhow!("unexpected public values length"))?;

    let payload = ProofPayload {
        eph_public_key0: u256_bytes_to_decimal(&decoded.eph_public_key0),
        eph_public_key1: u256_bytes_to_decimal(&decoded.eph_public_key1),
        address_seed: u256_bytes_to_decimal(&decoded.address_seed),
        max_epoch: u256_bytes_to_decimal(&decoded.max_epoch),
        iss_b64_f: u256_bytes_to_decimal(&decoded.iss_b64_f),
        iss_index_mod_4: u256_bytes_to_decimal(&decoded.iss_index_in_payload_mod_4),
        header_f: u256_bytes_to_decimal(&decoded.header_f),
        modulus_f: u256_bytes_to_decimal(&decoded.modulus_f),
    };

    let public_inputs = vec![
        payload.eph_public_key0.clone(),
        payload.eph_public_key1.clone(),
        payload.address_seed.clone(),
        payload.max_epoch.clone(),
        payload.iss_b64_f.clone(),
        payload.iss_index_mod_4.clone(),
        payload.header_f.clone(),
        payload.modulus_f.clone(),
    ];

    let proof_calldata = build_garaga_calldata(&proof, &vk.bytes32())?;
    write_proof_artifacts(&proof, &vk, &proof_calldata)?;

    Ok(ProofResponse {
        proof: proof_calldata,
        public_inputs,
        payload,
        proof_system: Some(ProofSystem::Sp1),
    })
}

fn build_garaga_calldata(proof: &SP1ProofWithPublicValues, vkey_hex: &str) -> Result<Vec<String>> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let script_path = manifest_dir.join("scripts/garaga_sp1_calldata.py");
    let vk_json_path = manifest_dir.join("assets/vk_sp1.json");

    let proof_hex = format!("0x{}", hex::encode(proof.bytes()));
    let public_values_hex = format!("0x{}", hex::encode(proof.public_values.as_slice()));

    let python_bin = std::env::var("GARAGA_PYTHON_BIN").unwrap_or_else(|_| "python3".to_string());
    let mut cmd = Command::new(python_bin);
    if let Some(garaga_path) = resolve_garaga_path() {
        cmd.env("GARAGA_PYTHON_PATH", garaga_path);
    }
    let output = cmd
        .arg(script_path)
        .arg("--vk-json")
        .arg(vk_json_path)
        .arg("--vkey")
        .arg(vkey_hex)
        .arg("--public-values")
        .arg(public_values_hex)
        .arg("--proof")
        .arg(proof_hex)
        .output()
        .map_err(|err| anyhow!("failed to run garaga script: {err}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "garaga script failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    let stdout = String::from_utf8(output.stdout)?;
    let calldata: Vec<String> = serde_json::from_str(stdout.trim())?;
    Ok(calldata)
}

fn resolve_garaga_path() -> Option<PathBuf> {
    if let Ok(path) = std::env::var("GARAGA_PYTHON_PATH") {
        if !path.trim().is_empty() {
            let candidate = PathBuf::from(path);
            if candidate.join("garaga").is_dir() {
                return Some(candidate);
            }
        }
    }

    let home = std::env::var("HOME").ok()?;
    let roots = [
        PathBuf::from(format!(
            "{home}/Library/Caches/com.swmansion.scarb/registry/git/checkouts"
        )),
        PathBuf::from(format!("{home}/.cache/scarb/registry/git/checkouts")),
        PathBuf::from(format!("{home}/.scarb/registry/git/checkouts")),
    ];

    for root in roots {
        if !root.is_dir() {
            continue;
        }
        let entries = std::fs::read_dir(root).ok()?;
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with("garaga-") {
                continue;
            }
            let repo_path = entry.path();
            let commits = std::fs::read_dir(&repo_path).ok()?;
            for commit in commits.flatten() {
                let hydra = commit.path().join("hydra");
                if hydra.join("garaga").is_dir() {
                    return Some(hydra);
                }
            }
        }
    }

    None
}

fn u256_bytes_to_decimal(bytes: &U256Bytes) -> String {
    BigUint::from_bytes_be(bytes).to_str_radix(10)
}

fn proofs_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../proofs")
}

fn write_proof_artifacts(
    proof: &SP1ProofWithPublicValues,
    vk: &sp1_sdk::SP1VerifyingKey,
    proof_calldata: &[String],
) -> Result<()> {
    let proofs_dir = proofs_dir();
    std::fs::create_dir_all(&proofs_dir)?;

    let fixture = SumoProofFixture {
        vkey: vk.bytes32().to_string(),
        public_values: format!("0x{}", hex::encode(proof.public_values.as_slice())),
        proof: format!("0x{}", hex::encode(proof.bytes())),
    };

    std::fs::write(
        proofs_dir.join("proof.json"),
        serde_json::to_string_pretty(&fixture)?,
    )?;

    std::fs::write(
        proofs_dir.join("calldata.json"),
        serde_json::to_string_pretty(&proof_calldata)?,
    )?;

    let calldata_txt = format!("{}\n", proof_calldata.join("\n"));
    std::fs::write(proofs_dir.join("calldata.txt"), calldata_txt)?;

    Ok(())
}
