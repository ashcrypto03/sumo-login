use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use rand::SeedableRng;
use rand_chacha::ChaCha20Rng;
use rsa::pkcs1v15::SigningKey;
use rsa::signature::{RandomizedSigner, SignatureEncoding};
use rsa::traits::PublicKeyParts;
use rsa::RsaPrivateKey;
use sha2::Sha256;
use sumo_noir_script::{generate_noir_proof, NoirProofInput};

#[test]
#[ignore = "Runs nargo + bb and may take time"]
fn noir_proof_generation_e2e() {
    let mut rng = ChaCha20Rng::seed_from_u64(42);
    let private_key =
        RsaPrivateKey::new(&mut rng, 2048).expect("rsa key generation should succeed");
    let public_key = private_key.to_public_key();

    let header_b64 = URL_SAFE_NO_PAD.encode(br#"{"alg":"RS256","typ":"JWT"}"#);
    let payload_b64 = URL_SAFE_NO_PAD.encode(br#"{"iss":"issuer","sub":"123"}"#);
    let signed_jwt = format!("{header_b64}.{payload_b64}");

    let signing_key = SigningKey::<Sha256>::new(private_key);
    let signature = signing_key.sign_with_rng(&mut rng, signed_jwt.as_bytes());

    let iss = "issuer";
    let iss_b64 = URL_SAFE_NO_PAD.encode(iss);
    let iss_index = payload_b64
        .find(&iss_b64)
        .map(|idx| idx as u64)
        .unwrap_or(payload_b64.len() as u64);
    let payload_json = br#"{"iss":"issuer","sub":"123"}"#;
    let payload_str = std::str::from_utf8(payload_json).expect("payload utf8");
    let iss_payload_index = payload_str
        .find(iss)
        .map(|idx| idx as u64)
        .expect("issuer index should exist");
    let iss_index_mod_4 = payload_b64
        .find(&iss_b64)
        .map(|idx| (idx % 4) as u64)
        .or_else(|| Some(iss_payload_index % 4))
        .unwrap_or(0);

    let input = NoirProofInput {
        session_pubkey: {
            let mut value = [0_u8; 32];
            value[31] = 1;
            value
        },
        session_expiry: 1234,
        address_seed: {
            let mut value = [0_u8; 32];
            value[31] = 2;
            value
        },
        iss_b64: iss_b64.into_bytes(),
        iss_index,
        iss_payload_index,
        iss_index_mod_4,
        header_b64: header_b64.into_bytes(),
        payload_b64: payload_b64.into_bytes(),
        signed_jwt: signed_jwt.into_bytes(),
        signature: signature.to_bytes().to_vec(),
        jwk_modulus: public_key.n().to_bytes_be(),
        jwk_exponent: public_key.e().to_bytes_be(),
    };

    let response = generate_noir_proof(input).expect("noir proof generation should succeed");
    assert!(!response.proof.is_empty(), "proof calldata should not be empty");
    assert_eq!(response.public_inputs.len(), 8, "unexpected public input count");
    let starknet_prefixed_len = format!("0x{:x}", response.proof.len() - 1);
    assert_ne!(
        response.proof.first().map(String::as_str),
        Some(starknet_prefixed_len.as_str()),
        "proof calldata must not include a Starknet length prefix",
    );
}
