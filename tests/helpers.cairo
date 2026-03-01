use core::array::{ArrayTrait};
use core::integer::u256;
use core::traits::TryInto;
use starknet::ContractAddress;
use sumo_login::mocks::verifier::{IMockVerifierDispatcher, IMockVerifierDispatcherTrait};

const TWO_POWER_128: felt252 = 340282366920938463463374607431768211456;
pub const SP1_PROGRAM_VKEY: u256 = 0x006cac26422d2aec1c9dcec1336e7772daba0d7e76c3f19e03ec251b763234c3_u256;
pub const PROOF_SYSTEM_SP1: felt252 = 0;
pub const PROOF_SYSTEM_NOIR: felt252 = 1;

#[derive(Drop)]
pub struct PayloadParts {
    pub proof: Array<felt252>,
    pub public_inputs: Array<u256>,
    pub eph_public_key0: u256,
    pub eph_public_key1: u256,
    pub address_seed: u256,
    pub max_epoch: u256,
    pub iss_b64_F: u256,
    pub iss_index_in_payload_mod_4: u256,
    pub header_F: u256,
    pub modulus_F: u256,
    pub session_pubkey: felt252,
    pub session_expiry: u64,
}

pub fn build_payload_parts(verifier_address: ContractAddress, proof: Array<felt252>) -> PayloadParts {
    // Use default values for testing since we use a MockVerifier
    let eph_public_key0: u256 = 123456789_u256;
    let eph_public_key1: u256 = 987654321_u256;
    let address_seed: u256 = 11111_u256;
    let max_epoch: u256 = 1000000_u256;

    // Use 0 for others
    let iss_b64_F: u256 = 0_u256;
    let iss_index_in_payload_mod_4: u256 = 0_u256;
    let header_F: u256 = 0_u256;
    let modulus_F: u256 = 0_u256;

    let mut public_inputs: Array<u256> = ArrayTrait::new();
    public_inputs.append(eph_public_key0);
    public_inputs.append(eph_public_key1);
    public_inputs.append(address_seed);
    public_inputs.append(max_epoch);
    public_inputs.append(iss_b64_F);
    public_inputs.append(iss_index_in_payload_mod_4);
    public_inputs.append(header_F);
    public_inputs.append(modulus_F);

    let key0: felt252 = eph_public_key0.try_into().unwrap();
    let key1: felt252 = eph_public_key1.try_into().unwrap();
    let session_pubkey = key0 * TWO_POWER_128 + key1;
    let session_expiry: u64 = max_epoch.try_into().unwrap();

    // Configure MockVerifier
    let mock_verifier = IMockVerifierDispatcher { contract_address: verifier_address };
    let mut inputs = array![SP1_PROGRAM_VKEY];
    inputs.append(eph_public_key0);
    inputs.append(eph_public_key1);
    inputs.append(address_seed);
    inputs.append(max_epoch);
    inputs.append(iss_b64_F);
    inputs.append(iss_index_in_payload_mod_4);
    inputs.append(header_F);
    inputs.append(modulus_F);
    
    mock_verifier.set_return_values(true, inputs);

    PayloadParts {
        proof,
        public_inputs,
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
    }
}
