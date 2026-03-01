#!/usr/bin/env python3
import argparse
import json
import os
import subprocess
import tempfile
import sys

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vk-json", required=True)
    parser.add_argument("--vkey", required=True)
    parser.add_argument("--public-values", required=True)
    parser.add_argument("--proof", required=True)
    args = parser.parse_args()

    # Create a temporary JSON file that matches the structure expected by Garaga's
    # Groth16Proof.from_dict for SP1 proofs.
    # It looks for keys: "proof", "publicValues", "vkey".
    
    proof_data = {
        "proof": args.proof,
        "publicValues": args.public_values,
        "vkey": args.vkey
    }

    with tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False) as f:
        json.dump(proof_data, f)
        proof_path = f.name

    try:
        # Garaga CLI command to generate calldata.
        # We use --system groth16. Garaga will detect it's an SP1 proof because of the JSON structure.
        
        cmd = [
            "garaga", "calldata",
            "--system", "groth16",
            "--vk", args.vk_json,
            "--proof", proof_path,
            "--format", "array"
        ]

        # Run the command and capture output
        result = subprocess.run(cmd, capture_output=True, text=True)
        
        if result.returncode != 0:
            print(f"Garaga CLI error: {result.stderr}", file=sys.stderr)
            return 1

        # The output from 'format=array' is a string representation of the array (e.g. "['0x...', ...]")
        # or it might be printed directly as lines.
        # Let's inspect the output.
        output = result.stdout.strip()
        
        # Typer's print(calldata[1:]) usually prints the python list string representation.
        # e.g. [1, 2, 3] or ['0x1', '0x2']
        
        try:
            # It might use single quotes which is not valid JSON.
            # We'll rely on python evaluation if it looks like a list, or basic parsing.
            if output.startswith('[') and output.endswith(']'):
                # Replace single quotes with double quotes for JSON parsing if necessary,
                # but safer to use ast.literal_eval
                import ast
                calldata_list = ast.literal_eval(output)
                # Ensure they are hex strings
                calldata_hex = [hex(x) if isinstance(x, int) else str(x) for x in calldata_list]
                
                # The 'calldata' command in verify.py prints calldata[1:] (skipping length).
                # So we don't need to skip again.
                print(json.dumps(calldata_hex))
                return 0
            else:
                print(f"Unexpected output format from Garaga CLI: {output}", file=sys.stderr)
                return 1
        except Exception as e:
            print(f"Failed to parse Garaga CLI output: {e}\nOutput: {output}", file=sys.stderr)
            return 1

    finally:
        if os.path.exists(proof_path):
            os.remove(proof_path)

if __name__ == "__main__":
    sys.exit(main())
