# User Guide

This guide explains the app from an end-user point of view.

## What this app does
- You log in with Google.
- A zero-knowledge proof shows you own that Google identity.
- A deterministic Starknet account is deployed or updated for you.
- A short-lived session key is used to sign transactions.

You never paste or store a long-term private key in the UI.

## Key concepts
- Session key: a temporary key created on your device to sign transactions.
- Expiry: the block height when the session key stops working.
- Deterministic account: the same login always maps to the same account address.
- Debt: a counter for deploy/rotate fees sponsored by the relayer.

## Typical flow
1) Log in with Google.
2) The app generates a session key and expiry.
3) The app requests a proof from the prover API.
4) Click Deploy Account (first time) or Rotate Session Key (later).
5) Use the account in the app while the session is valid.

## Rotate Session Key
Rotate the session key before it expires if you want to keep using the account.
If the session expires, transactions will fail until you rotate again.

## Debt and Repay
The relayer can pay for deployment and rotation. If that is enabled:
- Debt is tracked on-chain per account.
- If debt > 0, the account will not execute other actions until it is repaid.
- Click Repay Debt to transfer the fee token from your account to the Login
  contract and clear the debt.

You may need to fund the account with the fee token (usually STRK) before
repaying.

## What happens if you do nothing
- If you do not rotate, the session expires and transactions are rejected.
- If you do not repay debt, the account requires a repay_debt call before
  executing other actions.

## Security tips
- Treat the session key like a password. Do not share it.
- If your device is compromised, rotate the session key immediately.
- Always verify the account address shown in the UI matches expectations.
