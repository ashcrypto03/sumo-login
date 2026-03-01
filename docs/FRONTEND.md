# Frontend and Portfolio View

The frontend is a Next.js app that drives login, proof generation, and
interaction with the SumoLogin and SumoAccount contracts.

## Auth and identity
- OAuth login is handled via Supabase.
- The app extracts a Google ID token (JWT) from Supabase or by exchanging a
  refresh token via the prover API.
- address_seed is derived as hash("provider:subject").

## Session key and expiry
- A fresh session key is generated locally on login.
- session_expiry is set to current_block + SESSION_TTL_BLOCKS (default 3600).
- The session key is what signs account transactions; the main wallet key is
  never exposed in the UI.
- The session key is stored encrypted in IndexedDB (WebCrypto, non-exportable key).

## Proof modes
- remote: NEXT_PUBLIC_PROVER_URL is set and proofs are fetched from /prove.
- mock: NEXT_PUBLIC_ALLOW_MOCK_PROOF=true, proofs are mocked for dev only.
- disabled: no proof config; actions are blocked.

## Proof system selection
- The UI lets users pick SP1 or Noir. The selection is stored in localStorage.
- NEXT_PUBLIC_PROOF_SYSTEM sets the default selection (used when localStorage is empty).
- The prover request includes `proof_system`, and contract calldata includes the same value.
  - 0 = SP1 Groth16
  - 1 = Noir Ultra Keccak ZK Honk

## Actions
- Deploy Account (if not deployed):
  - Builds deploy_account calldata with proof_system + proof + payload + session info.
  - Relayer submits the transaction (sponsor-only).
  - Debt may increase by deploy_cost.

- Rotate Session Key (if already deployed):
  - Builds login_rotate_key calldata with proof_system + proof + new session key + expiry.
  - Relayer submits the transaction (sponsor-only).
  - Debt may increase by login_cost.

- Repay Debt (if debt > 0):
  - Calls account.repay_debt(amount) on the SumoAccount contract.
  - Transfers fee_token from the account to SumoLogin and clears debt.
  - The account must hold enough fee_token balance.

## Portfolio (Dashboard)
The dashboard is the project's portfolio view. It does not track token
balances; it tracks the state of the user's account and session security.

Key panels:
- Account identity: deterministic address, provider, and address_seed.
- Local session: current session key and its remaining block lifetime.
- On-chain state: deployed status, on-chain key, and on-chain expiry.
- Debt: current sponsor debt for this account.
- Network snapshot: current block, configured expiry target, proof mode.

If you want an asset portfolio (balances, NFTs, activity), add a Starknet
indexer or RPC-based balance reads and render them in this view.

## State management
- Session state is stored in a zustand store (frontend/store/session.ts).
- Cached computed addresses are stored in localStorage.

## Relayer and paymaster
- The relayer signs and submits all Login contract calls.
- The relayer address must match the sponsor_address configured in SumoLogin.
- The paymaster (if configured) can sponsor fees for the relayer flow.

See CONFIGURATION.md for all env vars.
