# SUMO Login — Starknet Reimplementation

A clean, minimal reimplementation of the SUMO social‑login smart wallet on Starknet.

## Highlights
- Real Groth16 BN254 proof verification (Garaga)
- Optional Noir Ultra Keccak ZK Honk proofs (Garaga)
- Deterministic account deployment via UDC
- Session key rotation + expiry enforcement
- Strict debt gate before execution

## Quickstart
- `scarb build`
- `snforge test`

## ZK Prover (SP1 Groth16)

Prerequisites:
- Rust toolchain + SP1 (per Succinct docs).
- Python 3 (for Garaga calldata generation).

### 1) Build the SP1 program
```bash
cd zk/sp1/program
cargo prove build
```

### 2) Get the program vkey (for deployment)
```bash
cd zk/sp1/script
cd ../script
cargo run -r --bin vkey_u256
```

### 3) Run the prover API

Prerequisite: Install the Garaga CLI (version 1.0.1+):
```bash
pip install garaga==1.0.1
```

Run the API:
```bash
cd zk
cargo run -r -p apis -- --port 3001
```

The prover API uses a Python script (`zk/sp1/script/scripts/garaga_sp1_calldata.py`) which invokes the `garaga` CLI to generate compatible calldata for the Garaga v1.0.1 maintained contracts.


> On macOS, Docker doesn't have access to `/var/folders` by default. The prover sets
> `TMPDIR=~/.sp1/tmp` automatically to avoid mount failures. If you override `TMPDIR`,
> ensure it points to a path Docker can access (e.g. under `/Users`).
>
> If you're on Apple Silicon, the prover also sets `DOCKER_DEFAULT_PLATFORM=linux/amd64`
> to ensure the gnark image runs correctly.
>
> If Docker exits with status 137 (exit status 35072), it's an OOM kill. Increase Docker
> Desktop memory to 12–16 GB and try again.

Set `NEXT_PUBLIC_PROVER_URL=http://localhost:3001/prove` in the frontend to use real proofs.
Set `NEXT_PUBLIC_PROOF_SYSTEM=sp1` (default) or `noir` to choose the proof system.

If you rely on Supabase OAuth, also set these env vars for the prover API so it can
exchange the Supabase refresh token for a Google ID token:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

> The prover uses `ProverClient::from_env()`. You can set `SP1_PROVER=network` if you want to use
> the SP1 prover network (requires a whitelisted key).
>
> The verifier constants are generated from `zk/sp1/script/assets/vk_sp1.json`. If you upgrade SP1,
> regenerate the Garaga verifier constants and replace this file + `src/verifier_constants.cairo`.

```bash
cargo run --release --bin prove
```

## ZK Prover (Noir)

Prerequisites:
- Nargo 1.0.0-beta.16 (`noirup -v 1.0.0-beta.16`).
- Barretenberg 3.0.0-nightly.20251104 (`bbup -v 3.0.0-nightly.20251104`).
- Garaga CLI 1.0.1 (`pip install garaga==1.0.1`).

### 1) Build the Noir circuit
```bash
cd zk/noir
nargo build
mkdir -p /tmp/bb-crs && [ -f /tmp/bb-crs/g1.dat ] || cp ~/.bb/crs/bn254_g1.dat /tmp/bb-crs/g1.dat
bb write_vk -s ultra_honk --oracle_hash keccak -b target/noir.json -o target -c /tmp/bb-crs
garaga gen --system ultra_keccak_zk_honk --vk target/vk

cd zk/noir && nargo check && nargo test && nargo build
```

### 2) Deploy the Noir verifier
The `garaga gen` step creates a Cairo project containing the verifier contract and constants.
Deploy that verifier and pass its address as `noir_verifier_address` when deploying `SumoLogin`.
Do not reuse an old Noir verifier class hash from another circuit build.

### 3) Run the prover API
```bash
cd zk
cargo run -r -p apis -- --port 3001
```

Use `proof_system=noir` in the prover request (or set `NEXT_PUBLIC_PROOF_SYSTEM=noir` in the frontend,
or use the UI selector). The API invokes `nargo` + `bb` to generate proofs.

> Noir proof generation now enforces JWT signature verification inside the circuit (RS256 / PKCS#1 v1.5),
> and computes the same public input payload as SP1.
>
> If `bb` cannot fetch CRS over HTTP in your environment, the Noir script bootstraps
> `bn254_g1.dat` into `BB_CRS_PATH` (or `~/.bb/crs`) via HTTPS. You can override:
> - `BB_CRS_PATH` (custom CRS directory)
> - `BB_CRS_MIN_BYTES` (optional non-zero size threshold check)
>
> On first Noir run, the prover sizes CRS to the circuit requirement (currently ~512 MiB),
> so proof generation may take several minutes before the first response.
>
> After warm-up, the API reuses compiled circuit + cached VK and only runs witness/proving per request.

## Scripts
Requires Node + `pnpm install`/`npm install`.

- Compute deterministic address:
```
node --loader ts-node/esm scripts/compute_address.ts \
  --address-seed 0x... --version 1 \
  --login 0x... --fee-token 0x... --udc 0x... --account-class-hash 0x...
```

- Encode public inputs (ordered array):
```
node --loader ts-node/esm scripts/encode_public_inputs.ts \
  --eph-key0 0x... --eph-key1 0x... --address-seed 0x... --max-epoch 123456 \
  --iss-b64-f 0x... --iss-index-mod-4 0x... --header-f 0x... --modulus-f 0x...
```

## Assumptions
- Accounts are deployed with zero session key/expiry and rotated immediately after deploy.
  This keeps deterministic addresses stable without weakening proof checks.
- `repay_on_behalf` is only callable by the account itself; repayment is performed via `SumoAccount.repay_debt`.
- Issuer/header/modulus checks are optional (enforced only if configured as non‑zero).

## Docs
- SPEC.md
- ARCHITECTURE.md
- SECURITY.md
## Troubleshooting

See [TROUBLESHOOTING.md](TROUBLESHOOTING.md) for help with common errors like `InvalidPublicVKey`.
