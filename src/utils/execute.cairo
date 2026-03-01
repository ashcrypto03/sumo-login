use core::array::ArrayTrait;
use starknet::{SyscallResultTrait, account::Call, syscalls};

pub fn execute_calls(calls: Span<Call>) -> Array<Span<felt252>> {
    let mut results: Array<Span<felt252>> = ArrayTrait::new();
    let mut index = 0_u32;
    while index < calls.len() {
        let call = *calls.at(index);
        let res = syscalls::call_contract_syscall(call.to, call.selector, call.calldata)
            .unwrap_syscall();
        results.append(res);
        index += 1;
    };
    results
}
