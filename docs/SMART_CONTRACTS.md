# Smart Contracts

This document describes the current on-chain behavior and how the frontend and
backend are expected to use it.

## SumoLogin (src/login.cairo)
Purpose: verify ZK proofs, deploy deterministic accounts via UDC, rotate
session keys on the account contract, and track sponsor debt.

### Constructor arguments (order matters)
1) verifier_address: ContractAddress (SP1 Groth16 wrapper)
2) noir_verifier_address: ContractAddress (Ultra Keccak ZK Honk verifier)
3) udc_address: ContractAddress
4) account_class_hash: felt252
5) fee_token_address: ContractAddress
6) expected_iss_b64_F: u256
7) expected_iss_index_mod_4: u256
8) expected_header_F: u256
9) expected_modulus_F: u256
10) expected_iss_b64_F_noir: u256
11) expected_header_F_noir: u256
12) expected_modulus_F_noir: u256
13) expected_program_vkey: u256
14) sponsor_address: ContractAddress
15) deploy_cost: u256
16) login_cost: u256
17) expiry_cap: u64
18) version: felt252

Set expected_* fields to 0 to disable that check.

### Key storage
- verifier_address: Groth16 verifier contract (Garaga BN254)
- noir_verifier_address: Noir verifier contract (Garaga Ultra Keccak ZK Honk)
- udc_address: OZ Universal Deployer Contract address
- account_class_hash: class hash for SumoAccount
- fee_token_address: ERC20 used to repay sponsor debt
- expected_iss_b64_F / expected_header_F / expected_modulus_F: optional SP1 proof constraints
- expected_iss_b64_F_noir / expected_header_F_noir / expected_modulus_F_noir: optional Noir proof constraints
- expected_program_vkey: if non-zero, proof vkey must match
- sponsor_address: only this address can call deploy_account/login_rotate_key
- deploy_cost / login_cost: u256 debt increments per action
- expiry_cap: max allowed session expiry window (blocks)
- version: version tag stored in SumoAccount
- deployed: local map to avoid repeated deployments
- debt: per-account u256 debt

### Entry points
- deploy_account(...):
  - Sponsor-only.
  - Verifies proof + public inputs, including optional expected constraints.
  - `proof_system`: 0 = SP1 Groth16, 1 = Noir Ultra Keccak ZK Honk.
  - Derives session_pubkey/session_expiry from proof inputs.
  - Validates expiry within current block + expiry_cap.
  - Computes deterministic account address.
  - If not deployed, deploys via UDC, then rotates session key.
  - Increases debt by deploy_cost (if non-zero).
  - Emits AccountDeployed and KeyRotated.

- login_rotate_key(...):
  - Sponsor-only.
  - Verifies proof + public inputs.
  - `proof_system`: 0 = SP1 Groth16, 1 = Noir Ultra Keccak ZK Honk.
  - Checks account_address matches computed address.
  - Rotates session key on SumoAccount.
  - Increases debt by login_cost (if non-zero).
  - Emits KeyRotated.

- repay_on_behalf(account, amount):
  - Reduces debt for an account. Caps to current debt.
  - Emits DebtRepaid. Does not perform any token transfer.
  - Intended to be called after tokens are transferred to SumoLogin.

- get_debt(account): returns current debt.
- get_udc_address(), get_expiry_cap(), compute_address(address_seed).

### Proof checks (public inputs)
SP1 verifier returns a bool + public inputs. The contract enforces:
- inputs.len == 9
- inputs[0] == expected_program_vkey (if expected_program_vkey != 0)
- inputs[1..8] match payload fields in order:
  1) eph_public_key0
  2) eph_public_key1
  3) address_seed
  4) max_epoch
  5) iss_b64_F
  6) iss_index_in_payload_mod_4
  7) header_F
  8) modulus_F

Noir verifier returns public inputs only (length 8) in the same order (no vkey).
For Noir, the prover reduces sha256 digests modulo the BN254 field; if you
configure expected_iss_b64_F_noir/header_F_noir/modulus_F_noir, compute them
the same way or set them to 0 to disable.

From these, SumoLogin derives:
- session_pubkey = eph_public_key0 * 2^128 + eph_public_key1
- session_expiry = max_epoch (must fit in u64)

### Deterministic address derivation
- base salt = address_seed masked to 250 bits
- UDC origin-dependent mode is used (from_zero = false)
- UDC salt = Poseidon(login_contract_address, base_salt)
- constructor calldata = [login_contract_address, 0, 0, fee_token_address, version]
- address = UDC.compute_address(udc_address, class_hash, calldata_hash, udc_salt)

## SumoAccount (src/account.cairo)
Purpose: account abstraction with a short-lived session key and debt gating.

### Key storage
- login_contract_address
- session_pubkey
- session_expiry
- fee_token_address
- version
- nonce

### Entry points
- __validate__(calls):
  - Only protocol (caller must be 0).
  - Validates ECDSA signature against session_pubkey.
  - Enforces session_expiry and nonce.
  - If debt > 0, requires the first call to be repay_debt with amount >= debt.

- __execute__(calls):
  - Only protocol. Increments nonce and executes calls.

- rotate_key(new_pubkey, new_expiry):
  - Only callable by SumoLogin.
  - Enforces expiry within login.get_expiry_cap().
  - Emits KeyRotated.

- repay_debt(amount):
  - Transfers fee_token from the account to SumoLogin.
  - Calls login.repay_on_behalf(account, debt).
  - Emits DebtRepaid.
  - Anyone can trigger this if the account already holds tokens.

- get_active_key(), get_key_expiry(), get_login_contract().

### Debt model
- SumoLogin increments debt on deploy/rotate.
- SumoAccount enforces repayment by requiring repay_debt as the first call when
  debt > 0.
- repay_debt transfers tokens from the account balance to the login contract,
  then reduces debt on SumoLogin.

## Verifier (src/verifier/...)
- Groth16VerifierBN254 generated by Garaga.
- Returns (bool, public_inputs) to SumoLogin.

## UDC
- External OZ Universal Deployer Contract.
- SumoLogin uses deploy_contract(class_hash, salt, from_zero=false, calldata).
- compute_address uses the same origin-dependent salt formula.
