use core::array::{Array, ArrayTrait, SpanTrait};
use core::integer::u256;
use core::serde::Serde;
use starknet::{
    ContractAddress,
    get_caller_address,
    get_block_number,
    get_contract_address,
    syscalls,
};
use core::traits::Into;

use crate::interfaces::account::ISumoAccountDispatcher;
use crate::interfaces::udc::IUdcDispatcher;
use crate::utils::errors::{Error, require};
use crate::utils::hash::hash_on_elements;

const SP1_PUBLIC_INPUTS_LEN: usize = 9; // [vkey, pi0...pi7]
const NOIR_PUBLIC_INPUTS_LEN: usize = 8; // [pi0...pi7]
const PROOF_SYSTEM_SP1: felt252 = 0;
const PROOF_SYSTEM_NOIR: felt252 = 1;

#[derive(Drop)]
pub struct ProofPayload {
    pub eph_public_key0: u256,
    pub eph_public_key1: u256,
    pub address_seed: u256,
    pub max_epoch: u256,
    pub iss_b64_F: u256,
    pub iss_index_in_payload_mod_4: u256,
    pub header_F: u256,
    pub modulus_F: u256,
}


#[starknet::interface]
pub trait ISumoLogin<TContractState> {
    fn deploy_account(
        ref self: TContractState,
        proof: Array<felt252>,
        proof_system: felt252,
        eph_public_key0: u256,
        eph_public_key1: u256,
        payload_address_seed: u256,
        max_epoch: u256,
        iss_b64_F: u256,
        iss_index_in_payload_mod_4: u256,
        header_F: u256,
        modulus_F: u256,
        session_pubkey: felt252,
        session_expiry: u64,
        address_seed: u256,
    ) -> ContractAddress;

    fn login_rotate_key(
        ref self: TContractState,
        proof: Array<felt252>,
        proof_system: felt252,
        eph_public_key0: u256,
        eph_public_key1: u256,
        address_seed: u256,
        max_epoch: u256,
        iss_b64_F: u256,
        iss_index_in_payload_mod_4: u256,
        header_F: u256,
        modulus_F: u256,
        account_address: ContractAddress,
        new_session_pubkey: felt252,
        new_session_expiry: u64,
    );

    fn get_udc_address(self: @TContractState) -> ContractAddress;
    fn compute_address(self: @TContractState, address_seed: u256) -> ContractAddress;
    fn get_expiry_cap(self: @TContractState) -> u64;
    fn get_debt(self: @TContractState, account_address: ContractAddress) -> u256;
    fn repay_on_behalf(ref self: TContractState, account_address: ContractAddress, amount: u256);
}
use crate::utils::udc::compute_contract_address;

#[starknet::contract]
pub mod SumoLogin {
    use super::{ArrayTrait, ContractAddress, Error, ISumoLogin, ISumoAccountDispatcher, SpanTrait};
    use crate::interfaces::account::ISumoAccountDispatcherTrait;
    use crate::interfaces::udc::IUdcDispatcherTrait;
    use super::{
        IUdcDispatcher, ProofPayload, NOIR_PUBLIC_INPUTS_LEN, PROOF_SYSTEM_NOIR,
        PROOF_SYSTEM_SP1, SP1_PUBLIC_INPUTS_LEN, Serde,
    };
    use super::{compute_contract_address, get_block_number, get_caller_address, get_contract_address, Into};
    use super::{hash_on_elements, require, syscalls, u256};
    use core::hash::{HashStateExTrait, HashStateTrait};
    use core::poseidon::PoseidonTrait;
    use starknet::storage::{
        Map,
        StorageMapReadAccess,
        StorageMapWriteAccess,
        StoragePointerReadAccess,
        StoragePointerWriteAccess,
    };

    const TWO_POWER_128: felt252 = 340282366920938463463374607431768211456;
    const MASK_250: u256 = 1809251394333065553493296640760748560207343510400633813116524750123642650623;
    #[storage]
    struct Storage {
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
        deployed: Map<ContractAddress, bool>,
        debt: Map<ContractAddress, u256>,
    }

    #[event]
    #[derive(Drop, PartialEq, starknet::Event)]
    pub enum Event {
        ContractVersion: ContractVersion,
        AccountDeployed: AccountDeployed,
        KeyRotated: KeyRotated,
        DebtIncreased: DebtIncreased,
        DebtRepaid: DebtRepaid,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct ContractVersion {
        pub version: felt252,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct AccountDeployed {
        pub account: ContractAddress,
        pub session_pubkey: felt252,
        pub session_expiry: u64,
        pub proof_hash: felt252,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct KeyRotated {
        pub account: ContractAddress,
        pub session_pubkey: felt252,
        pub session_expiry: u64,
        pub proof_hash: felt252,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct DebtIncreased {
        pub account: ContractAddress,
        pub amount: u256,
        pub reason: felt252,
        pub new_total: u256,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct DebtRepaid {
        pub account: ContractAddress,
        pub payer: ContractAddress,
        pub amount: u256,
        pub new_total: u256,
    }

    #[constructor]
    fn constructor(
        ref self: ContractState,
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
    ) {
        require(
            enforce_expected_iss_index_mod_4 == 0 || enforce_expected_iss_index_mod_4 == 1,
            Error::InvalidPublicIssIndex,
        );
        require(expected_iss_index_mod_4.high == 0, Error::InvalidPublicIssIndex);
        require(expected_iss_index_mod_4.low < 4, Error::InvalidPublicIssIndex);

        self.verifier_address.write(verifier_address);
        self.noir_verifier_address.write(noir_verifier_address);
        self.udc_address.write(udc_address);
        self.account_class_hash.write(account_class_hash);
        self.fee_token_address.write(fee_token_address);
        self.expected_iss_b64_F.write(expected_iss_b64_F);
        self.expected_iss_index_mod_4.write(expected_iss_index_mod_4);
        self.enforce_expected_iss_index_mod_4.write(enforce_expected_iss_index_mod_4);
        self.expected_header_F.write(expected_header_F);
        self.expected_modulus_F.write(expected_modulus_F);
        self.expected_iss_b64_F_noir.write(expected_iss_b64_F_noir);
        self.expected_header_F_noir.write(expected_header_F_noir);
        self.expected_modulus_F_noir.write(expected_modulus_F_noir);
        self.expected_program_vkey.write(expected_program_vkey);
        self.sponsor_address.write(sponsor_address);
        self.deploy_cost.write(deploy_cost);
        self.login_cost.write(login_cost);
        self.expiry_cap.write(expiry_cap);
        self.version.write(version);
        self.emit(Event::ContractVersion(ContractVersion { version }));
    }

    #[abi(embed_v0)]
    impl SumoLoginImpl of ISumoLogin<ContractState> {
        fn deploy_account(
            ref self: ContractState,
            proof: Array<felt252>,
            proof_system: felt252,
            eph_public_key0: u256,
            eph_public_key1: u256,
            payload_address_seed: u256,
            max_epoch: u256,
            iss_b64_F: u256,
            iss_index_in_payload_mod_4: u256,
            header_F: u256,
            modulus_F: u256,
            session_pubkey: felt252,
            session_expiry: u64,
            address_seed: u256,
        ) -> ContractAddress {
            only_sponsor(@self);
            let payload = ProofPayload {
                eph_public_key0,
                eph_public_key1,
                address_seed: payload_address_seed,
                max_epoch,
                iss_b64_F,
                iss_index_in_payload_mod_4,
                header_F,
                modulus_F,
            };

            verify_and_validate(@self, proof_system, @payload, @proof);

            require(payload.address_seed == address_seed, Error::InvalidPublicAddressSeedArg);

            let derived_pubkey = derive_session_pubkey(@payload);
            let derived_expiry = derive_session_expiry(@payload);
            require(derived_pubkey == session_pubkey, Error::InvalidPublicSessionPubkey);
            require(derived_expiry == session_expiry, Error::InvalidPublicSessionExpiry);

            validate_expected_inputs(@self, proof_system, @payload);
            validate_expiry(@self, derived_expiry);

            let account_address = compute_account_address(@self, address_seed);

            let deployed = is_deployed(@self, account_address);
            if !deployed {
                deploy_via_udc(@self, address_seed);
                self.deployed.write(account_address, true);
                rotate_key(account_address, session_pubkey, session_expiry);
                increase_debt(ref self, account_address, self.deploy_cost.read(), 'deploy');
                let proof_hash = hash_proof(@proof);
                self.emit(Event::AccountDeployed(AccountDeployed {
                    account: account_address,
                    session_pubkey,
                    session_expiry,
                    proof_hash,
                }));
            } else {
                rotate_key(account_address, session_pubkey, session_expiry);
                increase_debt(ref self, account_address, self.login_cost.read(), 'login');
                let proof_hash = hash_proof(@proof);
                self.emit(Event::KeyRotated(KeyRotated {
                    account: account_address,
                    session_pubkey,
                    session_expiry,
                    proof_hash,
                }));
            }

            account_address
        }

        fn login_rotate_key(
            ref self: ContractState,
            proof: Array<felt252>,
            proof_system: felt252,
            eph_public_key0: u256,
            eph_public_key1: u256,
            address_seed: u256,
            max_epoch: u256,
            iss_b64_F: u256,
            iss_index_in_payload_mod_4: u256,
            header_F: u256,
            modulus_F: u256,
            account_address: ContractAddress,
            new_session_pubkey: felt252,
            new_session_expiry: u64,
        ) {
            only_sponsor(@self);
            let payload = ProofPayload {
                eph_public_key0,
                eph_public_key1,
                address_seed,
                max_epoch,
                iss_b64_F,
                iss_index_in_payload_mod_4,
                header_F,
                modulus_F,
            };

            verify_and_validate(@self, proof_system, @payload, @proof);

            let derived_pubkey = derive_session_pubkey(@payload);
            let derived_expiry = derive_session_expiry(@payload);
            require(derived_pubkey == new_session_pubkey, Error::InvalidPublicSessionPubkey);
            require(derived_expiry == new_session_expiry, Error::InvalidPublicSessionExpiry);

            validate_expected_inputs(@self, proof_system, @payload);
            validate_expiry(@self, derived_expiry);

            let expected = compute_account_address(@self, payload.address_seed);
            require(expected == account_address, Error::AccountAddressMismatch);

            rotate_key(account_address, new_session_pubkey, new_session_expiry);
            self.deployed.write(account_address, true);

            increase_debt(ref self, account_address, self.login_cost.read(), 'login');
            let proof_hash = hash_proof(@proof);
            self.emit(Event::KeyRotated(KeyRotated {
                account: account_address,
                session_pubkey: new_session_pubkey,
                session_expiry: new_session_expiry,
                proof_hash,
            }));
        }

        fn get_udc_address(self: @ContractState) -> ContractAddress {
            self.udc_address.read()
        }

        fn compute_address(self: @ContractState, address_seed: u256) -> ContractAddress {
            compute_account_address(self, address_seed)
        }

        fn get_expiry_cap(self: @ContractState) -> u64 {
            self.expiry_cap.read()
        }

        fn get_debt(self: @ContractState, account_address: ContractAddress) -> u256 {
            self.debt.read(account_address)
        }

        fn repay_on_behalf(
            ref self: ContractState,
            account_address: ContractAddress,
            amount: u256,
        ) {
            // Only the account itself can clear its debt entry. This prevents
            // arbitrary callers from reducing debt without an associated payment flow.
            require(get_caller_address() == account_address, Error::UnauthorizedCaller);
            require(amount != 0_u256, Error::InvalidDebtAmount);
            let current = self.debt.read(account_address);
            if current == 0_u256 {
                return;
            }
            let repay = if amount > current { current } else { amount };
            let new_total = current - repay;
            self.debt.write(account_address, new_total);
            self.emit(Event::DebtRepaid(DebtRepaid {
                account: account_address,
                payer: get_caller_address(),
                amount: repay,
                new_total,
            }));
        }
    }

    fn verify_and_validate(
        self: @ContractState,
        proof_system: felt252,
        payload: @ProofPayload,
        proof: @Array<felt252>,
    ) {
        let (verified_inputs, offset) = if proof_system == PROOF_SYSTEM_SP1 {
            let (verified, inputs) = verify_sp1(self, proof);
            require(verified, Error::InvalidProof);
            require(inputs.len() == SP1_PUBLIC_INPUTS_LEN, Error::InvalidPublicInputsLen);

            let vkey = *inputs.at(0);
            let expected_vkey = self.expected_program_vkey.read();
            if expected_vkey != 0_u256 {
                require(vkey == expected_vkey, Error::InvalidPublicVKey);
            }
            (inputs, 1_usize)
        } else if proof_system == PROOF_SYSTEM_NOIR {
            let inputs = verify_noir(self, proof);
            require(inputs.len() == NOIR_PUBLIC_INPUTS_LEN, Error::InvalidPublicInputsLen);
            (inputs, 0_usize)
        } else {
            require(false, Error::InvalidProofSystem);
            (array![].span(), 0_usize)
        };

        // Verify Public Values directly
        require(*verified_inputs.at(offset) == *payload.eph_public_key0, Error::InvalidPublicEphKey0);
        require(*verified_inputs.at(offset + 1_usize) == *payload.eph_public_key1, Error::InvalidPublicEphKey1);
        require(*verified_inputs.at(offset + 2_usize) == *payload.address_seed, Error::InvalidPublicAddressSeed);
        require(*verified_inputs.at(offset + 3_usize) == *payload.max_epoch, Error::InvalidPublicMaxEpoch);
        require(*verified_inputs.at(offset + 4_usize) == *payload.iss_b64_F, Error::InvalidPublicIssB64);
        require(*verified_inputs.at(offset + 5_usize) == *payload.iss_index_in_payload_mod_4, Error::InvalidPublicIssIndex);
        require(*verified_inputs.at(offset + 6_usize) == *payload.header_F, Error::InvalidPublicHeader);
        require(*verified_inputs.at(offset + 7_usize) == *payload.modulus_F, Error::InvalidPublicModulus);
    }

    fn verify_sp1(self: @ContractState, proof: @Array<felt252>) -> (bool, Span<u256>) {
        let mut verifier_calldata: Array<felt252> = ArrayTrait::new();
        verifier_calldata.append(proof.len().into());
        let proof_span: Span<felt252> = proof.span();
        let mut p_index = 0_u32;
        while p_index < proof_span.len() {
            verifier_calldata.append(*proof_span.at(p_index));
            p_index += 1;
        };

        let call_res = syscalls::call_contract_syscall(
            self.verifier_address.read(),
            selector!("verify_groth16_proof_bn254"),
            verifier_calldata.span(),
        );
        let raw = match call_res {
            Result::Ok(data) => data,
            Result::Err(_) => {
                require(false, Error::VerifierCallFailed);
                array![].span()
            }
        };
        let mut raw = raw;
        Serde::<(bool, Span<u256>)>::deserialize(ref raw).unwrap()
    }

    fn verify_noir(self: @ContractState, proof: @Array<felt252>) -> Span<u256> {
        let mut verifier_calldata: Array<felt252> = ArrayTrait::new();
        verifier_calldata.append(proof.len().into());
        let proof_span: Span<felt252> = proof.span();
        let mut p_index = 0_u32;
        while p_index < proof_span.len() {
            verifier_calldata.append(*proof_span.at(p_index));
            p_index += 1;
        };

        let call_res = syscalls::call_contract_syscall(
            self.noir_verifier_address.read(),
            selector!("verify_ultra_keccak_zk_honk_proof"),
            verifier_calldata.span(),
        );
        let raw = match call_res {
            Result::Ok(data) => data,
            Result::Err(_) => {
                require(false, Error::VerifierCallFailed);
                array![].span()
            }
        };

        let mut raw = raw;
        let variant = raw.pop_front();
        if variant.is_some() && *variant.unwrap() == 0 {
            let inputs = Serde::<Span<u256>>::deserialize(ref raw);
            match inputs {
                Option::Some(val) => val,
                Option::None => {
                    require(false, Error::VerifierCallFailed);
                    array![].span()
                }
            }
        } else {
            require(false, Error::InvalidProof);
            array![].span()
        }
    }

    fn validate_expected_inputs(self: @ContractState, proof_system: felt252, payload: @ProofPayload) {
        let expected_iss: u256 = if proof_system == PROOF_SYSTEM_NOIR {
            self.expected_iss_b64_F_noir.read()
        } else {
            self.expected_iss_b64_F.read()
        };
        if expected_iss != 0_u256 {
            require(*payload.iss_b64_F == expected_iss, Error::InvalidPublicIssB64);
        }
        let expected_index: u256 = self.expected_iss_index_mod_4.read();
        let enforce_index = self.enforce_expected_iss_index_mod_4.read() != 0;
        // Keep backward compatibility (non-zero expected value implies check),
        // and allow explicitly enforcing the value 0 for production pinning.
        if enforce_index || expected_index != 0_u256 {
            require(*payload.iss_index_in_payload_mod_4 == expected_index, Error::InvalidPublicIssIndex);
        }
        let expected_header: u256 = if proof_system == PROOF_SYSTEM_NOIR {
            self.expected_header_F_noir.read()
        } else {
            self.expected_header_F.read()
        };
        if expected_header != 0_u256 {
            require(*payload.header_F == expected_header, Error::InvalidPublicHeader);
        }
        let expected_modulus: u256 = if proof_system == PROOF_SYSTEM_NOIR {
            self.expected_modulus_F_noir.read()
        } else {
            self.expected_modulus_F.read()
        };
        if expected_modulus != 0_u256 {
            require(*payload.modulus_F == expected_modulus, Error::InvalidPublicModulus);
        }
    }

    fn derive_session_pubkey(payload: @ProofPayload) -> felt252 {
        let key0: felt252 = (*payload.eph_public_key0).try_into().unwrap();
        let key1: felt252 = (*payload.eph_public_key1).try_into().unwrap();
        key0 * TWO_POWER_128 + key1
    }

    fn derive_session_expiry(payload: @ProofPayload) -> u64 {
        let max_epoch = *payload.max_epoch;
        // Ensure the value fits in u64 (top 192 bits must be zero).
        require(max_epoch.high == 0, Error::InvalidPublicMaxEpoch);
        let upper = max_epoch.low / 0x10000000000000000;
        require(upper == 0, Error::InvalidPublicMaxEpoch);
        let masked = max_epoch.low % 0x10000000000000000;
        masked.try_into().unwrap()
    }

    fn validate_expiry(self: @ContractState, session_expiry: u64) {
        let current = get_block_number();
        require(session_expiry > current, Error::SessionKeyExpired);
        require(session_expiry <= current + self.expiry_cap.read(), Error::SessionKeyExpired);
    }

    fn only_sponsor(self: @ContractState) {
        let caller = get_caller_address();
        require(caller == self.sponsor_address.read(), Error::UnauthorizedSponsor);
    }

    fn increase_debt(
        ref self: ContractState,
        account_address: ContractAddress,
        amount: u256,
        reason: felt252,
    ) {
        if amount == 0_u256 {
            return;
        }
        let current = self.debt.read(account_address);
        let new_total = current + amount;
        self.debt.write(account_address, new_total);
        self.emit(Event::DebtIncreased(DebtIncreased {
            account: account_address,
            amount,
            reason,
            new_total,
        }));
    }

    fn compute_account_address(self: @ContractState, address_seed: u256) -> ContractAddress {
        let salt = compute_udc_salt(address_seed);
        let constructor_calldata = account_constructor_calldata(self, 0, 0);
        compute_contract_address(self.udc_address.read(), self.account_class_hash.read(), constructor_calldata.span(), salt)
    }

    fn compute_salt(address_seed: u256) -> felt252 {
        let masked: u256 = address_seed & MASK_250;
        masked.try_into().unwrap()
    }

    fn compute_udc_salt(address_seed: u256) -> felt252 {
        // OZ UDC (origin-dependent) uses Poseidon(caller, salt) when from_zero = false.
        let base = compute_salt(address_seed);
        let origin: felt252 = get_contract_address().into();
        PoseidonTrait::new().update_with(origin).update_with(base).finalize()
    }

    fn account_constructor_calldata(
        self: @ContractState,
        session_pubkey: felt252,
        session_expiry: u64,
    ) -> Array<felt252> {
        array![
            get_contract_address().into(),
            session_pubkey,
            session_expiry.into(),
            self.fee_token_address.read().into(),
            self.version.read(),
        ]
    }

    fn deploy_via_udc(self: @ContractState, address_seed: u256) {
        let udc = IUdcDispatcher { contract_address: self.udc_address.read() };
        let salt = compute_salt(address_seed);
        let constructor_calldata = account_constructor_calldata(self, 0, 0);
        let _ = udc.deploy_contract(
            self.account_class_hash.read(),
            salt,
            false,
            constructor_calldata.span(),
        );
    }

    fn rotate_key(account_address: ContractAddress, new_session_pubkey: felt252, new_session_expiry: u64) {
        let account = ISumoAccountDispatcher { contract_address: account_address };
        account.rotate_key(new_session_pubkey, new_session_expiry);
    }

    fn is_deployed(self: @ContractState, account_address: ContractAddress) -> bool {
        self.deployed.read(account_address)
    }

    fn hash_proof(proof: @Array<felt252>) -> felt252 {
        hash_on_elements(proof.span())
    }
}
