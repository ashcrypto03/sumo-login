use sumo_login::interfaces::udc::IUdc;

#[starknet::contract]
pub mod MockUdc {
    use starknet::{ContractAddress, SyscallResultTrait, get_caller_address, syscalls};
    use core::hash::{HashStateExTrait, HashStateTrait};
    use core::poseidon::PoseidonTrait;
    use super::IUdc;

    #[storage]
    struct Storage {}

    #[abi(embed_v0)]
    impl MockUdcImpl of IUdc<ContractState> {
        fn deploy_contract(
            ref self: ContractState,
            class_hash: felt252,
            salt: felt252,
            from_zero: bool,
            constructor_calldata: Span<felt252>,
        ) -> ContractAddress {
            let mut effective_salt = salt;
            if !from_zero {
                let caller: felt252 = get_caller_address().into();
                effective_salt = PoseidonTrait::new().update_with(caller).update_with(salt).finalize();
            }
            let (address, _) = syscalls::deploy_syscall(
                class_hash.try_into().unwrap(),
                effective_salt,
                constructor_calldata,
                from_zero,
            )
            .unwrap_syscall();
            address
        }
    }
}
