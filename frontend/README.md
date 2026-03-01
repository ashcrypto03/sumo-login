# SUMO Frontend

A Next.js client for the SUMO social-login flow on Starknet. It handles OAuth, session key generation, proof submission, and account onboarding.

## Quick start

```bash
npm install
npm run dev
```

## Environment

Create `frontend/.env.local` with the required values:

- `NEXT_PUBLIC_LOGIN_CONTRACT_ADDRESS`
- `NEXT_PUBLIC_ACCOUNT_DECLARE_HASH`
- `NEXT_PUBLIC_STARKNET_RPC_URL`
- `NEXT_PUBLIC_RELAYER_ADDRESS`
- `NEXT_PUBLIC_RELAYER_PRIVATE_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Optional:

- `NEXT_PUBLIC_TAPPER_CONTRACT_ADDRESS` (required for /tapper game)
- `NEXT_PUBLIC_PROVER_URL` (remote proof service)
- `NEXT_PUBLIC_ALLOW_MOCK_PROOF=true` (development only; never enable in production)
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (used for client-side Google ID token fallback)
- `NEXT_PUBLIC_PAYMASTER_URL` and `NEXT_PUBLIC_PAYMASTER_API_KEY`
- `NEXT_PUBLIC_EXPLORER_URL`

## Notes

- Session keys are held in memory and rotated on-chain when needed.
- If `NEXT_PUBLIC_PROVER_URL` is not set, the UI can fall back to mocked proofs for local demo flows.
- For real verification, run the prover API and set `NEXT_PUBLIC_PROVER_URL` to its `/prove` endpoint.
- For real proofs, the prover expects an RS256 JWT (Google ID token). If Supabase doesn't return an ID token, the frontend will ask the prover API to exchange the Supabase refresh token for a Google ID token (requires `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` on the prover).
