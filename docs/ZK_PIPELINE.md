# ZK Pipeline

This project supports two proof systems:
- SP1 Groth16 (BN254) with full JWT verification inside the program.
- Noir Ultra Keccak ZK Honk (BN254 field), with in-circuit RS256 verification.

The prover request includes `proof_system` (`sp1` or `noir`); the contract
receives `proof_system` as `0` (SP1) or `1` (Noir).

## SP1 program (zk/sp1/program)
Input: ProofInput (jwt, session_pubkey, session_expiry, address_seed,
       jwk_modulus, jwk_exponent).

The program:
- Parses the JWT header, payload, and signature.
- Ensures alg is RS256.
- Verifies the JWT signature using the RSA JWK (modulus + exponent).
- Extracts issuer (iss) and computes its base64 form and index mod 4.
- Computes sha256 values for iss_b64, header_b64, and jwk_modulus.
- Commits 8 public inputs in a fixed order:
  1) eph_public_key0 (upper 128 bits of session_pubkey)
  2) eph_public_key1 (lower 128 bits of session_pubkey)
  3) address_seed
  4) max_epoch (session_expiry)
  5) iss_b64_F (sha256 of iss in base64)
  6) iss_index_in_payload_mod_4
  7) header_F (sha256 of header_b64)
  8) modulus_F (sha256 of jwk_modulus)

The on-chain verifier prepends the SP1 program verification key (vkey) as
public_inputs[0]. SumoLogin checks it if expected_program_vkey is configured.

## Noir circuit (zk/noir)
The Noir circuit enforces:
- Session key split/packing consistency (`eph_public_key0`, `eph_public_key1`)
- Address seed and epoch consistency
- `signed_jwt = header_b64 + "." + payload_b64` layout constraints
- RS256 signature verification in-circuit (2048-bit RSA / PKCS#1 v1.5 with SHA-256)
- `iss_b64_F`, `header_F`, `modulus_F` recomputation in-circuit from witness bytes

Note: Noir public inputs are field elements (BN254). The prover reduces the
sha256 digests modulo the BN254 field when constructing iss_b64_F/header_F/
modulus_F. If you configure expected_iss_b64_F_noir/expected_header_F_noir/
expected_modulus_F_noir on-chain, compute them the same way for Noir or set
them to 0 to disable.

## Proof generation (zk/sp1/script)
- Uses the SP1 SDK to execute the program and produce a Groth16 proof.
- Converts the proof into Garaga-friendly Starknet calldata.
- Writes proof artifacts to proofs/ by default:
  - proof.json (vkey, public_values, proof)
  - calldata.txt (Groth16 calldata)

`vkey_u256` prints the SP1 program verification key in u256 form for
contract configuration (expected_program_vkey).

## Proof generation (zk/noir/script)
- Executes the Noir circuit via `nargo execute`.
- Uses Barretenberg to write the vk and generate an Ultra Honk proof
  (`bb write_vk` + `bb prove` with `--oracle_hash keccak`).
- Automatically ensures a local CRS file (`bn254_g1.dat`) exists in
  `BB_CRS_PATH` (or `~/.bb/crs`), bootstrapping it over HTTPS if missing.
- Builds Garaga-compatible calldata (`full_proof_with_hints`) via garaga_rs.
- Writes proof artifacts to proofs/ by default.

## Prover API (zk/apis)
- Actix server with endpoints:
  - POST /prove
  - POST /oauth/google/refresh
- /prove takes ProofRequest { jwt, session_pubkey, session_expiry, address_seed, proof_system }.
- It fetches Google JWKs (cached), builds inputs, and runs proof generation for
  the selected system.
- It returns ProofResponse { proof, public_inputs, payload, proof_system }.
- It also saves to proofs/:
  - api_request.json
  - api_response.json
  - contract_call.json (ready-to-use deploy_account calldata)

## On-chain verification
- SP1: SumoLogin calls the Groth16 verifier, expects vkey + 8 inputs.
- Noir: SumoLogin calls the Ultra Keccak ZK Honk verifier, expects 8 inputs
  (no vkey).
- Session key and expiry are derived on-chain from the public inputs.

See SMART_CONTRACTS.md for the exact validation rules.
