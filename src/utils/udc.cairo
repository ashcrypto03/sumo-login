use core::integer::u256;
use starknet::ContractAddress;
use crate::utils::hash::hash_on_elements;

pub const CONTRACT_ADDRESS_PREFIX: felt252 = 'STARKNET_CONTRACT_ADDRESS';
pub const L2_ADDRESS_UPPER_BOUND: felt252 = 0x7ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff00;

pub fn compute_contract_address(
    deployer_address: ContractAddress,
    class_hash: felt252,
    constructor_calldata: Span<felt252>,
    salt: felt252,
) -> ContractAddress {
    let constructor_calldata_hash = hash_on_elements(constructor_calldata);
    let data = array![
        CONTRACT_ADDRESS_PREFIX,
        deployer_address.into(),
        salt,
        class_hash,
        constructor_calldata_hash,
    ];
    let raw_address = hash_on_elements(data.span());
    let raw_u256: u256 = raw_address.into();
    let bound_u256: u256 = L2_ADDRESS_UPPER_BOUND.into();
    let bounded_u256 = raw_u256 % bound_u256;
    let bounded_felt: felt252 = bounded_u256.try_into().unwrap();
    bounded_felt.try_into().unwrap()
}
