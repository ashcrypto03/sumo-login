import { hash } from 'starknet';
import { splitSessionPubkey, toDecimalString } from '@/lib/identity';

export type ProofMode = 'remote' | 'mock' | 'disabled';
export type ProofSystem = 'sp1' | 'noir';

export type ProofBundle = {
  proof: string[];
  publicInputs: string[];
  payload: {
    ephPublicKey0: string;
    ephPublicKey1: string;
    addressSeed: string;
    maxEpoch: string;
    issB64F: string;
    issIndexMod4: string;
    headerF: string;
    modulusF: string;
  };
  proofSystem?: ProofSystem;
  source: 'remote' | 'mock';
};

export type ProofRequest = {
  sessionPubkey: string;
  sessionExpiry: number;
  addressSeed: string;
  jwt: string;
  proofSystem?: ProofSystem;
};

const PROVER_URL = process.env.NEXT_PUBLIC_PROVER_URL;
const ALLOW_MOCK = process.env.NEXT_PUBLIC_ALLOW_MOCK_PROOF === 'true';
const DEFAULT_PROOF_SYSTEM =
  (process.env.NEXT_PUBLIC_PROOF_SYSTEM as ProofSystem | undefined) || 'sp1';
const PROOF_SYSTEM_STORAGE_KEY = 'sumo:proof-system';

const trimStarknetLengthPrefix = (proof: string[]): string[] => {
  if (proof.length < 2) return proof;
  try {
    const first = BigInt(proof[0]);
    if (first + 1n === BigInt(proof.length)) {
      return proof.slice(1);
    }
  } catch {
    return proof;
  }
  return proof;
};

export function getProofSystem(): ProofSystem {
  if (typeof window === 'undefined') return DEFAULT_PROOF_SYSTEM;
  const stored = window.localStorage.getItem(PROOF_SYSTEM_STORAGE_KEY);
  if (stored === 'sp1' || stored === 'noir') return stored;
  return DEFAULT_PROOF_SYSTEM;
}

export function setProofSystem(system: ProofSystem) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PROOF_SYSTEM_STORAGE_KEY, system);
}

export function getProofMode(): ProofMode {
  if (PROVER_URL && PROVER_URL.length > 0) return 'remote';
  if (ALLOW_MOCK) return 'mock';
  return 'disabled';
}

function buildMockProof(params: ProofRequest): ProofBundle {
  const { high, low } = splitSessionPubkey(params.sessionPubkey);
  const addressSeed = BigInt(params.addressSeed);
  const maxEpoch = BigInt(params.sessionExpiry);
  const issB64F = 0n;
  const issIndexMod4 = 0n;
  const headerF = 0n;
  const modulusF = 0n;

  const base = BigInt(hash.starknetKeccak(`${params.addressSeed}:${params.sessionPubkey}:${params.sessionExpiry}`));
  const proof = [base, base ^ 0x1234n, base ^ 0x9abcn].map(
    (value) => `0x${value.toString(16)}`
  );

  const publicInputs = [
    high,
    low,
    addressSeed,
    maxEpoch,
    issB64F,
    issIndexMod4,
    headerF,
    modulusF,
  ].map(toDecimalString);

  const selectedSystem = params.proofSystem ?? getProofSystem();

  return {
    proof,
    publicInputs,
    payload: {
      ephPublicKey0: toDecimalString(high),
      ephPublicKey1: toDecimalString(low),
      addressSeed: toDecimalString(addressSeed),
      maxEpoch: toDecimalString(maxEpoch),
      issB64F: toDecimalString(issB64F),
      issIndexMod4: toDecimalString(issIndexMod4),
      headerF: toDecimalString(headerF),
      modulusF: toDecimalString(modulusF),
    },
    proofSystem: selectedSystem,
    source: 'mock',
  };
}

async function fetchRemoteProof(params: ProofRequest): Promise<ProofBundle> {
  if (!PROVER_URL) {
    throw new Error('Prover URL not configured');
  }

  const proofSystem = params.proofSystem ?? getProofSystem();
  const response = await fetch(PROVER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jwt: params.jwt,
      session_pubkey: params.sessionPubkey,
      session_expiry: params.sessionExpiry,
      address_seed: params.addressSeed,
      proof_system: proofSystem,
    }),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Proof generation failed');
  }

  const data = await response.json();

  const publicInputs = data.public_inputs ?? data.publicInputs;
  if (!data?.proof || !publicInputs) {
    throw new Error('Invalid prover response');
  }

  const normalizedProof = Array.isArray(data.proof) ? data.proof : [];
  if (normalizedProof.length === 0) {
    throw new Error('Invalid prover response: empty proof');
  }
  const resolvedProofSystem = data.proof_system ?? data.proofSystem ?? proofSystem;
  const proofForCall =
    resolvedProofSystem === 'noir'
      ? trimStarknetLengthPrefix(normalizedProof)
      : normalizedProof;

  return {
    proof: proofForCall,
    publicInputs,
    payload: data.payload ?? {
      ephPublicKey0: publicInputs[0],
      ephPublicKey1: publicInputs[1],
      addressSeed: publicInputs[2],
      maxEpoch: publicInputs[3],
      issB64F: publicInputs[4],
      issIndexMod4: publicInputs[5],
      headerF: publicInputs[6],
      modulusF: publicInputs[7],
    },
    proofSystem: resolvedProofSystem,
    source: 'remote',
  };
}

export async function generateProof(params: ProofRequest): Promise<ProofBundle> {
  const mode = getProofMode();
  if (mode === 'remote') {
    return fetchRemoteProof(params);
  }
  if (mode === 'mock') {
    return buildMockProof(params);
  }
  throw new Error('Proof generation is not configured');
}
