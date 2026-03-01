use core::integer::u256;
use crate::interfaces::verifier::IVerifier;

#[starknet::interface]
pub trait IMockVerifier<TContractState> {
    fn set_return_values(ref self: TContractState, success: bool, inputs: Array<u256>);
}

#[starknet::contract]
pub mod MockVerifierBN254 {
    use super::{IVerifier, IMockVerifier, u256};
    use starknet::storage::{
        StoragePointerReadAccess, StoragePointerWriteAccess,
        Map, StorageMapReadAccess, StorageMapWriteAccess
    };

    #[storage]
    struct Storage {
        success: bool,
        inputs_len: usize,
        inputs: Map<usize, u256>,
    }

    #[constructor]
    fn constructor(ref self: ContractState) {
        self.success.write(true);
        self.inputs_len.write(0);
    }

    #[abi(embed_v0)]
    impl MockVerifierSetup of IMockVerifier<ContractState> {
        fn set_return_values(ref self: ContractState, success: bool, inputs: Array<u256>) {
            self.success.write(success);
            self.inputs_len.write(inputs.len());
            let mut i = 0;
            while i < inputs.len() {
                self.inputs.write(i, *inputs.at(i));
                i += 1;
            };
        }
    }

    #[abi(embed_v0)]
    impl MockVerifierImpl of IVerifier<ContractState> {
        fn verify_groth16_proof_bn254(
            self: @ContractState,
            full_proof_with_hints: Span<felt252>,
        ) -> (bool, Span<u256>) {
            let ok = self.success.read();
            if !ok {
                return (false, array![].span());
            }
            
            let mut output = array![];
            let len = self.inputs_len.read();
            let mut i = 0;
            while i < len {
                output.append(self.inputs.read(i));
                i += 1;
            };
            (true, output.span())
        }
    }

    #[abi(embed_v0)]
    impl MockNoirVerifierImpl of crate::interfaces::noir_verifier::INoirVerifier<ContractState> {
        fn verify_ultra_keccak_zk_honk_proof(
            self: @ContractState,
            full_proof_with_hints: Span<felt252>,
        ) -> Result<Span<u256>, felt252> {
            let ok = self.success.read();
            if !ok {
                return Result::Err('InvalidProof');
            }

            let mut output = array![];
            let len = self.inputs_len.read();
            let mut i = 0;
            while i < len {
                output.append(self.inputs.read(i));
                i += 1;
            };
            Result::Ok(output.span())
        }
    }
}
