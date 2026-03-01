use starknet::ContractAddress;

#[starknet::interface]
pub trait IUdc<TContractState> {
    fn deploy_contract(
        ref self: TContractState,
        class_hash: felt252,
        salt: felt252,
        from_zero: bool,
        constructor_calldata: Span<felt252>,
    ) -> ContractAddress;
}
