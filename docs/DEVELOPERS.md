# Developer Guide

This guide is for developers integrating SUMO Login or operating the stack.

## Quick start (local dev)
1) Configure env vars
   - frontend/.env.local (see CONFIGURATION.md)
   - zk/.env for prover API (see CONFIGURATION.md)

2) Start the prover API
   - From repo root: `cd zk && cargo run -r -p apis -- --port 3001`

3) Start the frontend
   - From repo root: `cd frontend && npm install && npm run dev`
   - Use your preferred package manager if you do not use npm.

4) Run Cairo tests
   - From repo root: `snforge test`

For contract deployment, see DEPLOY.md at the repo root.

## Integrating the contracts

### 1) Compute the deterministic account address
Call SumoLogin.compute_address(address_seed) to show the user their account
address before deployment.

### 2) Deploy account (first time)
Call SumoLogin.deploy_account with:
- proof: calldata array (SP1 Groth16 or Noir full_proof_with_hints)
- proof_system: 0 = SP1 Groth16, 1 = Noir Ultra Keccak ZK Honk
- payload fields: eph_public_key0/1, address_seed, max_epoch, iss_b64_F,
  iss_index_in_payload_mod_4, header_F, modulus_F
- session_pubkey/session_expiry (must match derived values)
- address_seed (must match payload)

This call is sponsor-only. Use the relayer account configured as
sponsor_address in the Login contract.

### 3) Rotate session key (later)
Call SumoLogin.login_rotate_key with the same proof payload fields plus:
- proof_system: 0 = SP1 Groth16, 1 = Noir Ultra Keccak ZK Honk
- account_address (must match compute_address(address_seed))
- new_session_pubkey and new_session_expiry

Also sponsor-only.

### 4) Repay debt (if enabled)
If deploy_cost/login_cost are non-zero, the Login contract tracks debt.
To repay:
- Ensure the account has fee_token balance.
- Call SumoAccount.repay_debt(amount).
- The account transfers fee_token to SumoLogin and clears debt.

When debt > 0, SumoAccount will reject other calls until repay_debt is the
first call in the batch.

## Proof pipeline integration
- Use `zk/sp1/script` or `zk/noir/script` (via the prover API) to build proofs.
- The proof payload must match the public inputs enforced on-chain.
- The login contract can pin a specific SP1 program build by setting
  expected_program_vkey during deployment.
- If you enforce Noir issuer/header/modulus checks, configure
  expected_iss_b64_F_noir/expected_header_F_noir/expected_modulus_F_noir.

See ZK_PIPELINE.md for details.

## Frontend integration tips
- The relayer address must equal sponsor_address set in the Login contract.
- The UI uses NEXT_PUBLIC_GAS_TOKEN_ADDRESS for debt display. Make sure it
  matches fee_token_address used in SumoLogin.
- Proof mode behavior:
  - remote: uses prover API
  - mock: generates mock proof (dev only)
  - disabled: blocks actions
- Session keys are stored encrypted in IndexedDB; no plaintext keys in localStorage.

## Operational checks
- If deploy_account fails with InvalidPublicVKey, regenerate vkey and update
  expected_program_vkey in the Login constructor.
- If you see "UnauthorizedSponsor", ensure the caller matches sponsor_address.
- If you see "InsufficientDebtRepayment", ensure the account repays debt
  before executing other actions.
