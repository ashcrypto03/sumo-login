use core::integer::u256;
use core::starknet::ContractAddress;

use sumo_login::login::ISumoLoginDispatcher;

use snforge_std::{
    declare,
    ContractClass,
    ContractClassTrait,
    DeclareResultTrait,
};

pub fn declare_contract(name: ByteArray) -> (ContractClass, felt252) {
    let contract = declare(name).unwrap().contract_class();
    let class_hash: felt252 = (*contract.class_hash).into();
    (*contract, class_hash)
}

pub fn deploy_contract(contract: ContractClass, calldata: Array<felt252>) -> ContractAddress {
    let (address, _) = contract.deploy(@calldata).expect('deploy failed');
    address
}


pub fn deploy_verifier() -> ContractAddress {
    let (contract, _) = declare_contract("MockVerifierBN254");
    deploy_contract(contract, array![])
}

pub fn deploy_udc() -> ContractAddress {
    let (contract, _) = declare_contract("MockUdc");
    deploy_contract(contract, array![])
}

pub fn declare_account_class_hash() -> felt252 {
    let (_, class_hash) = declare_contract("SumoAccount");
    class_hash
}

pub fn deploy_erc20() -> ContractAddress {
    let (contract, _) = declare_contract("MockErc20");
    deploy_contract(contract, array![])
}

pub fn deploy_login(
    verifier_address: ContractAddress,
    noir_verifier_address: ContractAddress,
    udc_address: ContractAddress,
    account_class_hash: felt252,
    fee_token_address: ContractAddress,
    expected_iss_b64_F: u256,
    expected_iss_index_mod_4: u256,
    expected_header_F: u256,
    expected_modulus_F: u256,
    expected_program_vkey: u256,
    sponsor_address: ContractAddress,
    deploy_cost: u256,
    login_cost: u256,
    expiry_cap: u64,
    version: felt252,
) -> (ContractAddress, ISumoLoginDispatcher) {
    deploy_login_with_noir_expected(
        verifier_address,
        noir_verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        expected_iss_b64_F,
        expected_iss_index_mod_4,
        expected_header_F,
        expected_modulus_F,
        0_u256,
        0_u256,
        0_u256,
        expected_program_vkey,
        sponsor_address,
        deploy_cost,
        login_cost,
        expiry_cap,
        version,
    )
}

pub fn deploy_login_with_noir_expected(
    verifier_address: ContractAddress,
    noir_verifier_address: ContractAddress,
    udc_address: ContractAddress,
    account_class_hash: felt252,
    fee_token_address: ContractAddress,
    expected_iss_b64_F: u256,
    expected_iss_index_mod_4: u256,
    expected_header_F: u256,
    expected_modulus_F: u256,
    expected_iss_b64_F_noir: u256,
    expected_header_F_noir: u256,
    expected_modulus_F_noir: u256,
    expected_program_vkey: u256,
    sponsor_address: ContractAddress,
    deploy_cost: u256,
    login_cost: u256,
    expiry_cap: u64,
    version: felt252,
) -> (ContractAddress, ISumoLoginDispatcher) {
    deploy_login_with_noir_expected_and_index_flag(
        verifier_address,
        noir_verifier_address,
        udc_address,
        account_class_hash,
        fee_token_address,
        expected_iss_b64_F,
        expected_iss_index_mod_4,
        1,
        expected_header_F,
        expected_modulus_F,
        expected_iss_b64_F_noir,
        expected_header_F_noir,
        expected_modulus_F_noir,
        expected_program_vkey,
        sponsor_address,
        deploy_cost,
        login_cost,
        expiry_cap,
        version,
    )
}

pub fn deploy_login_with_noir_expected_and_index_flag(
    verifier_address: ContractAddress,
    noir_verifier_address: ContractAddress,
    udc_address: ContractAddress,
    account_class_hash: felt252,
    fee_token_address: ContractAddress,
    expected_iss_b64_F: u256,
    expected_iss_index_mod_4: u256,
    enforce_expected_iss_index_mod_4: felt252,
    expected_header_F: u256,
    expected_modulus_F: u256,
    expected_iss_b64_F_noir: u256,
    expected_header_F_noir: u256,
    expected_modulus_F_noir: u256,
    expected_program_vkey: u256,
    sponsor_address: ContractAddress,
    deploy_cost: u256,
    login_cost: u256,
    expiry_cap: u64,
    version: felt252,
) -> (ContractAddress, ISumoLoginDispatcher) {
    let (contract, _) = declare_contract("SumoLogin");
    let calldata = array![
        verifier_address.into(),
        noir_verifier_address.into(),
        udc_address.into(),
        account_class_hash,
        fee_token_address.into(),
        expected_iss_b64_F.low.into(),
        expected_iss_b64_F.high.into(),
        expected_iss_index_mod_4.low.into(),
        expected_iss_index_mod_4.high.into(),
        enforce_expected_iss_index_mod_4,
        expected_header_F.low.into(),
        expected_header_F.high.into(),
        expected_modulus_F.low.into(),
        expected_modulus_F.high.into(),
        expected_iss_b64_F_noir.low.into(),
        expected_iss_b64_F_noir.high.into(),
        expected_header_F_noir.low.into(),
        expected_header_F_noir.high.into(),
        expected_modulus_F_noir.low.into(),
        expected_modulus_F_noir.high.into(),
        expected_program_vkey.low.into(),
        expected_program_vkey.high.into(),
        sponsor_address.into(),
        deploy_cost.low.into(),
        deploy_cost.high.into(),
        login_cost.low.into(),
        login_cost.high.into(),
        expiry_cap.into(),
        version,
    ];
    let address = deploy_contract(contract, calldata);
    let dispatcher = ISumoLoginDispatcher { contract_address: address };
    (address, dispatcher)
}
