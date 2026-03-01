use core::array::ArrayTrait;

pub fn proof() -> Array<felt252> {
    // Dummy proof for testing with MockVerifier
    let mut data = ArrayTrait::new();
    data.append(1);
    data.append(2);
    data.append(3);
    data.append(4);
    data
}