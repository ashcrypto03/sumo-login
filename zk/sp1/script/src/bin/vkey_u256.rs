use num_bigint::BigUint;
use sumo_script::program_vkey;

fn main() {
    let vkey = program_vkey().expect("failed to compute program vkey");
    let hex_str = vkey.trim_start_matches("0x");
    let bytes = hex::decode(hex_str).expect("invalid vkey hex");
    let value = BigUint::from_bytes_be(&bytes);
    let mask = (BigUint::from(1u128) << 128) - BigUint::from(1u8);
    let low = &value & &mask;
    let high: BigUint = &value >> 128;

    println!("SP1 Program Verification Key (Guest ELF Hash):");
    println!("Full Hex: {}", vkey);
    println!("");
    println!("Constructor Arguments (u256):");
    println!("low  (felt252): {}", low.to_str_radix(10));
    println!("high (felt252): {}", high.to_str_radix(10));
    println!("");
    println!("Hex format:");
    println!("low:  0x{:x}", low);
    println!("high: 0x{:x}", high);
}