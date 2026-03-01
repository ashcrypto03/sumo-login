/* eslint-disable @typescript-eslint/no-explicit-any */
import { Account, CallData, Contract, PaymasterRpc, RpcProvider, cairo, ec, Call, InvokeFunctionResponse, PaymasterDetails, num } from 'starknet';
import { CONTRACT_ADDRESSES, GAS_TOKEN_ADDRESS } from '@/lib/constants';
import { ERC20_ABI, SUMO_ACCOUNT_ABI, SUMO_LOGIN_ABI, TAPPER_GAME_ABI } from '@/lib/abis';
import type { ProofBundle, ProofSystem } from '@/lib/proof';
import type { SessionKey } from '@/store/session';

const DEFAULT_RPC_URL = 'https://starknet-sepolia.public.blastapi.io/rpc/v0_7';

const PAYMASTER_URL = process.env.NEXT_PUBLIC_PAYMASTER_URL || 'https://sepolia.paymaster.avnu.fi';
// const PAYMASTER_API_KEY = process.env.NEXT_PUBLIC_PAYMASTER_API_KEY || '';
const RELAYER_PRIVATE_KEY = process.env.NEXT_PUBLIC_RELAYER_PRIVATE_KEY || '';
const RELAYER_ADDRESS = process.env.NEXT_PUBLIC_RELAYER_ADDRESS || '';

let provider: RpcProvider | null = null;
let rpcBackoffUntil = 0;
const RPC_BACKOFF_MS = 15_000;

export class RpcRateLimitError extends Error {
  constructor(message = 'RPC rate limited') {
    super(message);
    this.name = 'RpcRateLimitError';
  }
}

const getRpcBackoffRemainingMs = () => Math.max(0, rpcBackoffUntil - Date.now());
export const isRpcBackoffActive = () => getRpcBackoffRemainingMs() > 0;

const isRateLimitError = (err: unknown) => {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    response?: { status?: number };
    cause?: { status?: number };
    message?: string;
  };
  const status =
    anyErr?.status ??
    anyErr?.statusCode ??
    anyErr?.response?.status ??
    anyErr?.cause?.status;
  if (status === 429) return true;
  const message = `${anyErr?.message ?? ''}`.toLowerCase();
  return message.includes('429') || message.includes('too many requests');
};

const isLikelyRpcParseError = (err: unknown) => {
  const message = `${(err as { message?: string })?.message ?? ''}`.toLowerCase();
  return message.includes('calldata.parse') || message.includes("reading 'flat'");
};

const withRpcGuard = async <T>(fn: () => Promise<T>): Promise<T> => {
  if (isRpcBackoffActive()) {
    throw new RpcRateLimitError(
      `RPC rate limited. Retry in ${Math.ceil(getRpcBackoffRemainingMs() / 1000)}s`
    );
  }
  try {
    return await fn();
  } catch (err) {
    if (isRateLimitError(err) || isLikelyRpcParseError(err)) {
      rpcBackoffUntil = Date.now() + RPC_BACKOFF_MS;
      throw new RpcRateLimitError(
        `RPC rate limited. Retry in ${Math.ceil(getRpcBackoffRemainingMs() / 1000)}s`
      );
    }
    throw err;
  }
};

export const feesDetails: PaymasterDetails = {
  // feeMode: { mode: 'sponsored' },
  feeMode: { mode: "default", gasToken: "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d" }
};
const MAX_L2_GAS_AMOUNT = 1_200_000_000n;

const ACCOUNT_ADDRESS_CACHE_PREFIX = 'sumo:account-address:';
const accountAddressCache = new Map<string, string>();
const accountAddressInflight = new Map<string, Promise<string>>();
const BLOCK_CACHE_MS = 10_000;
let latestBlockCache: {
  value: number | null;
  fetchedAt: number;
  inFlight: Promise<number | null> | null;
} = { value: null, fetchedAt: 0, inFlight: null };

const getAccountCacheKey = (addressSeed: string) =>
  `${ACCOUNT_ADDRESS_CACHE_PREFIX}${CONTRACT_ADDRESSES.login || 'unknown'}:${addressSeed}`;

const normalizeHexAddress = (value: string | number | bigint) => {
  try {
    return num.toHex(value);
  } catch {
    return typeof value === 'string' ? value : value.toString();
  }
};

type U256Like = { low: string | number | bigint; high: string | number | bigint } | string | number | bigint;

const u256ToBigInt = (value: U256Like): bigint => {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(value);
  if (typeof value === 'string') return BigInt(value);
  if (value && typeof value === 'object' && 'low' in value && 'high' in value) {
    return BigInt(value.low) + (BigInt(value.high) << 128n);
  }
  return BigInt(0);
};

const u64ToNumber = (value: unknown): number => {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') return Number(value);
  if (value && typeof value === 'object' && 'toString' in value) {
    try {
      return Number((value as { toString: () => string }).toString());
    } catch {
      return 0;
    }
  }
  return 0;
};

const readCachedAccountAddress = (cacheKey: string): string | null => {
  const cached = accountAddressCache.get(cacheKey);
  if (cached) return normalizeHexAddress(cached);
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(cacheKey);
    if (stored) {
      const normalized = normalizeHexAddress(stored);
      accountAddressCache.set(cacheKey, normalized);
      if (normalized !== stored) {
        window.localStorage.setItem(cacheKey, normalized);
      }
      return normalized;
    }
  } catch {
    return null;
  }
  return null;
};

const writeCachedAccountAddress = (cacheKey: string, address: string) => {
  accountAddressCache.set(cacheKey, address);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(cacheKey, address);
  } catch {
    return;
  }
};

export const getProvider = () => {
  if (!provider) {
    provider = new RpcProvider({
      nodeUrl: process.env.NEXT_PUBLIC_STARKNET_RPC_URL || DEFAULT_RPC_URL,
    });
  }
  return provider;
};

export const getPaymasterRpc = () => {
  if (!PAYMASTER_URL) return null;
  return new PaymasterRpc({
    nodeUrl: PAYMASTER_URL,
    // headers: PAYMASTER_API_KEY ? { 'x-paymaster-api-key': PAYMASTER_API_KEY } : {},
  });
};

export const isPaymasterEnabled = () => Boolean(PAYMASTER_URL);

export const getRelayerConfig = () => ({
  address: RELAYER_ADDRESS,
  privateKey: RELAYER_PRIVATE_KEY,
});

export const getSessionAccount = (accountAddress: string, sessionPrivateKey: string, usePaymaster = true) => {
  const normalized = normalizeHexAddress(accountAddress);
  return new Account({
    provider: getProvider(),
    address: normalized,
    signer: sessionPrivateKey,
    paymaster: usePaymaster ? getPaymasterRpc() || undefined : undefined,
  });
};

export const getLatestBlockNumber = async (): Promise<number | null> => {
  const now = Date.now();
  if (latestBlockCache.value !== null && now - latestBlockCache.fetchedAt < BLOCK_CACHE_MS) {
    return latestBlockCache.value;
  }
  if (latestBlockCache.inFlight) {
    return latestBlockCache.inFlight;
  }

  const request = withRpcGuard(async () => {
    const block = await getProvider().getBlock('latest');
    return block?.block_number ?? null;
  });
  latestBlockCache.inFlight = request;

  try {
    const value = await request;
    latestBlockCache = {
      value,
      fetchedAt: Date.now(),
      inFlight: null,
    };
    return value;
  } finally {
    latestBlockCache.inFlight = null;
  }
};

export const getClassHashAtSafe = async (address: string) => {
  const normalized = normalizeHexAddress(address);
  return withRpcGuard(() => getProvider().getClassHashAt(normalized));
};

export const getRelayerAccount = (paymaster: boolean) => {
  if (!RELAYER_PRIVATE_KEY || !RELAYER_ADDRESS || RELAYER_ADDRESS === '0x0') {
    throw new Error('Relayer not configured');
  }

  if (paymaster) {
    return new Account({
      provider: getProvider(),
      address: RELAYER_ADDRESS,
      signer: RELAYER_PRIVATE_KEY,
      paymaster: getPaymasterRpc() || undefined,
    });
  } else {
    return new Account({
      provider: getProvider(),
      address: RELAYER_ADDRESS,
      signer: RELAYER_PRIVATE_KEY,
    });
  }
};

export const estimateAndExecute = async (
  account: Account,
  calls: Call[],
  options?: { usePaymaster?: boolean }
): Promise<InvokeFunctionResponse> => {
  const usePaymaster = options?.usePaymaster ?? true;
  const feeEstimation = (await account.estimateInvokeFee(
    calls,
    usePaymaster ? ({ paymasterDetails: feesDetails } as any) : undefined
  )) as any;

  const toBigIntSafe = (value: unknown) => {
    try {
      if (typeof value === 'bigint') return value;
      if (typeof value === 'number') return BigInt(value);
      if (typeof value === 'string') return BigInt(value);
      return BigInt(0);
    } catch {
      return BigInt(0);
    }
  };

  const rawBounds = feeEstimation?.resourceBounds ?? feeEstimation?.resource_bounds;
  const l1Gas = rawBounds?.l1_gas ?? rawBounds?.l1Gas;
  const l2Gas = rawBounds?.l2_gas ?? rawBounds?.l2Gas;
  const l1DataGas = rawBounds?.l1_data_gas ?? rawBounds?.l1DataGas;
  const resourceBounds =
    l1Gas && l2Gas && l1DataGas
      ? {
          l1_gas: {
            max_amount: toBigIntSafe(l1Gas.max_amount ?? l1Gas.maxAmount),
            max_price_per_unit: toBigIntSafe(l1Gas.max_price_per_unit ?? l1Gas.maxPricePerUnit),
          },
          l2_gas: {
            max_amount: (() => {
              const estimated = toBigIntSafe(l2Gas.max_amount ?? l2Gas.maxAmount);
              return estimated > MAX_L2_GAS_AMOUNT ? MAX_L2_GAS_AMOUNT : estimated;
            })(),
            max_price_per_unit: toBigIntSafe(l2Gas.max_price_per_unit ?? l2Gas.maxPricePerUnit),
          },
          l1_data_gas: {
            max_amount: toBigIntSafe(l1DataGas.max_amount ?? l1DataGas.maxAmount),
            max_price_per_unit: toBigIntSafe(
              l1DataGas.max_price_per_unit ?? l1DataGas.maxPricePerUnit
            ),
          },
        }
      : undefined;

  const details = {
    ...(usePaymaster ? ({ paymasterDetails: feesDetails } as any) : {}),
    ...(resourceBounds ? ({ resourceBounds } as any) : {}),
  } as any;

  const res = await account.execute(calls, details);
  const txR = await getProvider().waitForTransaction(res.transaction_hash);

  if (txR.isSuccess()) {
    return res;
  } else {
    throw new Error('Transaction failed');
  }
};

const bytesToHex = (bytes: Uint8Array): string => {
  return `0x${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`;
};

const ensureHex = (value: string) => (value.startsWith('0x') ? value : `0x${value}`);

const stripNoirLengthPrefix = (proof: string[]): string[] => {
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

export const generateSessionKey = (): SessionKey => {
  const privateKey = ec.starkCurve.utils.randomPrivateKey();
  const privateKeyHex = typeof privateKey === 'string' ? ensureHex(privateKey) : bytesToHex(privateKey);
  const publicKey = ensureHex(ec.starkCurve.getStarkKey(privateKeyHex));
  return { privateKey: privateKeyHex, publicKey };
};

export const toU256 = (value: string | number | bigint) => cairo.uint256(value.toString());

export const fetchAccountDebt = async (accountAddress: string): Promise<bigint> => {
  if (!CONTRACT_ADDRESSES.login) {
    throw new Error('Login contract address not configured');
  }
  const loginContract = new Contract({
    abi: SUMO_LOGIN_ABI,
    address: CONTRACT_ADDRESSES.login,
    providerOrAccount: getProvider(),
  });
  const normalized = normalizeHexAddress(accountAddress);
  const value = await withRpcGuard(() => loginContract.get_debt(normalized));
  return u256ToBigInt(value as U256Like);
};

export const fetchTokenBalance = async (tokenAddress: string, accountAddress: string): Promise<bigint> => {
  const token = new Contract({
    abi: ERC20_ABI,
    address: normalizeHexAddress(tokenAddress),
    providerOrAccount: getProvider(),
  });
  const normalized = normalizeHexAddress(accountAddress);
  const value = await withRpcGuard(() => token.balance_of(normalized));
  return u256ToBigInt(value as U256Like);
};

export const fetchStrkBalance = async (accountAddress: string): Promise<bigint> => {
  return fetchTokenBalance(GAS_TOKEN_ADDRESS, accountAddress);
};

export const computeAccountAddress = async (addressSeed: string) => {
  if (!CONTRACT_ADDRESSES.login) {
    throw new Error('Login contract address not configured');
  }

  const cacheKey = getAccountCacheKey(addressSeed);
  const cached = readCachedAccountAddress(cacheKey);
  if (cached) return cached;

  const inflight = accountAddressInflight.get(cacheKey);
  if (inflight) return inflight;

  const loginContract = new Contract({
    abi: SUMO_LOGIN_ABI,
    address: CONTRACT_ADDRESSES.login,
    providerOrAccount: getProvider(),
  });

  const request = withRpcGuard(async () => {
    const computed = await loginContract.compute_address(toU256(addressSeed));
    const raw = typeof computed === 'string' ? computed : computed.toString();
    return normalizeHexAddress(raw);
  });
  accountAddressInflight.set(cacheKey, request);

  try {
    const computed = await request;
    writeCachedAccountAddress(cacheKey, computed);
    return computed;
  } finally {
    accountAddressInflight.delete(cacheKey);
  }
};

export const fetchAccountSession = async (accountAddress: string) => {
  return withRpcGuard(async () => {
    const normalized = normalizeHexAddress(accountAddress);
    const accountContract = new Contract({
      abi: SUMO_ACCOUNT_ABI,
      address: normalized,
      providerOrAccount: getProvider(),
    });

    const [chainKey, chainExpiry] = await Promise.all([
      accountContract.get_active_key(),
      accountContract.get_key_expiry(),
    ]);

    const keyHex = num.toHex(chainKey as any).toLowerCase();
    return {
      sessionKey: keyHex,
      sessionExpiry: Number(chainExpiry),
    };
  });
};

export const fetchTapperState = async (accountAddress: string) => {
  if (!CONTRACT_ADDRESSES.tapper) {
    throw new Error('Tapper contract address not configured');
  }
  const tapper = new Contract({
    abi: TAPPER_GAME_ABI,
    address: CONTRACT_ADDRESSES.tapper,
    providerOrAccount: getProvider(),
  });
  const normalized = normalizeHexAddress(accountAddress);
  const [score, streak, lastBlock, streakWindow] = await Promise.all([
    withRpcGuard(() => tapper.get_score(normalized)),
    withRpcGuard(() => tapper.get_streak(normalized)),
    withRpcGuard(() => tapper.get_last_block(normalized)),
    withRpcGuard(() => tapper.get_streak_window()),
  ]);

  return {
    score: u64ToNumber(score),
    streak: u64ToNumber(streak),
    lastBlock: u64ToNumber(lastBlock),
    streakWindow: u64ToNumber(streakWindow),
  };
};

export const buildDeployAccountCall = (
  proofData: ProofBundle,
  sessionKey: SessionKey,
  sessionExpiry: number,
  addressSeed: string
): Call => {
  const proofSystem: ProofSystem = proofData.proofSystem ?? 'sp1';
  const proofSystemValue = proofSystem === 'noir' ? 1 : 0;
  const proof = proofSystem === 'noir' ? stripNoirLengthPrefix(proofData.proof) : proofData.proof;
  return {
    contractAddress: CONTRACT_ADDRESSES.login,
    entrypoint: 'deploy_account',
    calldata: CallData.compile({
      proof,
      proof_system: proofSystemValue,
      eph_public_key0: toU256(proofData.payload.ephPublicKey0),
      eph_public_key1: toU256(proofData.payload.ephPublicKey1),
      payload_address_seed: toU256(proofData.payload.addressSeed),
      max_epoch: toU256(proofData.payload.maxEpoch),
      iss_b64_F: toU256(proofData.payload.issB64F),
      iss_index_in_payload_mod_4: toU256(proofData.payload.issIndexMod4),
      header_F: toU256(proofData.payload.headerF),
      modulus_F: toU256(proofData.payload.modulusF),
      session_pubkey: sessionKey.publicKey,
      session_expiry: sessionExpiry,
      address_seed: toU256(addressSeed),
    }),
  };
};

export const buildRotateSessionCall = (
  proofData: ProofBundle,
  accountAddress: string,
  sessionKey: SessionKey,
  sessionExpiry: number
): Call => {
  const proofSystem: ProofSystem = proofData.proofSystem ?? 'sp1';
  const proofSystemValue = proofSystem === 'noir' ? 1 : 0;
  const proof = proofSystem === 'noir' ? stripNoirLengthPrefix(proofData.proof) : proofData.proof;
  return {
    contractAddress: CONTRACT_ADDRESSES.login,
    entrypoint: 'login_rotate_key',
    calldata: CallData.compile({
      proof,
      proof_system: proofSystemValue,
      eph_public_key0: toU256(proofData.payload.ephPublicKey0),
      eph_public_key1: toU256(proofData.payload.ephPublicKey1),
      address_seed: toU256(proofData.payload.addressSeed),
      max_epoch: toU256(proofData.payload.maxEpoch),
      iss_b64_F: toU256(proofData.payload.issB64F),
      iss_index_in_payload_mod_4: toU256(proofData.payload.issIndexMod4),
      header_F: toU256(proofData.payload.headerF),
      modulus_F: toU256(proofData.payload.modulusF),
      account_address: normalizeHexAddress(accountAddress),
      new_session_pubkey: sessionKey.publicKey,
      new_session_expiry: sessionExpiry,
    }),
  };
};

export const buildRepayDebtCall = (accountAddress: string, amount: bigint): Call => ({
  contractAddress: normalizeHexAddress(accountAddress),
  entrypoint: 'repay_debt',
  calldata: CallData.compile({
    amount: toU256(amount),
  }),
});

export const buildTapperCall = (): Call => {
  if (!CONTRACT_ADDRESSES.tapper) {
    throw new Error('Tapper contract address not configured');
  }
  return {
    contractAddress: normalizeHexAddress(CONTRACT_ADDRESSES.tapper),
    entrypoint: 'tap',
    calldata: [],
  };
};
