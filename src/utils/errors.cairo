use core::panic_with_felt252;

#[derive(Copy, Drop, PartialEq)]
pub enum Error {
    InvalidProof,
    NullifierAlreadyUsed,
    UnauthorizedCaller,
    UnauthorizedSponsor,
    AccountAddressMismatch,
    SessionKeyExpired,
    InvalidSignature,
    InvalidNonce,
    DeployAccountNotSupported,
    InsufficientDebtRepayment,
    InvalidDebtAmount,
    VerifierCallFailed,
    // Specific Public Input Errors
    InvalidPublicInputsLen,
    InvalidPublicVKey,
    InvalidPublicEphKey0,
    InvalidPublicEphKey1,
    InvalidPublicAddressSeed,
    InvalidPublicMaxEpoch,
    InvalidPublicIssB64,
    InvalidPublicIssIndex,
    InvalidPublicHeader,
    InvalidPublicModulus,
    InvalidPublicSessionPubkey,
    InvalidPublicSessionExpiry,
    InvalidPublicAddressSeedArg,
    InvalidProofSystem,
}

pub fn error_as_felt(error: Error) -> felt252 {
    match error {
        Error::InvalidProof => 'InvalidProof',
        Error::NullifierAlreadyUsed => 'NullifierAlreadyUsed',
        Error::UnauthorizedCaller => 'UnauthorizedCaller',
        Error::UnauthorizedSponsor => 'UnauthorizedSponsor',
        Error::AccountAddressMismatch => 'AccountAddressMismatch',
        Error::SessionKeyExpired => 'SessionKeyExpired',
        Error::InvalidSignature => 'InvalidSignature',
        Error::InvalidNonce => 'InvalidNonce',
        Error::DeployAccountNotSupported => 'DeployAccountNotSupported',
        Error::InsufficientDebtRepayment => 'InsufficientDebtRepayment',
        Error::InvalidDebtAmount => 'InvalidDebtAmount',
        Error::VerifierCallFailed => 'VerifierCallFailed',
        Error::InvalidPublicInputsLen => 'InvalidPublicInputsLen',
        Error::InvalidPublicVKey => 'InvalidPublicVKey',
        Error::InvalidPublicEphKey0 => 'InvalidPublicEphKey0',
        Error::InvalidPublicEphKey1 => 'InvalidPublicEphKey1',
        Error::InvalidPublicAddressSeed => 'InvalidPublicAddressSeed',
        Error::InvalidPublicMaxEpoch => 'InvalidPublicMaxEpoch',
        Error::InvalidPublicIssB64 => 'InvalidPublicIssB64',
        Error::InvalidPublicIssIndex => 'InvalidPublicIssIndex',
        Error::InvalidPublicHeader => 'InvalidPublicHeader',
        Error::InvalidPublicModulus => 'InvalidPublicModulus',
        Error::InvalidPublicSessionPubkey => 'InvalidPublicSessionPubkey',
        Error::InvalidPublicSessionExpiry => 'InvalidPublicSessionExpiry',
        Error::InvalidPublicAddressSeedArg => 'InvalidPublicAddressSeedArg',
        Error::InvalidProofSystem => 'InvalidProofSystem',
    }
}

pub fn require(condition: bool, error: Error) {
    if !condition {
        panic_with_felt252(error_as_felt(error));
    }
}
