# Configuration

This project uses environment variables in two places: the frontend and the
prover API. Values are typically set in frontend/.env.local and zk/.env, but
you can also export them in your shell.

## Frontend (frontend/.env.local)
Core network and contract configuration:
- NEXT_PUBLIC_STARKNET_NETWORK        (default: sepolia)
- NEXT_PUBLIC_NETWORK_LABEL           (optional label override)
- NEXT_PUBLIC_STARKNET_RPC_URL        (RPC endpoint)
- NEXT_PUBLIC_VERIFIER_CONTRACT_ADDRESS
- NEXT_PUBLIC_LOGIN_CONTRACT_ADDRESS
- NEXT_PUBLIC_ACCOUNT_DECLARE_HASH
- NEXT_PUBLIC_TAPPER_CONTRACT_ADDRESS
- NEXT_PUBLIC_UDC_ADDRESS             (default OZ UDC on Sepolia)
- NEXT_PUBLIC_GAS_TOKEN_ADDRESS       (used for display and paymaster gas token)
- NEXT_PUBLIC_SESSION_TTL_BLOCKS      (default 3600)

Proof and auth configuration:
- NEXT_PUBLIC_PROVER_URL              (set to http://host:port/prove)
- NEXT_PUBLIC_ALLOW_MOCK_PROOF        (true for local dev only)
- NEXT_PUBLIC_PROOF_SYSTEM            (sp1 or noir; default proof system)
- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY
- NEXT_PUBLIC_GOOGLE_CLIENT_ID        (client-side token fallback)

Relayer and paymaster:
- NEXT_PUBLIC_RELAYER_ADDRESS
- NEXT_PUBLIC_RELAYER_PRIVATE_KEY
- NEXT_PUBLIC_PAYMASTER_URL
- NEXT_PUBLIC_PAYMASTER_API_KEY

UI helpers:
- NEXT_PUBLIC_EXPLORER_URL            (optional explorer override)

Notes:
- The relayer address must match sponsor_address set in the Login contract.
- fee_token_address is configured when SumoLogin is deployed. Use the same
  token address in NEXT_PUBLIC_GAS_TOKEN_ADDRESS so the UI matches on-chain
  debt repayment expectations.
- The UI stores proof system selection in localStorage; it overrides
  NEXT_PUBLIC_PROOF_SYSTEM when set.

## Prover API (zk/.env or shell)
- PROVER_PORT         (default 3001)
- JWKS_CACHE_TTL      (default 3600 seconds)
- GOOGLE_CLIENT_ID    (for refresh token exchange)
- GOOGLE_CLIENT_SECRET
- NARGO_BIN           (optional override for nargo binary path)
- BB_BIN              (optional override for bb binary path)
- BB_CRS_PATH         (optional CRS directory for bb; defaults to ~/.bb/crs)
- BB_CRS_MIN_BYTES    (optional non-zero size threshold check for local CRS file)

Optional SP1 network settings:
- SP1_PROVER=network
- NETWORK_PRIVATE_KEY (whitelisted key for Succinct network)

## Runtime notes
- The prover will set TMPDIR to ~/.sp1/tmp on macOS to avoid Docker mount issues.
- On Apple Silicon, it also sets DOCKER_DEFAULT_PLATFORM=linux/amd64.

## Contract deployment alignment
When deploying SumoLogin, make sure these values align with the frontend:
- sponsor_address == NEXT_PUBLIC_RELAYER_ADDRESS
- fee_token_address == NEXT_PUBLIC_GAS_TOKEN_ADDRESS (or your chosen token)
- expected_program_vkey == output of `vkey_u256` (or 0 to disable)
- expected_iss_b64_F_noir / expected_header_F_noir / expected_modulus_F_noir
  must use BN254 field reduction for Noir (or 0 to disable)
