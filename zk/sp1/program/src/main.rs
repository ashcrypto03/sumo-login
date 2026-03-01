#![no_main]
sp1_zkvm::entrypoint!(main);

extern crate alloc;

use alloc::string::{String, ToString};
use alloc::vec::Vec;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use rsa::pkcs1v15::{Signature, VerifyingKey};
use rsa::signature::Verifier;
use rsa::{BigUint, RsaPublicKey};
use sha2::{Digest, Sha256};
use sumo_lib::{
    decode_public_inputs, encode_public_inputs, split_u256_to_u128, u128_to_u256_bytes,
    u64_to_u256_bytes, ProofInput, PublicInputs, U256Bytes,
};

pub fn main() {
    let input: ProofInput = sp1_zkvm::io::read::<ProofInput>();

    let (header_b64, payload_b64, signature_b64) = split_jwt(&input.jwt);

    let header_json = decode_base64_url(header_b64);
    let payload_json = decode_base64_url(payload_b64);
    let signature = decode_base64_url(signature_b64);

    let header_str = core::str::from_utf8(&header_json).expect("header utf8");
    let payload_str = core::str::from_utf8(&payload_json).expect("payload utf8");

    let alg = extract_json_string_value(header_str, "alg").expect("missing alg");
    if alg != "RS256" {
        panic!("unsupported alg");
    }

    let iss = extract_json_string_value(payload_str, "iss").expect("missing iss");
    let iss_b64 = URL_SAFE_NO_PAD.encode(iss.as_bytes());
    let iss_index_mod_4 = payload_b64
        .find(&iss_b64)
        .map(|idx| (idx % 4) as u64)
        .or_else(|| payload_str.find(&iss).map(|idx| (idx % 4) as u64))
        .unwrap_or(0);

    let signed_data = {
        let mut s = String::new();
        s.push_str(header_b64);
        s.push('.');
        s.push_str(payload_b64);
        s.into_bytes()
    };

    verify_rs256_signature(
        &input.jwk_modulus,
        &input.jwk_exponent,
        &signed_data,
        &signature,
    );

    let eph_public_key0 = u128_to_u256_bytes(split_u256_to_u128(&input.session_pubkey).0);
    let eph_public_key1 = u128_to_u256_bytes(split_u256_to_u128(&input.session_pubkey).1);

    let public_inputs = PublicInputs {
        eph_public_key0,
        eph_public_key1,
        address_seed: input.address_seed,
        max_epoch: u64_to_u256_bytes(input.session_expiry),
        iss_b64_f: sha256_to_u256(iss_b64.as_bytes()),
        iss_index_in_payload_mod_4: u64_to_u256_bytes(iss_index_mod_4),
        header_f: sha256_to_u256(header_b64.as_bytes()),
        modulus_f: sha256_to_u256(&input.jwk_modulus),
    };

    let committed = encode_public_inputs(&public_inputs);
    sp1_zkvm::io::commit_slice(&committed);

    // Defensive check to ensure we always commit the expected length.
    assert!(decode_public_inputs(&committed).is_some());
}

fn split_jwt(jwt: &str) -> (&str, &str, &str) {
    let mut iter = jwt.split('.');
    let header = iter.next().expect("jwt header");
    let payload = iter.next().expect("jwt payload");
    let signature = iter.next().expect("jwt signature");
    if iter.next().is_some() {
        panic!("jwt has too many segments");
    }
    (header, payload, signature)
}

fn decode_base64_url(input: &str) -> Vec<u8> {
    URL_SAFE_NO_PAD
        .decode(input.as_bytes())
        .expect("base64url decode")
}

fn extract_json_string_value(json: &str, key: &str) -> Option<String> {
    let needle = alloc::format!("\"{}\"", key);
    let start = json.find(&needle)?;
    let mut cursor = &json[start + needle.len()..];
    let colon = cursor.find(':')?;
    cursor = &cursor[colon + 1..];
    let first_quote = cursor.find('"')?;
    cursor = &cursor[first_quote + 1..];
    let end_quote = cursor.find('"')?;
    Some(cursor[..end_quote].to_string())
}

fn verify_rs256_signature(modulus: &[u8], exponent: &[u8], message: &[u8], signature: &[u8]) {
    let n = BigUint::from_bytes_be(modulus);
    let e = BigUint::from_bytes_be(exponent);
    let public_key = RsaPublicKey::new(n, e).expect("invalid rsa key");
    let verifying_key = VerifyingKey::<Sha256>::new(public_key);
    let sig = Signature::try_from(signature).expect("invalid signature");
    verifying_key
        .verify(message, &sig)
        .expect("signature verification failed");
}

fn sha256_to_u256(bytes: &[u8]) -> U256Bytes {
    let digest = Sha256::digest(bytes);
    let mut out = [0u8; 32];
    out.copy_from_slice(&digest);
    out
}
