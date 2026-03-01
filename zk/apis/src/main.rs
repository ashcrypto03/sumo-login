use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use actix_cors::Cors;
use actix_web::{web, App, HttpResponse, HttpServer, Responder};
use anyhow::{anyhow, Result};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use clap::Parser;
use num_bigint::BigUint;
use once_cell::sync::Lazy;
use rsa::pkcs1v15::{Signature, VerifyingKey};
use rsa::signature::Verifier;
use rsa::{BigUint as RsaBigUint, RsaPublicKey};
use serde::Deserialize;
use serde_json::Value;
use sha2::Sha256;
use sumo_lib::ProofInput;
use sumo_noir_script::{generate_noir_proof, NoirProofInput};
use sumo_script::generate_proof;
use zk_interface::{ProofRequest, ProofResponse, ProofSystem};

#[derive(Parser, Debug)]
#[command(author, version, about)]
struct Args {
    #[arg(long, env = "PROVER_PORT", default_value = "3001")]
    port: u16,

    #[arg(long, env = "JWKS_CACHE_TTL", default_value = "3600")]
    jwks_cache_ttl: u64,

    #[arg(long, env = "GOOGLE_CLIENT_ID")]
    google_client_id: Option<String>,

    #[arg(long, env = "GOOGLE_CLIENT_SECRET")]
    google_client_secret: Option<String>,
}

#[derive(Clone, Debug)]
struct CachedJwks {
    fetched_at: Instant,
    keys: Vec<JwkKey>,
}

static JWKS_CACHE: Lazy<Mutex<HashMap<String, CachedJwks>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

#[derive(Clone, Debug, Deserialize)]
struct Jwks {
    keys: Vec<JwkKey>,
}

#[derive(Clone, Debug, Deserialize)]
struct JwkKey {
    kid: Option<String>,
    kty: Option<String>,
    n: Option<String>,
    e: Option<String>,
}

#[derive(Clone, Debug)]
struct GoogleConfig {
    client_id: Option<String>,
    client_secret: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoogleRefreshRequest {
    refresh_token: String,
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResponse {
    id_token: Option<String>,
    expires_in: Option<u64>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Clone)]
struct JwtParts {
    header_b64: String,
    payload_b64: String,
    payload_str: String,
    signature_b64: String,
    iss: String,
    kid: Option<String>,
}

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    env_logger::init();
    ensure_tmpdir();
    ensure_docker_platform();
    let args = Args::parse();

    log::info!("Prover API listening on 0.0.0.0:{}", args.port);

    HttpServer::new(move || {
        let cors = Cors::default()
            .allow_any_origin()
            .allow_any_method()
            .allow_any_header();
        App::new()
            .wrap(cors)
            .app_data(web::Data::new(args.jwks_cache_ttl))
            .app_data(web::Data::new(GoogleConfig {
                client_id: args.google_client_id.clone(),
                client_secret: args.google_client_secret.clone(),
            }))
            .route("/health", web::get().to(health))
            .route("/prove", web::post().to(prove))
            .route("/oauth/google/refresh", web::post().to(google_refresh))
    })
    .workers(4)
    .bind(("0.0.0.0", args.port))?
    .run()
    .await
}

fn ensure_tmpdir() {
    let needs_override = match std::env::var("TMPDIR") {
        Ok(value) => value.contains("/var/folders"),
        Err(_) => true,
    };

    if !needs_override {
        return;
    }

    let home = match std::env::var("HOME") {
        Ok(value) => value,
        Err(_) => return,
    };

    let path = PathBuf::from(home).join(".sp1").join("tmp");
    if let Err(err) = std::fs::create_dir_all(&path) {
        log::warn!("failed to create TMPDIR {:?}: {err}", path);
        return;
    }

    std::env::set_var("TMPDIR", &path);
    log::info!("TMPDIR set to {:?}", path);
}

fn ensure_docker_platform() {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        if std::env::var("DOCKER_DEFAULT_PLATFORM").is_err() {
            std::env::set_var("DOCKER_DEFAULT_PLATFORM", "linux/amd64");
            log::info!("DOCKER_DEFAULT_PLATFORM set to linux/amd64");
        }
    }
}

async fn health() -> impl Responder {
    HttpResponse::Ok().body("ok")
}

async fn prove(
    ttl: web::Data<u64>,
    payload: web::Json<ProofRequest>,
) -> impl Responder {
    let ttl = ttl.clone();
    let request_val = payload.clone();
    let proof_system = payload
        .proof_system
        .clone()
        .unwrap_or(ProofSystem::Sp1);
    
    // Save request to proofs folder
    save_to_proofs("api_request.json", &serde_json::to_string_pretty(&*payload).unwrap_or_default());

    match proof_system {
        ProofSystem::Sp1 => match build_proof_input(&payload, **ttl).await {
            Ok(input) => match tokio::task::spawn_blocking(move || generate_proof(input)).await {
                Ok(Ok(response)) => {
                    save_to_proofs(
                        "api_response.json",
                        &serde_json::to_string_pretty(&response).unwrap_or_default(),
                    );
                    save_contract_call(&request_val, &response);
                    HttpResponse::Ok().json(response)
                }
                Ok(Err(err)) => {
                    log::error!("SP1 proof generation failed: {err}");
                    HttpResponse::InternalServerError().body(err.to_string())
                }
                Err(err) => {
                    log::error!("SP1 proof task failed: {err}");
                    HttpResponse::InternalServerError().body("proof task failed")
                }
            },
            Err(err) => {
                log::warn!("invalid SP1 request: {err}");
                HttpResponse::BadRequest().body(err.to_string())
            }
        },
        ProofSystem::Noir => match build_noir_input(&payload, **ttl).await {
            Ok(input) => match tokio::task::spawn_blocking(move || generate_noir_proof(input)).await
            {
                Ok(Ok(response)) => {
                    save_to_proofs(
                        "api_response.json",
                        &serde_json::to_string_pretty(&response).unwrap_or_default(),
                    );
                    save_contract_call(&request_val, &response);
                    HttpResponse::Ok().json(response)
                }
                Ok(Err(err)) => {
                    log::error!("Noir proof generation failed: {err}");
                    HttpResponse::InternalServerError().body(err.to_string())
                }
                Err(err) => {
                    log::error!("Noir proof task failed: {err}");
                    HttpResponse::InternalServerError().body("proof task failed")
                }
            },
            Err(err) => {
                log::warn!("invalid Noir request: {err}");
                HttpResponse::BadRequest().body(err.to_string())
            }
        },
    }
}

fn save_to_proofs(filename: &str, content: &str) {
    let manifest_dir = env!("CARGO_MANIFEST_DIR");
    let proofs_dir = PathBuf::from(manifest_dir).join("../../proofs");
    let _ = std::fs::create_dir_all(&proofs_dir);
    let _ = std::fs::write(proofs_dir.join(filename), content);
}

fn save_contract_call(request: &ProofRequest, response: &ProofResponse) {
    let proof_system = response.proof_system.clone().unwrap_or(ProofSystem::Sp1);
    let proof_system_value = match proof_system {
        ProofSystem::Sp1 => 0_u8,
        ProofSystem::Noir => 1_u8,
    };
    let contract_call = serde_json::json!({
        "entrypoint": "deploy_account",
        "calldata": {
            "proof": response.proof,
            "proof_system": proof_system_value,
            "eph_public_key0": response.payload.eph_public_key0,
            "eph_public_key1": response.payload.eph_public_key1,
            "payload_address_seed": response.payload.address_seed,
            "max_epoch": response.payload.max_epoch,
            "iss_b64_F": response.payload.iss_b64_f,
            "iss_index_in_payload_mod_4": response.payload.iss_index_mod_4,
            "header_F": response.payload.header_f,
            "modulus_F": response.payload.modulus_f,
            "session_pubkey": request.session_pubkey,
            "session_expiry": request.session_expiry,
            "address_seed": request.address_seed,
        }
    });

    save_to_proofs(
        "contract_call.json",
        &serde_json::to_string_pretty(&contract_call).unwrap_or_default(),
    );
}

async fn google_refresh(
    config: web::Data<GoogleConfig>,
    payload: web::Json<GoogleRefreshRequest>,
) -> impl Responder {
    let client_id = match config.client_id.as_ref() {
        Some(value) if !value.is_empty() => value.clone(),
        _ => {
            return HttpResponse::BadRequest().body("GOOGLE_CLIENT_ID not configured");
        }
    };
    let client_secret = match config.client_secret.as_ref() {
        Some(value) if !value.is_empty() => value.clone(),
        _ => {
            return HttpResponse::BadRequest().body("GOOGLE_CLIENT_SECRET not configured");
        }
    };

    let token_response = reqwest::Client::new()
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("client_id", client_id),
            ("client_secret", client_secret),
            ("grant_type", "refresh_token".to_string()),
            ("refresh_token", payload.refresh_token.clone()),
        ])
        .send()
        .await;

    let response = match token_response {
        Ok(response) => response,
        Err(err) => {
            log::error!("google token exchange failed: {err}");
            return HttpResponse::InternalServerError().body("google token exchange failed");
        }
    };

    if !response.status().is_success() {
        let message = response.text().await.unwrap_or_default();
        let fallback = if message.is_empty() {
            "google token exchange failed".to_string()
        } else {
            message
        };
        return HttpResponse::BadRequest().body(fallback);
    }

    let token: GoogleTokenResponse = match response.json().await {
        Ok(value) => value,
        Err(err) => {
            log::error!("invalid google token response: {err}");
            return HttpResponse::InternalServerError().body("invalid google token response");
        }
    };

    if let Some(error) = token.error {
        let detail = token.error_description.unwrap_or_default();
        let message = if detail.is_empty() {
            error
        } else {
            format!("{error}: {detail}")
        };
        return HttpResponse::BadRequest().body(message);
    }

    let id_token = match token.id_token {
        Some(value) => value,
        None => return HttpResponse::BadRequest().body("google response missing id_token"),
    };

    HttpResponse::Ok().json(serde_json::json!({
        "id_token": id_token,
        "expires_in": token.expires_in,
    }))
}

async fn build_proof_input(request: &ProofRequest, ttl: u64) -> Result<ProofInput> {
    let session_pubkey = parse_hex_to_bytes32(&request.session_pubkey)?;
    let address_seed = parse_decimal_to_bytes32(&request.address_seed)?;

    let parts = parse_jwt_parts(&request.jwt)?;
    let jwk = fetch_jwk_for_issuer(&parts.iss, parts.kid.as_deref(), ttl).await?;
    let modulus = jwk
        .n
        .as_ref()
        .ok_or_else(|| anyhow!("missing jwk modulus"))?;
    let exponent = jwk
        .e
        .as_ref()
        .ok_or_else(|| anyhow!("missing jwk exponent"))?;

    let modulus_bytes = URL_SAFE_NO_PAD
        .decode(modulus.as_bytes())
        .map_err(|_| anyhow!("invalid jwk modulus encoding"))?;
    let exponent_bytes = URL_SAFE_NO_PAD
        .decode(exponent.as_bytes())
        .map_err(|_| anyhow!("invalid jwk exponent encoding"))?;

    Ok(ProofInput {
        jwt: request.jwt.clone(),
        session_pubkey,
        session_expiry: request.session_expiry,
        address_seed,
        jwk_modulus: modulus_bytes,
        jwk_exponent: exponent_bytes,
    })
}

async fn build_noir_input(request: &ProofRequest, ttl: u64) -> Result<NoirProofInput> {
    let session_pubkey = parse_hex_to_bytes32(&request.session_pubkey)?;
    let address_seed = parse_decimal_to_bytes32(&request.address_seed)?;

    let parts = parse_jwt_parts(&request.jwt)?;
    let jwk = fetch_jwk_for_issuer(&parts.iss, parts.kid.as_deref(), ttl).await?;

    let modulus = jwk
        .n
        .as_ref()
        .ok_or_else(|| anyhow!("missing jwk modulus"))?;
    let exponent = jwk
        .e
        .as_ref()
        .ok_or_else(|| anyhow!("missing jwk exponent"))?;

    let modulus_bytes = URL_SAFE_NO_PAD
        .decode(modulus.as_bytes())
        .map_err(|_| anyhow!("invalid jwk modulus encoding"))?;
    let exponent_bytes = URL_SAFE_NO_PAD
        .decode(exponent.as_bytes())
        .map_err(|_| anyhow!("invalid jwk exponent encoding"))?;

    let signature_bytes = URL_SAFE_NO_PAD
        .decode(parts.signature_b64.as_bytes())
        .map_err(|_| anyhow!("invalid jwt signature encoding"))?;

    let signed_data = format!("{}.{}", parts.header_b64, parts.payload_b64);
    verify_rs256_signature(
        &modulus_bytes,
        &exponent_bytes,
        signed_data.as_bytes(),
        &signature_bytes,
    )?;

    let iss_b64 = URL_SAFE_NO_PAD.encode(parts.iss.as_bytes());
    let iss_index_in_payload_b64 = parts.payload_b64.find(&iss_b64).map(|idx| idx as u64);
    let iss_index = iss_index_in_payload_b64.unwrap_or(parts.payload_b64.len() as u64);
    let iss_payload_index = parts
        .payload_str
        .find(&parts.iss)
        .map(|idx| idx as u64)
        .ok_or_else(|| anyhow!("issuer not found in decoded payload"))?;
    let iss_index_mod_4 = iss_index_in_payload_b64
        .map(|idx| idx % 4)
        .or_else(|| parts.payload_str.find(&parts.iss).map(|idx| (idx % 4) as u64))
        .unwrap_or(0);

    Ok(NoirProofInput {
        session_pubkey,
        session_expiry: request.session_expiry,
        address_seed,
        iss_b64: iss_b64.into_bytes(),
        iss_index,
        iss_payload_index,
        iss_index_mod_4,
        header_b64: parts.header_b64.into_bytes(),
        payload_b64: parts.payload_b64.clone().into_bytes(),
        signed_jwt: signed_data.into_bytes(),
        signature: signature_bytes,
        jwk_modulus: modulus_bytes,
        jwk_exponent: exponent_bytes,
    })
}

fn parse_jwt_parts(jwt: &str) -> Result<JwtParts> {
    let mut iter = jwt.split('.');
    let header_b64 = iter.next().ok_or_else(|| anyhow!("jwt missing header"))?;
    let payload_b64 = iter.next().ok_or_else(|| anyhow!("jwt missing payload"))?;
    let signature_b64 = iter.next().ok_or_else(|| anyhow!("jwt missing signature"))?;
    if iter.next().is_some() {
        return Err(anyhow!("jwt has too many segments"));
    }

    let header_bytes = URL_SAFE_NO_PAD
        .decode(header_b64.as_bytes())
        .map_err(|_| anyhow!("invalid jwt header encoding"))?;
    let payload_bytes = URL_SAFE_NO_PAD
        .decode(payload_b64.as_bytes())
        .map_err(|_| anyhow!("invalid jwt payload encoding"))?;

    let header_json: Value = serde_json::from_slice(&header_bytes)?;
    let payload_json: Value = serde_json::from_slice(&payload_bytes)?;

    if let Some(alg) = header_json.get("alg").and_then(|v| v.as_str()) {
        if alg != "RS256" {
            return Err(anyhow!("unsupported jwt alg"));
        }
    }

    let kid = header_json
        .get("kid")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let iss = payload_json
        .get("iss")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("jwt missing iss"))?
        .to_string();

    Ok(JwtParts {
        header_b64: header_b64.to_string(),
        payload_b64: payload_b64.to_string(),
        payload_str: String::from_utf8(payload_bytes).map_err(|_| anyhow!("invalid jwt payload utf8"))?,
        signature_b64: signature_b64.to_string(),
        iss,
        kid,
    })
}

fn verify_rs256_signature(
    modulus: &[u8],
    exponent: &[u8],
    message: &[u8],
    signature: &[u8],
) -> Result<()> {
    let n = RsaBigUint::from_bytes_be(modulus);
    let e = RsaBigUint::from_bytes_be(exponent);
    let public_key = RsaPublicKey::new(n, e).map_err(|_| anyhow!("invalid rsa key"))?;
    let verifying_key = VerifyingKey::<Sha256>::new(public_key);
    let sig = Signature::try_from(signature).map_err(|_| anyhow!("invalid signature"))?;
    verifying_key
        .verify(message, &sig)
        .map_err(|_| anyhow!("signature verification failed"))
}

async fn fetch_jwk_for_issuer(
    issuer: &str,
    kid: Option<&str>,
    ttl: u64,
) -> Result<JwkKey> {
    let jwks = get_cached_jwks(issuer, ttl).await?;
    let selected = if let Some(kid) = kid {
        jwks.keys.iter().find(|key| key.kid.as_deref() == Some(kid))
    } else {
        jwks.keys.first()
    };

    let jwk = selected.cloned().ok_or_else(|| anyhow!("jwks had no keys"))?;
    if let Some(kty) = jwk.kty.as_deref() {
        if kty != "RSA" {
            return Err(anyhow!("unsupported jwk key type"));
        }
    }
    Ok(jwk)
}

async fn get_cached_jwks(issuer: &str, ttl: u64) -> Result<Jwks> {
    let now = Instant::now();
    if let Some(entry) = JWKS_CACHE
        .lock()
        .expect("jwks cache lock")
        .get(issuer)
        .cloned()
    {
        if now.duration_since(entry.fetched_at) < Duration::from_secs(ttl) {
            return Ok(Jwks { keys: entry.keys });
        }
    }

    let config_url = format!(
        "{}/.well-known/openid-configuration",
        issuer.trim_end_matches('/')
    );
    let config: Value = reqwest::get(&config_url).await?.json().await?;
    let jwks_uri = config
        .get("jwks_uri")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("missing jwks_uri for issuer"))?;

    let jwks: Jwks = reqwest::get(jwks_uri).await?.json().await?;
    JWKS_CACHE
        .lock()
        .expect("jwks cache lock")
        .insert(
            issuer.to_string(),
            CachedJwks {
                fetched_at: now,
                keys: jwks.keys.clone(),
            },
        );
    Ok(jwks)
}

fn parse_hex_to_bytes32(value: &str) -> Result<[u8; 32]> {
    let hex_str = value.strip_prefix("0x").unwrap_or(value);
    let mut normalized = hex_str.to_string();
    if normalized.len() % 2 == 1 {
        normalized = format!("0{normalized}");
    }
    let mut bytes = hex::decode(&normalized).map_err(|_| anyhow!("invalid hex value"))?;
    if bytes.len() > 32 {
        return Err(anyhow!("value too large for bytes32"));
    }
    if bytes.len() < 32 {
        let mut padded = vec![0u8; 32 - bytes.len()];
        padded.append(&mut bytes);
        bytes = padded;
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Ok(out)
}

fn parse_decimal_to_bytes32(value: &str) -> Result<[u8; 32]> {
    if value.starts_with("0x") {
        return parse_hex_to_bytes32(value);
    }
    let bigint = BigUint::parse_bytes(value.as_bytes(), 10)
        .ok_or_else(|| anyhow!("invalid decimal value"))?;
    let mut bytes = bigint.to_bytes_be();
    if bytes.len() > 32 {
        return Err(anyhow!("value too large for bytes32"));
    }
    if bytes.len() < 32 {
        let mut padded = vec![0u8; 32 - bytes.len()];
        padded.append(&mut bytes);
        bytes = padded;
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Ok(out)
}
