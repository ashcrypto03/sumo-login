use core::hash::{HashStateExTrait, HashStateTrait};
use core::pedersen::PedersenTrait;

pub fn hash_on_elements(data: Span<felt252>) -> felt252 {
    let mut state = PedersenTrait::new(0);
    let mut index = 0_u32;
    while index < data.len() {
        state = state.update_with(*data.at(index));
        index += 1;
    };
    state.update_with(data.len()).finalize()
}
