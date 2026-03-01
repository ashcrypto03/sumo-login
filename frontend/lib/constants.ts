export const STARKNET_NETWORK = process.env.NEXT_PUBLIC_STARKNET_NETWORK || 'sepolia';
export const NETWORK_LABEL = process.env.NEXT_PUBLIC_NETWORK_LABEL || STARKNET_NETWORK.toUpperCase();

export const CONTRACT_ADDRESSES = {
  verifier: process.env.NEXT_PUBLIC_VERIFIER_CONTRACT_ADDRESS || '',
  login: process.env.NEXT_PUBLIC_LOGIN_CONTRACT_ADDRESS || '',
  tapper: process.env.NEXT_PUBLIC_TAPPER_CONTRACT_ADDRESS || '',
};

export const CLASS_HASHES = {
  account: process.env.NEXT_PUBLIC_ACCOUNT_DECLARE_HASH || '',
};

export const UDC_ADDRESS =
  process.env.NEXT_PUBLIC_UDC_ADDRESS ||
  '0x04a64cd09a853868621d94cae9952b106f2c36a3f81260f85de6696c6b050221';

export const GAS_TOKEN_ADDRESS =
  process.env.NEXT_PUBLIC_GAS_TOKEN_ADDRESS ||
  '0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';

const sessionTtlEnv = Number(process.env.NEXT_PUBLIC_SESSION_TTL_BLOCKS);
export const SESSION_TTL_BLOCKS = Number.isFinite(sessionTtlEnv) && sessionTtlEnv > 0 ? sessionTtlEnv : 3600;
