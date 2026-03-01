# Project Overview

SUMO Login is a ZK-powered social wallet on Starknet. It turns an OAuth JWT
(Google ID token) into a zero-knowledge proof, then uses that proof to deploy
or rotate a deterministic smart account with a short-lived session key.

## Repository map
- src/            Cairo smart contracts (SumoLogin, SumoAccount, verifier)
- zk/             SP1 program, Noir circuit, proof scripts, and prover API
- frontend/       Next.js UI and Starknet client logic
- proofs/         Saved proof artifacts and calldata examples
- scripts/        Local diagnostics and quick checks
- tests/          Cairo tests (snforge)
- docs/           This documentation

## High-level flow
1) User logs in with Google (via Supabase OAuth).
2) Frontend derives address_seed = hash(provider:subject).
3) Frontend generates a session key and expiry (current block + TTL).
4) Frontend requests a ZK proof from the prover API (or mock mode for dev).
5) Relayer (sponsor) submits deploy_account or login_rotate_key on SumoLogin.
6) SumoLogin verifies the proof and deploys/rotates the account.
7) SumoAccount validates future transactions using the session key until expiry.
8) If deploy_cost/login_cost are configured, debt is tracked on the Login
   contract and must be repaid before the account can execute other calls.

## Roles
- User: owns the OAuth identity and the short-lived session key.
- Relayer (sponsor): submits transactions and pays fees (optional paymaster).
- Prover API: builds Groth16 proofs from the SP1 program or Ultra Honk proofs
  from the Noir circuit (selected via proof_system).
- Starknet contracts: verify the proof and enforce session key rules.
- Fee token: ERC20 token used to settle deploy/login debt (typically STRK).

## Deterministic account address
The account address is derived deterministically from address_seed and the
Login contract address using the OZ UDC formula. This lets the UI display the
same Starknet address for the user before the account is deployed.

See SMART_CONTRACTS.md for the exact address derivation formula and constructor
calldata layout.

## Key ideas
- Session key + expiry: users sign with a short-lived key instead of exposing
  a long-term private key. Once expired, the account rejects transactions.
- Sponsor gating: only the configured sponsor address can call deploy_account
  or login_rotate_key on SumoLogin.
- Proof pinning: expected_program_vkey can be set to lock the Login contract
  to a specific SP1 program build (SP1 only).
