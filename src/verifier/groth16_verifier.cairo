#[starknet::contract]
mod Groth16VerifierBN254 {
    use crate::interfaces::verifier::IVerifier;

    // Garaga v1.0.1 SP1 Groth16 Verifier Class Hash
    const SP1_VERIFIER_CLASS_HASH: felt252 =
        0x4b22453df42037dd61390736454e8390910adfbbc1fa9d85613e6f375f4de22;

    #[storage]
    struct Storage {}

    #[abi(embed_v0)]
    impl IGroth16VerifierBN254 of IVerifier<ContractState> {
        fn verify_groth16_proof_bn254(
            self: @ContractState, full_proof_with_hints: Span<felt252>,
        ) -> (bool, Span<u256>) {
            // We must construct the calldata for the library call.
            // The target entrypoint 'verify_sp1_groth16_proof_bn254' expects a Span<felt252>,
            // which in the Starknet ABI is serialized as [len, element1, element2, ...].
            let mut calldata: Array<felt252> = array![];
            calldata.append(full_proof_with_hints.len().into());
            let mut i = 0;
            while i < full_proof_with_hints.len() {
                calldata.append(*full_proof_with_hints.at(i));
                i += 1;
            };

            // Call the maintained SP1 Verifier class.
            let result_serialized = starknet::syscalls::library_call_syscall(
                SP1_VERIFIER_CLASS_HASH.try_into().unwrap(),
                selector!("verify_sp1_groth16_proof_bn254"),
                calldata.span()
            );

            let mut res = match result_serialized {
                Result::Ok(data) => data,
                Result::Err(_data) => {
                    // Syscall failed or target reverted.
                    return (false, array![].span());
                }
            };

            // The verifier returns Result<(u256, Span<u256>), felt252>
            // Serialization of Result: 0 for Ok, 1 for Err.
            let variant = res.pop_front();
            if variant.is_some() && *variant.unwrap() == 0 {
                // Ok variant.
                // Payload is (u256, Span<u256>)
                let (vkey, public_inputs) = match Serde::<(u256, Span<u256>)>::deserialize(ref res) {
                    Option::Some(val) => val,
                    Option::None => { return (false, array![].span()); }
                };
                
                // Return (true, [vkey, pi0, pi1, pi2, pi3, pi4, pi5, pi6, pi7])
                let mut output = array![vkey];
                let mut j = 0;
                while j < public_inputs.len() {
                    output.append(*public_inputs.at(j));
                    j += 1;
                };
                (true, output.span())
            } else {
                // Err variant or empty response.
                (false, array![].span())
            }
        }
    }
}
