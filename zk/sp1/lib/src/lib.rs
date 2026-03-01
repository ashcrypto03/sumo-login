#![no_std]

extern crate alloc;

use alloc::vec::Vec;
use serde::{Deserialize, Serialize};

pub type U256Bytes = [u8; 32];

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ProofInput {
    pub jwt: alloc::string::String,
    pub session_pubkey: U256Bytes,
    pub session_expiry: u64,
    pub address_seed: U256Bytes,
    pub jwk_modulus: Vec<u8>,
    pub jwk_exponent: Vec<u8>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PublicInputs {
    pub eph_public_key0: U256Bytes,
    pub eph_public_key1: U256Bytes,
    pub address_seed: U256Bytes,
    pub max_epoch: U256Bytes,
    pub iss_b64_f: U256Bytes,
    pub iss_index_in_payload_mod_4: U256Bytes,
    pub header_f: U256Bytes,
    pub modulus_f: U256Bytes,
}

pub fn encode_public_inputs(inputs: &PublicInputs) -> Vec<u8> {
    let mut out = Vec::with_capacity(32 * 8);
    out.extend_from_slice(&inputs.eph_public_key0);
    out.extend_from_slice(&inputs.eph_public_key1);
    out.extend_from_slice(&inputs.address_seed);
    out.extend_from_slice(&inputs.max_epoch);
    out.extend_from_slice(&inputs.iss_b64_f);
    out.extend_from_slice(&inputs.iss_index_in_payload_mod_4);
    out.extend_from_slice(&inputs.header_f);
    out.extend_from_slice(&inputs.modulus_f);
    out
}

pub fn decode_public_inputs(bytes: &[u8]) -> Option<PublicInputs> {
    if bytes.len() != 32 * 8 {
        return None;
    }

    let take = |index: usize| -> U256Bytes {
        let mut chunk = [0u8; 32];
        chunk.copy_from_slice(&bytes[index * 32..(index + 1) * 32]);
        chunk
    };

    Some(PublicInputs {
        eph_public_key0: take(0),
        eph_public_key1: take(1),
        address_seed: take(2),
        max_epoch: take(3),
        iss_b64_f: take(4),
        iss_index_in_payload_mod_4: take(5),
        header_f: take(6),
        modulus_f: take(7),
    })
}

pub fn u64_to_u256_bytes(value: u64) -> U256Bytes {
    let mut out = [0u8; 32];
    out[24..32].copy_from_slice(&value.to_be_bytes());
    out
}

pub fn u128_to_u256_bytes(value: u128) -> U256Bytes {
    let mut out = [0u8; 32];
    out[16..32].copy_from_slice(&value.to_be_bytes());
    out
}

pub fn split_u256_to_u128(bytes: &U256Bytes) -> (u128, u128) {
    let high = u128::from_be_bytes(bytes[0..16].try_into().unwrap());
    let low = u128::from_be_bytes(bytes[16..32].try_into().unwrap());
    (high, low)
}
