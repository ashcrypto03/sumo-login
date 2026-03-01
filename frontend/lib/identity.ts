import { hash } from 'starknet';

const U128_MASK = (1n << 128n) - 1n;

export function deriveAddressSeed(provider: string, subject: string): bigint {
  const source = `${provider}:${subject}`;
  return BigInt(hash.starknetKeccak(source));
}

export function splitSessionPubkey(pubkey: string) {
  const value = BigInt(pubkey);
  const high = value >> 128n;
  const low = value & U128_MASK;
  return { high, low };
}

export function toDecimalString(value: bigint | number | string) {
  return typeof value === 'string' ? value : value.toString();
}
