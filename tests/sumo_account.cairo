use core::starknet::contract_address_const;
use snforge_std::{
    start_cheat_block_number,
    start_cheat_caller_address,
};

use sumo_login::interfaces::account::{ISumoAccountDispatcher, ISumoAccountDispatcherTrait};
use sumo_login::login::ISumoLoginDispatcherTrait;
use sumo_login::mocks::erc20::{IMockErc20Dispatcher, IMockErc20DispatcherTrait};

use crate::fixtures::proof::proof;
use crate::helpers::{build_payload_parts, PayloadParts, PROOF_SYSTEM_SP1, SP1_PROGRAM_VKEY};
use crate::setup::{
    declare_account_class_hash,
    deploy_login,
    deploy_erc20,
    deploy_udc,
    deploy_verifier,
};

#[test]
fn invalid_signature_is_rejected() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof,
        public_inputs: _public_inputs,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
    } = parts;
    let expiry_cap = session_expiry + 10;
    let version = 1;

    let (login_address, login) = deploy_login(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        0_u256,
        0_u256,
        expiry_cap,
        version,
    );

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof,
        PROOF_SYSTEM_SP1,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
        address_seed,
    );


    let account = ISumoAccountDispatcher { contract_address: account_address };
    let sig = array![0, 0];
    let ok = account.is_valid_signature(123, sig);
    assert(ok == 0, 'signature should be invalid');
}

#[test]
fn repay_debt_clears_login_debt() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof,
        public_inputs: _public_inputs,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
    } = parts;
    let expiry_cap = session_expiry + 10;
    let version = 1;

    let deploy_cost = 5_u256;
    let login_cost = 1_u256;

    let (login_address, login) = deploy_login(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        deploy_cost,
        login_cost,
        expiry_cap,
        version,
    );

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof,
        PROOF_SYSTEM_SP1,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
        address_seed,
    );

    let debt = login.get_debt(account_address);
    assert(debt == deploy_cost, 'debt mismatch');

    let token = IMockErc20Dispatcher { contract_address: fee_token_address };
    token.mint(account_address, deploy_cost);

    // repay_on_behalf in Login requires caller == account_address.
    start_cheat_caller_address(login_address, account_address);
    let account = ISumoAccountDispatcher { contract_address: account_address };
    account.repay_debt(deploy_cost);

    let remaining = login.get_debt(account_address);
    assert(remaining == 0_u256, 'debt not cleared');

    let login_balance = token.balance_of(login_address);
    assert(login_balance == deploy_cost, 'login not paid');
}

#[test]
#[should_panic(expected: 'InsufficientDebtRepayment')]
fn repay_debt_reverts_on_insufficient_amount() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof,
        public_inputs: _public_inputs,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
    } = parts;
    let expiry_cap = session_expiry + 10;
    let version = 1;

    let deploy_cost = 5_u256;
    let login_cost = 1_u256;

    let (login_address, login) = deploy_login(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        deploy_cost,
        login_cost,
        expiry_cap,
        version,
    );

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof,
        PROOF_SYSTEM_SP1,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
        address_seed,
    );

    let token = IMockErc20Dispatcher { contract_address: fee_token_address };
    token.mint(account_address, deploy_cost);

    // Keep Login caller context aligned with account-initiated debt repayment.
    start_cheat_caller_address(login_address, account_address);
    let account = ISumoAccountDispatcher { contract_address: account_address };
    account.repay_debt(4_u256);
}
