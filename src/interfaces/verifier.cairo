use core::integer::u256;

#[starknet::interface]
pub trait IVerifier<TContractState> {
    fn verify_groth16_proof_bn254(
        self: @TContractState,
        full_proof_with_hints: Span<felt252>,
    ) -> (bool, Span<u256>);
}
