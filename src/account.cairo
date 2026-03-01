use core::ecdsa::check_ecdsa_signature;
use core::integer::u256;
use starknet::{
    ContractAddress,
    account::Call,
    get_block_number,
    get_caller_address,
    get_contract_address,
    get_tx_info,
    VALIDATED,
    storage::{StoragePointerReadAccess, StoragePointerWriteAccess},
};

use crate::interfaces::account::ISumoAccount;
use crate::login::{ISumoLoginDispatcher, ISumoLoginDispatcherTrait};
use crate::utils::errors::{Error, require};
use crate::utils::execute::execute_calls;

// #[feature("deprecated-starknet-consts")]

#[starknet::contract(account)]
pub mod SumoAccount {
    use super::{Call, ContractAddress, Error, ISumoAccount, ISumoLoginDispatcher, u256};
    use super::{ISumoLoginDispatcherTrait};
    use crate::interfaces::erc20::{IERC20Dispatcher, IERC20DispatcherTrait};
    use super::{StoragePointerReadAccess, StoragePointerWriteAccess};
    use super::{VALIDATED, check_ecdsa_signature, execute_calls};
    use super::{get_block_number, get_caller_address, get_contract_address, get_tx_info, require};
    use core::array::SpanTrait;
    use core::traits::TryInto;

    #[storage]
    struct Storage {
        login_contract_address: ContractAddress,
        session_pubkey: felt252,
        session_expiry: u64,
        fee_token_address: ContractAddress,
        version: felt252,
        nonce: felt252,
    }

    #[event]
    #[derive(Drop, PartialEq, starknet::Event)]
    pub enum Event {
        KeyRotated: KeyRotated,
        DebtRepaid: DebtRepaid,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct KeyRotated {
        pub account: ContractAddress,
        pub session_pubkey: felt252,
        pub session_expiry: u64,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct DebtRepaid {
        pub account: ContractAddress,
        pub amount: u256,
    }

    #[constructor]
    fn constructor(
        ref self: ContractState,
        login_contract_address: ContractAddress,
        session_pubkey: felt252,
        session_expiry: u64,
        fee_token_address: ContractAddress,
        version: felt252,
    ) {
        self.login_contract_address.write(login_contract_address);
        self.session_pubkey.write(session_pubkey);
        self.session_expiry.write(session_expiry);
        self.fee_token_address.write(fee_token_address);
        self.version.write(version);
        self.nonce.write(0);
    }

    #[abi(embed_v0)]
    impl SumoAccountImpl of ISumoAccount<ContractState> {
        fn __validate__(self: @ContractState, calls: Span<Call>) -> felt252 {
            only_protocol();

            let tx = get_tx_info().unbox();
            let tx_hash = tx.transaction_hash;
            let signature = tx.signature;
            require(signature.len() >= 2, Error::InvalidSignature);
            let r = *signature.at(0);
            let s = *signature.at(1);

            let pubkey = self.session_pubkey.read();
            require(pubkey != 0, Error::InvalidSignature);
            let expiry = self.session_expiry.read();
            require(get_block_number() <= expiry, Error::SessionKeyExpired);

            let is_valid = check_ecdsa_signature(tx_hash, pubkey, r, s);
            require(is_valid, Error::InvalidSignature);

            require(tx.nonce == self.nonce.read(), Error::InvalidNonce);

            VALIDATED
        }

        fn __execute__(ref self: ContractState, calls: Span<Call>) -> Array<Span<felt252>> {
            only_protocol();

            require_debt_repayment(@self, calls);

            let current = self.nonce.read();
            self.nonce.write(current + 1);

            execute_calls(calls)
        }

        fn __validate_deploy__(
            self: @ContractState,
            login_contract_address: ContractAddress,
            session_pubkey: felt252,
            session_expiry: u64,
            fee_token_address: ContractAddress,
            version: felt252,
        ) -> felt252 {
            require(false, Error::DeployAccountNotSupported);
            VALIDATED
        }

        fn is_valid_signature(
            self: @ContractState, msg_hash: felt252, signature: Array<felt252>
        ) -> felt252 {
            if signature.len() < 2 {
                return 0;
            }
            let r = *signature.at(0);
            let s = *signature.at(1);
            let pubkey = self.session_pubkey.read();
            if pubkey == 0 {
                return 0;
            }
            if get_block_number() > self.session_expiry.read() {
                return 0;
            }
            if check_ecdsa_signature(msg_hash, pubkey, r, s) { VALIDATED } else { 0 }
        }

        fn rotate_key(ref self: ContractState, new_session_pubkey: felt252, new_session_expiry: u64) {
            let caller = get_caller_address();
            require(caller == self.login_contract_address.read(), Error::UnauthorizedCaller);

            let current_block = get_block_number();
            require(new_session_expiry > current_block, Error::SessionKeyExpired);

            let login = ISumoLoginDispatcher { contract_address: self.login_contract_address.read() };
            let expiry_cap = login.get_expiry_cap();
            require(new_session_expiry <= current_block + expiry_cap, Error::SessionKeyExpired);

            self.session_pubkey.write(new_session_pubkey);
            self.session_expiry.write(new_session_expiry);

            self.emit(Event::KeyRotated(KeyRotated {
                account: get_contract_address(),
                session_pubkey: new_session_pubkey,
                session_expiry: new_session_expiry,
            }));
        }

        fn repay_debt(ref self: ContractState, amount: u256) {
            require(amount != 0_u256, Error::InvalidDebtAmount);
            let login_address = self.login_contract_address.read();
            let login = ISumoLoginDispatcher { contract_address: login_address };
            let account_address = get_contract_address();
            let debt = login.get_debt(account_address);
            if debt == 0_u256 {
                return;
            }
            require(amount >= debt, Error::InsufficientDebtRepayment);

            let token = IERC20Dispatcher { contract_address: self.fee_token_address.read() };
            token.transfer(login_address, debt);
            login.repay_on_behalf(account_address, debt);

            self.emit(Event::DebtRepaid(DebtRepaid {
                account: account_address,
                amount: debt,
            }));
        }

        fn get_active_key(self: @ContractState) -> felt252 {
            self.session_pubkey.read()
        }

        fn get_key_expiry(self: @ContractState) -> u64 {
            self.session_expiry.read()
        }

        fn get_login_contract(self: @ContractState) -> ContractAddress {
            self.login_contract_address.read()
        }
    }

    fn only_protocol() {
        let caller = get_caller_address();
        require(caller == 0.try_into().unwrap(), Error::UnauthorizedCaller);
    }

    fn require_debt_repayment(self: @ContractState, calls: Span<Call>) {
        let login = ISumoLoginDispatcher { contract_address: self.login_contract_address.read() };
        let debt = login.get_debt(get_contract_address());
        if debt == 0_u256 {
            return;
        }
        require(calls.len() > 0, Error::InsufficientDebtRepayment);
        let first = *calls.at(0);
        require(first.to == get_contract_address(), Error::InsufficientDebtRepayment);
        require(first.selector == selector!("repay_debt"), Error::InsufficientDebtRepayment);
        require(first.calldata.len() == 2, Error::InvalidDebtAmount);
        let low: u128 = (*first.calldata.at(0)).try_into().unwrap();
        let high: u128 = (*first.calldata.at(1)).try_into().unwrap();
        let amount = u256 { low, high };
        require(amount >= debt, Error::InsufficientDebtRepayment);
    }
}
