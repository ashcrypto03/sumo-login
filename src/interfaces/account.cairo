use core::integer::u256;
use starknet::{ContractAddress, account::Call};

#[starknet::interface]
pub trait ISumoAccount<TContractState> {
    fn __validate__(self: @TContractState, calls: Span<Call>) -> felt252;
    fn __execute__(ref self: TContractState, calls: Span<Call>) -> Array<Span<felt252>>;
    fn __validate_deploy__(
        self: @TContractState,
        login_contract_address: ContractAddress,
        session_pubkey: felt252,
        session_expiry: u64,
        fee_token_address: ContractAddress,
        version: felt252,
    ) -> felt252;
    fn is_valid_signature(self: @TContractState, msg_hash: felt252, signature: Array<felt252>) -> felt252;

    fn rotate_key(ref self: TContractState, new_session_pubkey: felt252, new_session_expiry: u64);
    fn repay_debt(ref self: TContractState, amount: u256);

    fn get_active_key(self: @TContractState) -> felt252;
    fn get_key_expiry(self: @TContractState) -> u64;
    fn get_login_contract(self: @TContractState) -> ContractAddress;
}
