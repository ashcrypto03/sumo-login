use dep::bignum::{BigNum, U256, U4096};
use dep::sha256;

global MAX_HEADER_B64_BYTES: u32 = 256;
global MAX_PAYLOAD_B64_BYTES: u32 = 1536;
global MAX_ISS_B64_BYTES: u32 = 256;
global MAX_SIGNED_JWT_BYTES: u32 = 2048;
global MAX_PAYLOAD_JSON_BYTES: u32 = 1152; // floor(MAX_PAYLOAD_B64_BYTES / 4) * 3
global MAX_ISS_BYTES: u32 = 192; // floor(MAX_ISS_B64_BYTES / 4) * 3

global DER_SHA256_PREFIX: [u8; 19] = [
    0x30,
    0x31,
    0x30,
    0x0d,
    0x06,
    0x09,
    0x60,
    0x86,
    0x48,
    0x01,
    0x65,
    0x03,
    0x04,
    0x02,
    0x01,
    0x05,
    0x00,
    0x04,
    0x20,
];

// BN254 field modulus as 32-byte big-endian.
global BN254_MODULUS_BYTES: [u8; 32] = [
    0x30,
    0x64,
    0x4e,
    0x72,
    0xe1,
    0x31,
    0xa0,
    0x29,
    0xb8,
    0x50,
    0x45,
    0xb6,
    0x81,
    0x81,
    0x58,
    0x5d,
    0x28,
    0x33,
    0xe8,
    0x48,
    0x79,
    0xb9,
    0x70,
    0x91,
    0x43,
    0xe1,
    0xf5,
    0x93,
    0xf0,
    0x00,
    0x00,
    0x01,
];

fn split_u256_hi_lo(bytes: [u8; 32]) -> ([u8; 16], [u8; 16]) {
    let mut hi: [u8; 16] = [0; 16];
    let mut lo: [u8; 16] = [0; 16];

    for i in 0..16 {
        hi[i] = bytes[i];
        lo[i] = bytes[i + 16];
    }

    (hi, lo)
}

fn bytes_to_field_be<let N: u32>(bytes: [u8; N]) -> Field {
    let mut acc: Field = 0;
    for i in 0..N {
        acc = acc * 256 + bytes[i] as Field;
    }
    acc
}

fn reduce_sha256_to_bn254_field(digest: [u8; 32]) -> Field {
    let mut digest_u256_bytes: [u8; 33] = [0; 33];
    for i in 0..32 {
        digest_u256_bytes[i + 1] = digest[i];
    }
    let digest_int = U256::from_be_bytes(digest_u256_bytes);

    let mut modulus_u256_bytes: [u8; 33] = [0; 33];
    for i in 0..32 {
        modulus_u256_bytes[i + 1] = BN254_MODULUS_BYTES[i];
    }
    let modulus = U256::from_be_bytes(modulus_u256_bytes);

    let (_, remainder) = digest_int.udiv_mod(modulus);
    let rem_u256_bytes = remainder.to_be_bytes();
    let mut rem_bytes: [u8; 32] = [0; 32];
    for i in 0..32 {
        rem_bytes[i] = rem_u256_bytes[i + 1];
    }
    bytes_to_field_be::<32>(rem_bytes)
}

fn sha256_to_bn254_field_var<let N: u32>(bytes: [u8; N], len: u32) -> Field {
    let digest = sha256::sha256_var(bytes, len as u64);
    reduce_sha256_to_bn254_field(digest)
}

fn sha256_to_bn254_field_fixed_256(bytes: [u8; 256]) -> Field {
    let digest = sha256::digest(bytes);
    reduce_sha256_to_bn254_field(digest)
}

fn assert_signed_jwt_layout(
    header_b64_bytes: [u8; MAX_HEADER_B64_BYTES],
    header_b64_len: u32,
    payload_b64_bytes: [u8; MAX_PAYLOAD_B64_BYTES],
    payload_b64_len: u32,
    signed_jwt_bytes: [u8; MAX_SIGNED_JWT_BYTES],
    signed_jwt_len: u32,
) {
    assert(header_b64_len <= MAX_HEADER_B64_BYTES);
    assert(payload_b64_len <= MAX_PAYLOAD_B64_BYTES);
    assert(signed_jwt_len <= MAX_SIGNED_JWT_BYTES);
    assert(signed_jwt_len == header_b64_len + 1 + payload_b64_len);

    // JWT signing string must be exactly "<header_b64>.<payload_b64>".
    assert(signed_jwt_bytes[header_b64_len] == 46);

    for i in 0..MAX_HEADER_B64_BYTES {
        if i < header_b64_len {
            assert(signed_jwt_bytes[i] == header_b64_bytes[i]);
        }
    }

    for i in 0..MAX_PAYLOAD_B64_BYTES {
        if i < payload_b64_len {
            assert(signed_jwt_bytes[header_b64_len + 1 + i] == payload_b64_bytes[i]);
        }
    }
}

fn assert_iss_b64_linked_to_payload(
    payload_b64_bytes: [u8; MAX_PAYLOAD_B64_BYTES],
    payload_b64_len: u32,
    iss_b64_bytes: [u8; MAX_ISS_B64_BYTES],
    iss_b64_len: u32,
    iss_index: u32,
    iss_payload_index: u32,
    iss_index_mod_4: Field,
) {
    assert(iss_b64_len > 0);
    assert(iss_b64_len <= MAX_ISS_B64_BYTES);
    assert(iss_index <= MAX_PAYLOAD_B64_BYTES);

    // If issuer base64url appears in payload_b64, enforce exact position + modulo class.
    // Otherwise (iss_index == payload_b64_len), use decoded-payload fallback (SP1 parity path).
    if iss_index < payload_b64_len {
        assert(iss_index + iss_b64_len <= payload_b64_len);
        assert((iss_index % 4) as Field == iss_index_mod_4);

        for i in 0..MAX_ISS_B64_BYTES {
            if i < iss_b64_len {
                assert(payload_b64_bytes[iss_index + i] == iss_b64_bytes[i]);
            }
        }
    } else {
        // Fallback mode uses a sentinel index at payload end and verifies issuer linkage
        // against decoded JSON payload bytes (SP1 parity fallback behavior).
        assert(iss_index == payload_b64_len);

        let (payload_json_bytes, payload_json_len) = decode_base64url_var::<
            MAX_PAYLOAD_B64_BYTES,
            MAX_PAYLOAD_JSON_BYTES,
        >(payload_b64_bytes, payload_b64_len);
        let (iss_bytes, iss_len) = decode_base64url_var::<MAX_ISS_B64_BYTES, MAX_ISS_BYTES>(
            iss_b64_bytes,
            iss_b64_len,
        );

        assert(iss_len > 0);
        assert(iss_payload_index + iss_len <= payload_json_len);
        assert((iss_payload_index % 4) as Field == iss_index_mod_4);

        for i in 0..MAX_ISS_BYTES {
            if i < iss_len {
                assert(payload_json_bytes[iss_payload_index + i] == iss_bytes[i]);
            }
        }
    }
}

fn base64url_char_to_u6(ch: u8) -> u8 {
    if ch >= 65 & ch <= 90 {
        ch - 65
    } else if ch >= 97 & ch <= 122 {
        ch - 71 // 'a' => 26
    } else if ch >= 48 & ch <= 57 {
        ch + 4 // '0' => 52
    } else if ch == 45 {
        62 // '-'
    } else if ch == 95 {
        63 // '_'
    } else {
        assert(false);
        0
    }
}

fn decode_base64url_var<let IN_MAX: u32, let OUT_MAX: u32>(
    input: [u8; IN_MAX], input_len: u32
) -> ([u8; OUT_MAX], u32) {
    assert(input_len <= IN_MAX);

    // Unpadded base64url permits only lengths with remainder 0, 2, or 3.
    let rem = input_len % 4;
    assert(rem != 1);

    let mut output: [u8; OUT_MAX] = [0; OUT_MAX];
    let mut out_len = 0;

    for block in 0..(IN_MAX / 4) {
        let start = block * 4;
        if start + 3 < input_len {
            let v0 = base64url_char_to_u6(input[start]) as u16;
            let v1 = base64url_char_to_u6(input[start + 1]) as u16;
            let v2 = base64url_char_to_u6(input[start + 2]) as u16;
            let v3 = base64url_char_to_u6(input[start + 3]) as u16;

            output[out_len] = (v0 * 4 + v1 / 16) as u8;
            output[out_len + 1] = ((v1 % 16) * 16 + v2 / 4) as u8;
            output[out_len + 2] = ((v2 % 4) * 64 + v3) as u8;
            out_len += 3;
        }
    }

    if rem == 2 {
        let start = input_len - 2;
        let v0 = base64url_char_to_u6(input[start]) as u16;
        let v1 = base64url_char_to_u6(input[start + 1]) as u16;
        output[out_len] = (v0 * 4 + v1 / 16) as u8;
        out_len += 1;
    } else if rem == 3 {
        let start = input_len - 3;
        let v0 = base64url_char_to_u6(input[start]) as u16;
        let v1 = base64url_char_to_u6(input[start + 1]) as u16;
        let v2 = base64url_char_to_u6(input[start + 2]) as u16;
        output[out_len] = (v0 * 4 + v1 / 16) as u8;
        output[out_len + 1] = ((v1 % 16) * 16 + v2 / 4) as u8;
        out_len += 2;
    }

    assert(out_len <= OUT_MAX);
    (output, out_len)
}

fn u4096_from_u2048_bytes(bytes: [u8; 256]) -> U4096 {
    let mut padded: [u8; 513] = [0; 513];
    for i in 0..256 {
        padded[257 + i] = bytes[i];
    }
    U4096::from_be_bytes(padded)
}

fn u4096_to_u2048_bytes(value: U4096) -> [u8; 256] {
    let bytes = value.to_be_bytes();

    // Ensure the value fits 2048 bits.
    for i in 0..257 {
        assert(bytes[i] == 0);
    }

    let mut out: [u8; 256] = [0; 256];
    for i in 0..256 {
        out[i] = bytes[257 + i];
    }
    out
}

fn mul_mod(lhs: U4096, rhs: U4096, modulus: U4096) -> U4096 {
    let product = lhs * rhs;
    let (_, rem) = product.udiv_mod(modulus);
    rem
}

fn modexp_65537(base: U4096, modulus: U4096) -> U4096 {
    // RSA public exponent e = 65537 (0x00010001):
    // m = base^(2^16 + 1) mod n = ((base^(2^16)) * base) mod n
    let base_mod = base.umod(modulus);
    let mut x = base_mod;
    for _ in 0..16 {
        x = mul_mod(x, x, modulus);
    }
    mul_mod(x, base_mod, modulus)
}

fn assert_pkcs1_v15_sha256(em: [u8; 256], digest: [u8; 32]) {
    assert(em[0] == 0);
    assert(em[1] == 1);

    // For 2048-bit RSA + SHA-256:
    // 0x00 0x01 || PS(0xff...) || 0x00 || DigestInfo(19 bytes) || hash(32 bytes)
    // PS length = 256 - 3 - 19 - 32 = 202.
    for i in 2..204 {
        assert(em[i] == 0xff);
    }
    assert(em[204] == 0);

    for i in 0..19 {
        assert(em[205 + i] == DER_SHA256_PREFIX[i]);
    }
    for i in 0..32 {
        assert(em[224 + i] == digest[i]);
    }
}

fn verify_rs256_signature(
    signed_jwt_bytes: [u8; MAX_SIGNED_JWT_BYTES],
    signed_jwt_len: u32,
    signature_bytes: [u8; 256],
    jwk_modulus_bytes: [u8; 256],
    jwk_exponent_bytes: [u8; 4],
) {
    // Google/major OAuth JWKS RSA exponent is fixed to 65537.
    // Enforcing this keeps constraints lower than generic exponentiation.
    assert(jwk_exponent_bytes[0] == 0);
    assert(jwk_exponent_bytes[1] == 1);
    assert(jwk_exponent_bytes[2] == 0);
    assert(jwk_exponent_bytes[3] == 1);

    // RSA modulus must be non-zero and odd.
    assert(jwk_modulus_bytes[255] % 2 == 1);

    let modulus = u4096_from_u2048_bytes(jwk_modulus_bytes);
    let signature = u4096_from_u2048_bytes(signature_bytes);

    assert(!modulus.is_zero());
    assert(signature < modulus);

    let em_value = modexp_65537(signature, modulus);
    let em = u4096_to_u2048_bytes(em_value);
    let msg_hash = sha256::sha256_var(signed_jwt_bytes, signed_jwt_len as u64);

    assert_pkcs1_v15_sha256(em, msg_hash);
}

fn main(
    eph_public_key0: pub Field,
    eph_public_key1: pub Field,
    address_seed: pub Field,
    max_epoch: pub Field,
    iss_b64_f: pub Field,
    iss_index_mod_4: pub Field,
    header_f: pub Field,
    modulus_f: pub Field,
    session_pubkey_bytes: [u8; 32],
    session_expiry: u64,
    address_seed_bytes: [u8; 32],
    header_b64_bytes: [u8; MAX_HEADER_B64_BYTES],
    header_b64_len: u32,
    payload_b64_bytes: [u8; MAX_PAYLOAD_B64_BYTES],
    payload_b64_len: u32,
    iss_b64_bytes: [u8; MAX_ISS_B64_BYTES],
    iss_b64_len: u32,
    iss_index: u32,
    iss_payload_index: u32,
    signed_jwt_bytes: [u8; MAX_SIGNED_JWT_BYTES],
    signed_jwt_len: u32,
    signature_bytes: [u8; 256],
    jwk_modulus_bytes: [u8; 256],
    jwk_exponent_bytes: [u8; 4],
) {
    let (hi, lo) = split_u256_hi_lo(session_pubkey_bytes);
    let eph0 = bytes_to_field_be::<16>(hi);
    let eph1 = bytes_to_field_be::<16>(lo);

    assert(eph0 == eph_public_key0);
    assert(eph1 == eph_public_key1);

    let seed_field = bytes_to_field_be::<32>(address_seed_bytes);
    assert(seed_field == address_seed);

    let epoch_field: Field = session_expiry as Field;
    assert(epoch_field == max_epoch);

    // Keep index within expected range {0,1,2,3}.
    let idx_range_poly = iss_index_mod_4
        * (iss_index_mod_4 - 1)
        * (iss_index_mod_4 - 2)
        * (iss_index_mod_4 - 3);
    assert(idx_range_poly == 0);

    assert_signed_jwt_layout(
        header_b64_bytes,
        header_b64_len,
        payload_b64_bytes,
        payload_b64_len,
        signed_jwt_bytes,
        signed_jwt_len,
    );

    assert_iss_b64_linked_to_payload(
        payload_b64_bytes,
        payload_b64_len,
        iss_b64_bytes,
        iss_b64_len,
        iss_index,
        iss_payload_index,
        iss_index_mod_4,
    );

    let computed_iss_b64_f = sha256_to_bn254_field_var(iss_b64_bytes, iss_b64_len);
    assert(computed_iss_b64_f == iss_b64_f);

    let computed_header_f = sha256_to_bn254_field_var(header_b64_bytes, header_b64_len);
    assert(computed_header_f == header_f);

    let computed_modulus_f = sha256_to_bn254_field_fixed_256(jwk_modulus_bytes);
    assert(computed_modulus_f == modulus_f);

    verify_rs256_signature(
        signed_jwt_bytes,
        signed_jwt_len,
        signature_bytes,
        jwk_modulus_bytes,
        jwk_exponent_bytes,
    );
}

#[test]
fn split_and_bytes_to_field_roundtrip() {
    let mut session_pubkey_bytes: [u8; 32] = [0; 32];
    session_pubkey_bytes[15] = 1;
    session_pubkey_bytes[31] = 2;

    let (hi, lo) = split_u256_hi_lo(session_pubkey_bytes);
    let eph0 = bytes_to_field_be::<16>(hi);
    let eph1 = bytes_to_field_be::<16>(lo);

    assert(eph0 == (1 as Field));
    assert(eph1 == (2 as Field));
}

#[test]
fn decode_base64url_var_decodes_unpadded_input() {
    // "aGVsbG8" (unpadded base64url for "hello")
    let input: [u8; 8] = [97, 71, 86, 115, 98, 71, 56, 0];
    let (decoded, decoded_len) = decode_base64url_var::<8, 8>(input, 7);
    assert(decoded_len == 5);
    assert(decoded[0] == 104);
    assert(decoded[1] == 101);
    assert(decoded[2] == 108);
    assert(decoded[3] == 108);
    assert(decoded[4] == 111);
}
