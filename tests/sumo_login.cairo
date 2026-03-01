use core::starknet::contract_address_const;

use snforge_std::{
    start_cheat_caller_address,
    start_cheat_block_number,
    stop_cheat_caller_address,
};

use sumo_login::interfaces::account::{ISumoAccountDispatcher, ISumoAccountDispatcherTrait};
use sumo_login::login::ISumoLoginDispatcherTrait;
use sumo_login::mocks::verifier::{IMockVerifierDispatcher, IMockVerifierDispatcherTrait};

use crate::fixtures::proof::proof;
use crate::fixtures::real_proof::real_proof;
use crate::setup::{
    declare_account_class_hash,
    deploy_login,
    deploy_login_with_noir_expected,
    deploy_login_with_noir_expected_and_index_flag,
    deploy_erc20,
    deploy_udc,
    deploy_verifier,
    declare_contract,
    deploy_contract,
};
use crate::helpers::{
    build_payload_parts, PayloadParts, PROOF_SYSTEM_NOIR, PROOF_SYSTEM_SP1, SP1_PROGRAM_VKEY,
};

#[test]
#[fork(url: "https://api.cartridge.gg/x/starknet/sepolia", block_tag: latest)]
fn deploy_account_real_proof_success() {
    let (verifier_contract, _) = declare_contract("Groth16VerifierBN254");
    let verifier_address = deploy_contract(verifier_contract, array![]);
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    // Values derived from proofs/proof.json (big-endian u256 chunks)
    let eph_public_key0 = u256 { low: 0x1010101010101010101010101010101, high: 0x0 };
    let eph_public_key1 = u256 { low: 0x1010101010101010101010101010101, high: 0x0 };
    let address_seed = u256 { low: 0x2020202020202020202020202020202, high: 0x2020202020202020202020202020202 };
    let max_epoch = u256 { low: 0x77359400, high: 0x0 }; // 2000000000
    let iss_b64_F = u256 { low: 0xb4e6320a822bd18f84474666faa5e825, high: 0x10ba4530a360185276e611f62749d4ff };
    let iss_index_in_payload_mod_4 = u256 { low: 0x0, high: 0x0 };
    let header_F = u256 { low: 0x66a9af73317030e53eaacff1aac377bd, high: 0xe6a10d16380cb819bd7ed267cc79652f };
    let modulus_F = u256 { low: 0x57d383e91bfd97351fd2ba0ffca590cd, high: 0x45ea1e989bd43c3edfc393f1832a8e2e };

    let key0: felt252 = eph_public_key0.try_into().unwrap();
    let key1: felt252 = eph_public_key1.try_into().unwrap();
    let session_pubkey = key0 * 340282366920938463463374607431768211456 + key1;
    let session_expiry: u64 = 2000000000;

    let expiry_cap = session_expiry + 10;
    let version = 1;
    
    let (login_address, login) = deploy_login(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        0_u256,
        0_u256,
        0_u256,
        0_u256,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        0_u256,
        0_u256,
        expiry_cap,
        version,
    );

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let proof = real_proof();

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

    assert(account_address != contract_address_const::<0>(), 'deploy failed');
    stop_cheat_caller_address(login_address);
}

#[test]
fn deploy_account_success() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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
        proof_deploy,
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
    let active_key = account.get_active_key();
    assert(active_key == session_pubkey, 'key mismatch');
    let expiry = account.get_key_expiry();
    assert(expiry == session_expiry, 'expiry mismatch');

    stop_cheat_caller_address(login_address);
}

#[test]
fn deploy_account_noir_success() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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

    // Reconfigure mock to Noir shape: 8 public inputs (no vkey prefix).
    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    let mut noir_inputs = array![];
    noir_inputs.append(eph_public_key0);
    noir_inputs.append(eph_public_key1);
    noir_inputs.append(address_seed);
    noir_inputs.append(max_epoch);
    noir_inputs.append(iss_b64_F);
    noir_inputs.append(iss_index_in_payload_mod_4);
    noir_inputs.append(header_F);
    noir_inputs.append(modulus_F);
    mock_verifier.set_return_values(true, noir_inputs);

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof_deploy,
        PROOF_SYSTEM_NOIR,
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
    let active_key = account.get_active_key();
    assert(active_key == session_pubkey, 'key mismatch');
}

#[test]
fn deploy_account_noir_uses_noir_expected_fields() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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

    // SP1 expected fields are intentionally wrong; Noir expected fields must be used.
    let (login_address, login) = deploy_login_with_noir_expected(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        iss_b64_F + 1_u256,
        iss_index_in_payload_mod_4,
        header_F + 1_u256,
        modulus_F + 1_u256,
        iss_b64_F,
        header_F,
        modulus_F,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        0_u256,
        0_u256,
        expiry_cap,
        version,
    );

    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    let mut noir_inputs = array![];
    noir_inputs.append(eph_public_key0);
    noir_inputs.append(eph_public_key1);
    noir_inputs.append(address_seed);
    noir_inputs.append(max_epoch);
    noir_inputs.append(iss_b64_F);
    noir_inputs.append(iss_index_in_payload_mod_4);
    noir_inputs.append(header_F);
    noir_inputs.append(modulus_F);
    mock_verifier.set_return_values(true, noir_inputs);

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof_deploy,
        PROOF_SYSTEM_NOIR,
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
    let active_key = account.get_active_key();
    assert(active_key == session_pubkey, 'key mismatch');
}

#[test]
#[should_panic(expected: 'InvalidPublicIssIndex')]
fn enforce_expected_index_allows_zero_and_reverts_on_mismatch() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
        public_inputs: _public_inputs,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4: _iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
    } = parts;
    let expiry_cap = session_expiry + 10;
    let version = 1;

    // expected index is 0, but enforcement flag is enabled.
    let (login_address, login) = deploy_login_with_noir_expected_and_index_flag(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        iss_b64_F,
        0_u256,
        1,
        header_F,
        modulus_F,
        iss_b64_F,
        header_F,
        modulus_F,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        0_u256,
        0_u256,
        expiry_cap,
        version,
    );

    // Mock proof publishes index 1.
    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    let mut inputs = array![SP1_PROGRAM_VKEY];
    inputs.append(eph_public_key0);
    inputs.append(eph_public_key1);
    inputs.append(address_seed);
    inputs.append(max_epoch);
    inputs.append(iss_b64_F);
    inputs.append(1_u256);
    inputs.append(header_F);
    inputs.append(modulus_F);
    mock_verifier.set_return_values(true, inputs);

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let _ = login.deploy_account(
        proof_deploy,
        PROOF_SYSTEM_SP1,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        1_u256,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
        address_seed,
    );
}

#[test]
fn expected_index_zero_can_be_explicitly_unenforced() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
        public_inputs: _public_inputs,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4: _iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
    } = parts;
    let expiry_cap = session_expiry + 10;
    let version = 1;

    // expected index is 0 and enforcement flag is disabled.
    let (login_address, login) = deploy_login_with_noir_expected_and_index_flag(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        iss_b64_F,
        0_u256,
        0,
        header_F,
        modulus_F,
        iss_b64_F,
        header_F,
        modulus_F,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        0_u256,
        0_u256,
        expiry_cap,
        version,
    );

    // Mock proof publishes index 1; this should pass because index check is not enforced.
    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    let mut inputs = array![SP1_PROGRAM_VKEY];
    inputs.append(eph_public_key0);
    inputs.append(eph_public_key1);
    inputs.append(address_seed);
    inputs.append(max_epoch);
    inputs.append(iss_b64_F);
    inputs.append(1_u256);
    inputs.append(header_F);
    inputs.append(modulus_F);
    mock_verifier.set_return_values(true, inputs);

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof_deploy,
        PROOF_SYSTEM_SP1,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        1_u256,
        header_F,
        modulus_F,
        session_pubkey,
        session_expiry,
        address_seed,
    );

    assert(account_address != contract_address_const::<0>(), 'deploy failed');
}

#[test]
#[should_panic(expected: 'InvalidPublicIssB64')]
fn deploy_account_noir_expected_iss_mismatch_reverts() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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

    let (login_address, login) = deploy_login_with_noir_expected(
        verifier_address,
        verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        0_u256,
        iss_index_in_payload_mod_4,
        0_u256,
        0_u256,
        iss_b64_F + 1_u256,
        header_F,
        modulus_F,
        SP1_PROGRAM_VKEY,
        sponsor_address,
        0_u256,
        0_u256,
        expiry_cap,
        version,
    );

    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    let mut noir_inputs = array![];
    noir_inputs.append(eph_public_key0);
    noir_inputs.append(eph_public_key1);
    noir_inputs.append(address_seed);
    noir_inputs.append(max_epoch);
    noir_inputs.append(iss_b64_F);
    noir_inputs.append(iss_index_in_payload_mod_4);
    noir_inputs.append(header_F);
    noir_inputs.append(modulus_F);
    mock_verifier.set_return_values(true, noir_inputs);

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let _ = login.deploy_account(
        proof_deploy,
        PROOF_SYSTEM_NOIR,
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
}

#[test]
#[should_panic(expected: 'InvalidPublicInputsLen')]
fn noir_rejects_sp1_input_shape() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    // build_payload_parts configures the mock with SP1 shape (vkey + 8 inputs).
    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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

    let _ = login.deploy_account(
        proof_deploy,
        PROOF_SYSTEM_NOIR,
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
}

#[test]
#[should_panic(expected: 'UnauthorizedSponsor')]
fn unauthorized_sponsor_reverts() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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

    let (_login_address, login) = deploy_login(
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

    let _ = login.deploy_account(
        proof_deploy,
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
}

#[test]
#[should_panic(expected: 'InvalidPublicVKey')]
fn expected_vkey_mismatch_reverts() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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

    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    let mut inputs = array![SP1_PROGRAM_VKEY + 1_u256];
    inputs.append(eph_public_key0);
    inputs.append(eph_public_key1);
    inputs.append(address_seed);
    inputs.append(max_epoch);
    inputs.append(iss_b64_F);
    inputs.append(iss_index_in_payload_mod_4);
    inputs.append(header_F);
    inputs.append(modulus_F);
    mock_verifier.set_return_values(true, inputs);

    let _ = login.deploy_account(
        proof_deploy,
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
}

#[test]
fn login_cost_added_on_rotate() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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
    let proof_rotate = proof();
    let expiry_cap = session_expiry + 10;
    let version = 1;
    let deploy_cost = 5_u256;
    let login_cost = 2_u256;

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
        proof_deploy,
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

    let before = login.get_debt(account_address);
    assert(before == deploy_cost, 'deploy debt mismatch');

    login.login_rotate_key(
        proof_rotate,
        PROOF_SYSTEM_SP1,
        eph_public_key0,
        eph_public_key1,
        address_seed,
        max_epoch,
        iss_b64_F,
        iss_index_in_payload_mod_4,
        header_F,
        modulus_F,
        account_address,
        session_pubkey,
        session_expiry,
    );

    let after = login.get_debt(account_address);
    assert(after == deploy_cost + login_cost, 'login debt mismatch');
}

#[test]
fn repay_on_behalf_caps_to_debt() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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
        0_u256,
        expiry_cap,
        version,
    );

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof_deploy,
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

    // repay_on_behalf is restricted to self-account caller.
    start_cheat_caller_address(login_address, account_address);
    login.repay_on_behalf(account_address, 10_u256);

    let after = login.get_debt(account_address);
    assert(after == 0_u256, 'debt not cleared');
}

#[test]
#[should_panic(expected: 'UnauthorizedCaller')]
fn repay_on_behalf_rejects_third_party_caller() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: proof_deploy,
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
        0_u256,
        expiry_cap,
        version,
    );

    start_cheat_block_number(login_address, session_expiry - 1);
    start_cheat_caller_address(login_address, sponsor_address);

    let account_address = login.deploy_account(
        proof_deploy,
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

    // Sponsor is not allowed to directly clear account debt.
    login.repay_on_behalf(account_address, 10_u256);
}

#[test]
#[should_panic]
fn invalid_proof_reverts() {
    let verifier_address = deploy_verifier();
    let udc_address = deploy_udc();
    let account_class_hash = declare_account_class_hash();
    let fee_token_address = deploy_erc20();
    let sponsor_address = contract_address_const::<0x123>();

    let parts = build_payload_parts(verifier_address, proof());
    let PayloadParts {
        proof: _proof,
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

    let bad_proof: Array<felt252> = array![0];

    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    mock_verifier.set_return_values(false, array![]);

    let _ = login.deploy_account(
        bad_proof,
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
}

#[test]
#[should_panic(expected: 'AccountAddressMismatch')]
fn login_account_mismatch_reverts() {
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

    let wrong_account = contract_address_const::<0xdead>();
    let _ = login.login_rotate_key(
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
        wrong_account,
        session_pubkey,
        session_expiry,
    );
}

#[test]
#[should_panic(expected: 'SessionKeyExpired')]
fn expiry_cap_enforced() {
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
    let expiry_cap = 1;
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

    start_cheat_caller_address(login_address, sponsor_address);
    let _ = login.deploy_account(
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
}

#[test]
fn expiry_equal_cap_succeeds() {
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
    let expiry_cap = session_expiry;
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

    start_cheat_block_number(login_address, 0);
    start_cheat_caller_address(login_address, sponsor_address);

    let _account_address = login.deploy_account(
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
}

#[test]
#[should_panic(expected: 'SessionKeyExpired')]
fn expiry_equal_current_reverts() {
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

    start_cheat_block_number(login_address, session_expiry);
    start_cheat_caller_address(login_address, sponsor_address);

    let _ = login.deploy_account(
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
}

#[test]
#[should_panic(expected: 'SessionKeyExpired')]
fn expiry_above_cap_by_one_reverts() {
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
    assert(session_expiry > 0, 'expiry too small');
    let expiry_cap = session_expiry - 1;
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

    start_cheat_block_number(login_address, 0);
    start_cheat_caller_address(login_address, sponsor_address);

    let _ = login.deploy_account(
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
}
