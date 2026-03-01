# Simple Deployment Guide

This guide explains exactly what to do step-by-step to deploy the Sumo Login system.

## The Big Picture (Read this first)

You have 3 contracts to manage.
*   **2 are just Blueprints (Declarations only):** You register their code so other contracts can use them. You **NEVER** deploy them directly.
*   **2 are Real Contracts (Deployments):** You create live versions of them on the blockchain.

*Note: The system relies on Garaga's maintained SP1 Verifier contracts which are already declared on Starknet.*

---

## Step 1: Declare Everything (Get the "ID Cards")

First, we tell Starknet: "Here is the code for these contracts." Starknet gives us a `class_hash` (like an ID card) for each one.

### 1. Declare the Account Blueprint (SumoAccount)
*   **What is it?** The code for user wallets.
*   **Why?** The Login contract needs this "ID card" to create new wallets for users later.
```bash
sncast declare --contract-name=SumoAccount --network=sepolia
```
✅ **SAVE THE OUTPUT:** `class_hash` (Let's call it `ACCOUNT_HASH`)

### 2. Declare the Verifier Wrapper (Groth16VerifierBN254)
*   **What is it?** A wrapper around the Garaga verified SP1 verifier.
```bash
sncast declare --contract-name=Groth16VerifierBN254 --network=sepolia
```
✅ **SAVE THE OUTPUT:** `class_hash` (Let's call it `VERIFIER_WRAPPER_HASH`)

### 3. Declare the Login App (SumoLogin)
*   **What is it?** The code for your main app.
```bash
sncast declare --contract-name=SumoLogin --network=sepolia
```
✅ **SAVE THE OUTPUT:** `class_hash` (Let's call it `LOGIN_HASH`)

---

## Step 2: Deploy the Real Contracts

Now we create the live contracts using the IDs we just got.

### 1. Deploy the Verifier
*   **Goal:** Create a running Verifier contract.
*   **Input:** None (it uses a hardcoded library hash internally).

```bash
sncast deploy \
  --class-hash <VERIFIER_WRAPPER_HASH>
```
✅ **SAVE THE OUTPUT:** `contract_address` (Let's call it `VERIFIER_ADDRESS`)

### 2. Deploy the Login App
*   **Goal:** Create your main SumoLogin contract.
*   **Input:** It needs:
    1.  `VERIFIER_ADDRESS` (From Step 2.1) -> SP1 verifier wrapper.
    2.  `NOIR_VERIFIER_ADDRESS` -> deployed Noir Ultra Keccak ZK Honk verifier contract address (Garaga-generated).
    3.  `UDC_ADDRESS` -> To deploy user accounts (Sepolia OZ UDC: `0x04a64cd09a853868621d94cae9952b106f2c36a3f81260f85de6696c6b050221`).
    4.  `ACCOUNT_HASH` (From Step 1.1) -> The blueprint for creating user wallets.
    5.  `FEE_TOKEN_ADDRESS` -> ERC20 used for debt repayment (STRK on Sepolia: `0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d`).
    6.  *(Optional SP1 checks)* -> issuer/header/modulus (use `0 0` pairs to disable).
    7.  `ENFORCE_EXPECTED_ISS_INDEX_MOD_4` -> `1` enforces index check even when expected index is `0` (recommended for production).
    8.  *(Optional Noir checks)* -> issuer/header/modulus reduced mod BN254 (use `0 0` pairs to disable).
    9.  `EXPECTED_PROGRAM_VKEY` -> SP1 program vkey as u256 (use `0 0` to disable).
    10. `SPONSOR_ADDRESS` -> Only this address can call deploy/login (use relayer address).
    11. `DEPLOY_COST` + `LOGIN_COST` -> u256 fees charged on deploy/rotate (use `0 0` to disable).
    12. `Expiry Cap` -> Max session duration in blocks (e.g. 3600).
    13. `Version` -> 1.

**Constructor Calldata Order:**
1. `verifier_address`
2. `noir_verifier_address`
3. `udc_address`
4. `account_class_hash`
5. `fee_token_address`
6. `expected_iss_b64_F` (low, high)
7. `expected_iss_index_mod_4` (low, high)
8. `enforce_expected_iss_index_mod_4` (`1` to enforce)
9. `expected_header_F` (low, high)
10. `expected_modulus_F` (low, high)
11. `expected_iss_b64_F_noir` (low, high)
12. `expected_header_F_noir` (low, high)
13. `expected_modulus_F_noir` (low, high)
14. `expected_program_vkey` (low, high)
15. `sponsor_address`
16. `deploy_cost` (low, high)
17. `login_cost` (low, high)
18. `expiry_cap`
19. `version`

Compute all `expected_*` pairs automatically from a JWT + live JWK:
```bash
python3 scripts/expected_constructor_values.py --jwt-file proofs/api_request.json
```
The script prints `low high` constructor pairs in the exact order above and also computes the SP1 `expected_program_vkey`.

**Example Command:**
```bash
sncast deploy \
  --class-hash <LOGIN_HASH> \
  --constructor-calldata \
    <VERIFIER_ADDRESS> \
    <NOIR_VERIFIER_ADDRESS> \
    0x04a64cd09a853868621d94cae9952b106f2c36a3f81260f85de6696c6b050221 \
    <ACCOUNT_HASH> \
    0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d \
    0 0 \
    0 0 \
    1 \
    0 0 \
    0 0 \
    0 0 \
    0 0 \
    0 0 \
    0 0 \
    <SPONSOR_ADDRESS> \
    0 0 \
    0 0 \
    3600 \
    1
```
✅ **DONE!** This output address is your `SumoLogin` contract.

> `NOIR_VERIFIER_ADDRESS` must be a deployed contract address, not a class hash.

---

## Summary Checklist

| Contract Name | Action | Result | Used By |
| :--- | :--- | :--- | :--- |
| **SumoAccount** | `declare` | `ACCOUNT_HASH` | Login (Constructor) |
| **Verifier** | `declare` + `deploy` | `VERIFIER_ADDRESS` | Login (Constructor) |
| **SumoLogin** | `declare` + `deploy` | **YOUR APP ADDRESS** | Frontend |
