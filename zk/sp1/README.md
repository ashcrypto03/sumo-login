# SUMO SP1 (Groth16)

SP1 zkVM program + host tooling used by the SUMO prover API.

## Requirements

- [Rust](https://rustup.rs/)
- [SP1](https://docs.succinct.xyz/docs/sp1/getting-started/install)

## Running the Program

### Build the guest program
```sh
cd program
cargo prove build
```

### Get the SP1 program vkey (for on-chain checks)
```sh
cd script
cargo run -r --bin vkey_u256
```

### Generate proofs (via the API)
The API uses `sumo-script` as a library. See the root README for how to run the prover API.

## Using the Prover Network

We highly recommend using the [Succinct Prover Network](https://docs.succinct.xyz/docs/network/introduction) for any non-trivial programs or benchmarking purposes. For more information, see the [key setup guide](https://docs.succinct.xyz/docs/network/developers/key-setup) to get started.

To get started, copy the example environment file:

```sh
cp .env.example .env
```

Then, set the `SP1_PROVER` environment variable to `network` and set the `NETWORK_PRIVATE_KEY`
environment variable to your whitelisted private key.

For example, to generate proofs using the prover network, run the prover API with:

```sh
SP1_PROVER=network NETWORK_PRIVATE_KEY=... cargo run -r -p apis
```
