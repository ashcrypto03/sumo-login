use sumo_script::program_vkey;

fn main() {
    let vkey = program_vkey().expect("failed to compute program vkey");
    println!("{vkey}");
}
