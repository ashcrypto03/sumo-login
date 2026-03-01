import { useCallback, useEffect, useRef } from 'react';
import { useSessionStore } from '@/store/session';
import type { Call, InvokeFunctionResponse } from 'starknet';
import { CONTRACT_ADDRESSES, SESSION_TTL_BLOCKS } from '@/lib/constants';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import type { Session } from '@supabase/supabase-js';
import { deriveAddressSeed } from '@/lib/identity';
import { requestGoogleIdToken } from '@/lib/google';
import { fetchGoogleIdTokenFromRefreshToken } from '@/lib/prover';
import { generateProof, getProofMode, type ProofSystem } from '@/lib/proof';
import { clearSecureSession, loadSecureSession, storeSecureSession } from '@/lib/secureSession';
import { normalizeHex } from '@/lib/utils';
import {
  buildDeployAccountCall,
  buildRepayDebtCall,
  buildRotateSessionCall,
  computeAccountAddress,
  estimateAndExecute,
  fetchAccountDebt,
  fetchAccountSession,
  generateSessionKey,
  getClassHashAtSafe,
  getLatestBlockNumber,
  getRelayerAccount,
  getRelayerConfig,
  isPaymasterEnabled,
  isRpcBackoffActive,
  RpcRateLimitError,
} from '@/lib/starknet';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
const ID_TOKEN_STORAGE_KEY = 'sumo:id-token';

const mapProofExecutionError = (err: unknown, proofSystem: ProofSystem) => {
  if (!(err instanceof Error)) return err;
  const message = err.message.toLowerCase();
  if (
    proofSystem === 'noir' &&
    message.includes('requested contract address') &&
    message.includes('is not deployed')
  ) {
    return new Error(
      'Noir verifier address in SumoLogin is not deployed. Switch proof system to SP1 or redeploy SumoLogin with a valid noir_verifier_address.'
    );
  }
  // if (proofSystem === 'noir' && message.includes('verifiercallfailed')) {
  //   return new Error(
  //     'Noir verifier call failed. Ensure the Noir proof calldata has no Starknet length prefix and SumoLogin points to a verifier generated from the same Noir circuit.'
  //   );
  // }
  return err;
};

const isMaxGasAmountExceededError = (err: unknown) => {
  const message = `${(err as { message?: string })?.message ?? ''}`.toLowerCase();
  return (
    message.includes('max gas amount is too high') ||
    (message.includes('maximum allowed gas amount') && message.includes('gasamount'))
  );
};

const executeWithPaymasterFallback = async (call: Call): Promise<InvokeFunctionResponse> => {
  const paymasterRelayer = getRelayerAccount(true);
  try {
    return await estimateAndExecute(paymasterRelayer, [call]);
  } catch (err) {
    if (!isMaxGasAmountExceededError(err)) {
      throw err;
    }
  }

  const relayer = getRelayerAccount(false);
  return estimateAndExecute(relayer, [call], { usePaymaster: false });
};

const looksLikeJwt = (token: string) => token.split('.').length === 3;

const base64UrlDecode = (value: string) => {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), '=');
  const normalized = padded.replace(/-/g, '+').replace(/_/g, '/');
  return atob(normalized);
};

const parseJwtPayload = (token: string): { exp?: number } | null => {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const decoded = base64UrlDecode(payload);
    return JSON.parse(decoded) as { exp?: number };
  } catch {
    return null;
  }
};

const isJwtExpired = (token: string) => {
  const payload = parseJwtPayload(token);
  if (!payload?.exp) return false;
  const now = Math.floor(Date.now() / 1000);
  return now >= payload.exp - 30;
};

const readStoredIdToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const token =
      window.sessionStorage.getItem(ID_TOKEN_STORAGE_KEY) ||
      window.localStorage.getItem(ID_TOKEN_STORAGE_KEY);
    if (!token || !looksLikeJwt(token)) return null;
    if (isJwtExpired(token)) {
      window.sessionStorage.removeItem(ID_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(ID_TOKEN_STORAGE_KEY);
      return null;
    }
    return token;
  } catch {
    return null;
  }
};

const storeIdToken = (token: string) => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ID_TOKEN_STORAGE_KEY, token);
  } catch {
    return;
  }
};

const clearStoredIdToken = () => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ID_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(ID_TOKEN_STORAGE_KEY);
  } catch {
    return;
  }
};

const extractIdTokenFromSession = (session: Session): string | null => {
  const anySession = session as unknown as {
    id_token?: string;
    user?: {
      user_metadata?: Record<string, unknown>;
      identities?: Array<{ identity_data?: Record<string, unknown> }>;
    };
  };

  const direct = anySession.id_token;
  if (direct && looksLikeJwt(direct)) return direct;

  const meta = anySession.user?.user_metadata;
  const metaToken =
    (meta?.id_token as string | undefined) ||
    (meta?.idToken as string | undefined);
  if (metaToken && looksLikeJwt(metaToken)) return metaToken;

  const identities = anySession.user?.identities ?? [];
  for (const identity of identities) {
    const identityData = identity?.identity_data ?? {};
    const candidate =
      (identityData.id_token as string | undefined) ||
      (identityData.idToken as string | undefined) ||
      (identityData.provider_id_token as string | undefined);
    if (candidate && looksLikeJwt(candidate)) return candidate;
  }

  return null;
};

const extractProviderRefreshToken = (session: Session): string | null => {
  const anySession = session as unknown as {
    provider_refresh_token?: string;
    user?: {
      identities?: Array<{ identity_data?: Record<string, unknown> }>;
    };
  };

  const direct = anySession.provider_refresh_token;
  if (direct) return direct;

  const identities = anySession.user?.identities ?? [];
  for (const identity of identities) {
    const identityData = identity?.identity_data ?? {};
    const candidate =
      (identityData.refresh_token as string | undefined) ||
      (identityData.provider_refresh_token as string | undefined);
    if (candidate) return candidate;
  }

  return null;
};

const getProofJwt = async (session: Session, requireProviderToken: boolean): Promise<string> => {
  const stored = readStoredIdToken();
  if (stored) return stored;

  const extracted = extractIdTokenFromSession(session);
  if (extracted) {
    storeIdToken(extracted);
    return extracted;
  }

  const providerToken = session.provider_token ?? undefined;
  const accessToken = session.access_token;

  if (providerToken && looksLikeJwt(providerToken)) return providerToken;
  if (!requireProviderToken && looksLikeJwt(accessToken)) return accessToken;

  const refreshToken = extractProviderRefreshToken(session);
  if (refreshToken) {
    const idToken = await fetchGoogleIdTokenFromRefreshToken(refreshToken);
    if (!looksLikeJwt(idToken)) {
      throw new Error('Google refresh token did not return a valid ID token');
    }
    storeIdToken(idToken);
    return idToken;
  }

  if (GOOGLE_CLIENT_ID) {
    const idToken = await requestGoogleIdToken(GOOGLE_CLIENT_ID);
    if (!looksLikeJwt(idToken)) {
      throw new Error('Google did not return a valid ID token');
    }
    storeIdToken(idToken);
    return idToken;
  }

  if (providerToken && !looksLikeJwt(providerToken)) {
    throw new Error(
      'Provider token is not a JWT. Supabase did not return provider_refresh_token for server exchange.'
    );
  }

  throw new Error('JWT not available. Ensure Supabase returns provider_refresh_token or configure Google ID token flow.');
};

const isContractNotFoundError = (err: unknown) => {
  const message = `${(err as { message?: string })?.message ?? ''}`.toLowerCase();
  const code =
    (err as { code?: number })?.code ??
    (err as { error?: { code?: number } })?.error?.code ??
    (err as { data?: { code?: number } })?.data?.code;

  return message.includes('contract not found') || code === 20;
};

export function useSumo() {
  const {
    isLoggedIn,
    provider,
    addressSeed,
    accountAddress,
    sessionKey,
    sessionExpiry,
    accountDeployed,
    accountDebt,
    currentBlock,
    sessionMatchesOnchain,
    onchainSessionExpiry,
    onchainSessionKey,
    status,
    error,
    setState,
    reset,
  } = useSessionStore();

  const proofMode = getProofMode();
  const paymasterEnabled = isPaymasterEnabled();
  const hydrateInFlightRef = useRef<Promise<void> | null>(null);
  const hydrateSeedRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef(false);
  const sessionKeyRef = useRef(sessionKey);
  const sessionExpiryRef = useRef(sessionExpiry);
  const currentBlockRef = useRef(currentBlock);

  useEffect(() => {
    sessionKeyRef.current = sessionKey;
  }, [sessionKey]);

  useEffect(() => {
    sessionExpiryRef.current = sessionExpiry;
  }, [sessionExpiry]);

  useEffect(() => {
    currentBlockRef.current = currentBlock;
  }, [currentBlock]);

  const hydrateFromSupabase = useCallback(
    async (
      sbSession: Awaited<
        ReturnType<NonNullable<typeof supabase>['auth']['getSession']>
      >['data']['session']
    ) => {
      if (!sbSession) {
        reset();
        return;
      }

      const authProvider = sbSession.user.app_metadata?.provider || 'oauth';
      const subject = sbSession.user.id;
      const seed = deriveAddressSeed(authProvider, subject);
      const seedString = seed.toString();

      if (hydrateInFlightRef.current && hydrateSeedRef.current === seedString) {
        return hydrateInFlightRef.current;
      }

      const task = (async () => {
        setState({
          status: 'loading',
          error: undefined,
          isLoggedIn: true,
          provider: authProvider,
          addressSeed: seedString,
        });

        let current = currentBlockRef.current;
        try {
          const latest = await getLatestBlockNumber();
          if (latest !== null) current = latest;
        } catch (err) {
          if (err instanceof RpcRateLimitError) {
            setState({ status: 'error', error: err.message });
          } else {
            console.error(err);
          }
        }

        if (current === null) {
          setState({ status: 'error', error: 'Unable to fetch latest block' });
          return;
        }

        setState({ currentBlock: current });

        let localKey = sessionKeyRef.current;
        let localExpiry = sessionExpiryRef.current;

        if (!localKey || !localExpiry) {
          const stored = await loadSecureSession(seedString);
          if (stored) {
            localKey = stored.sessionKey;
            localExpiry = stored.sessionExpiry;
          }
        }

        if (!localKey || !localExpiry || localExpiry <= current) {
          if (localExpiry && localExpiry <= current) {
            await clearSecureSession(seedString);
          }
          localKey = generateSessionKey();
          localExpiry = current + SESSION_TTL_BLOCKS;

          setState({ sessionKey: localKey, sessionExpiry: localExpiry });
          await storeSecureSession(seedString, { sessionKey: localKey, sessionExpiry: localExpiry });
        } else {
          setState({ sessionKey: localKey, sessionExpiry: localExpiry });
        }

        if (!CONTRACT_ADDRESSES.login) {
          setState({ status: 'error', error: 'Login contract address not configured' });
          return;
        }

        try {
          const computedAddress = await computeAccountAddress(seedString);
          setState({ accountAddress: computedAddress, status: 'ready' });
        } catch (err) {
          if (err instanceof RpcRateLimitError) {
            setState({ status: 'error', error: err.message });
            return;
          }
          console.error(err);
          setState({ status: 'error', error: 'Failed to compute account address' });
        }
      })();

      hydrateInFlightRef.current = task;
      hydrateSeedRef.current = seedString;

      try {
        await task;
      } finally {
        if (hydrateInFlightRef.current === task) {
          hydrateInFlightRef.current = null;
        }
      }

      return task;
    },
    [reset, setState]
  );

  useEffect(() => {
    let active = true;

    const boot = async () => {
      setState({ status: 'loading', error: undefined });
      if (!isSupabaseConfigured || !supabase) {
        setState({ status: 'error', error: 'Supabase configuration is missing' });
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      await hydrateFromSupabase(data.session);
    };

    boot();

    if (!isSupabaseConfigured || !supabase) return () => undefined;

    const { data: listener } = supabase.auth.onAuthStateChange((_event, sbSession) => {
      if (!active) return;
      hydrateFromSupabase(sbSession);
    });

    return () => {
      active = false;
      listener?.subscription.unsubscribe();
    };
  }, [hydrateFromSupabase, setState]);

  const refreshAccountStatus = useCallback(async () => {
    if (!accountAddress) return;
    if (refreshInFlightRef.current) return;
    if (isRpcBackoffActive()) {
      setState({ error: 'RPC rate limited. Please retry shortly.' });
      return;
    }

    refreshInFlightRef.current = true;
    try {
      try {
        const latest = await getLatestBlockNumber();
        if (latest !== null) {
          setState({ currentBlock: latest });
        }
      } catch (err) {
        if (err instanceof RpcRateLimitError) {
          setState({ error: err.message });
          return;
        }
        console.error(err);
      }

      try {
        await getClassHashAtSafe(accountAddress);
      } catch (err) {
        if (err instanceof RpcRateLimitError) {
          setState({ error: err.message });
          return;
        }
        if (isContractNotFoundError(err)) {
          setState({
            accountDeployed: false,
            sessionMatchesOnchain: null,
            onchainSessionExpiry: null,
            onchainSessionKey: null,
            accountDebt: null,
          });
          return;
        }
        console.error(err);
        setState({
          accountDeployed: false,
          sessionMatchesOnchain: null,
          onchainSessionExpiry: null,
          onchainSessionKey: null,
          accountDebt: null,
        });
        return;
      }

      try {
        const { sessionKey: onchainKeyValue, sessionExpiry: onchainExpiryValue } =
          await fetchAccountSession(accountAddress);

        let debtValue: bigint | null = null;
        try {
          debtValue = await fetchAccountDebt(accountAddress);
        } catch (err) {
          if (err instanceof RpcRateLimitError) {
            setState({ error: err.message });
            return;
          }
          console.error(err);
        }

        const matches =
          !!sessionKey &&
          sessionExpiry !== null &&
          normalizeHex(sessionKey.publicKey) === normalizeHex(onchainKeyValue) &&
          onchainExpiryValue === sessionExpiry;

        setState({
          accountDeployed: true,
          onchainSessionKey: onchainKeyValue,
          onchainSessionExpiry: onchainExpiryValue,
          sessionMatchesOnchain: matches,
          accountDebt: debtValue !== null ? debtValue.toString() : null,
        });
      } catch (err) {
        if (err instanceof RpcRateLimitError) {
          setState({ error: err.message });
          return;
        }
        console.error(err);
        setState({ accountDeployed: true, sessionMatchesOnchain: null });
      }
    } finally {
      refreshInFlightRef.current = false;
    }
  }, [accountAddress, sessionExpiry, sessionKey, setState]);

  useEffect(() => {
    if (!accountAddress || !isLoggedIn) return;
    refreshAccountStatus();
  }, [accountAddress, isLoggedIn, refreshAccountStatus]);

  const loginWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        scopes: 'openid email profile',
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    });
    if (authError) throw authError;
  }, []);

  const deployAccount = useCallback(async (): Promise<InvokeFunctionResponse> => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data } = await supabase.auth.getSession();
    if (!data.session || !sessionKey || !addressSeed || !sessionExpiry) {
      throw new Error('No active session');
    }

    if (proofMode === 'disabled') {
      throw new Error('Proof generation is not configured');
    }

    const jwt = await getProofJwt(data.session, proofMode !== 'mock');

    const proofData = await generateProof({
      sessionPubkey: sessionKey.publicKey,
      sessionExpiry,
      addressSeed,
      jwt,
    });

    if (proofData.publicInputs.length !== 8) {
      throw new Error('Invalid public inputs length');
    }

    const call = buildDeployAccountCall(proofData, sessionKey, sessionExpiry, addressSeed);

    let response: InvokeFunctionResponse;
    try {
      response = await executeWithPaymasterFallback(call);
    } catch (err) {
      throw mapProofExecutionError(err, proofData.proofSystem ?? 'sp1');
    }
    await storeSecureSession(addressSeed, { sessionKey, sessionExpiry });
    await refreshAccountStatus();
    return response;
  }, [addressSeed, proofMode, refreshAccountStatus, sessionExpiry, sessionKey]);

  const rotateSessionKey = useCallback(async (): Promise<InvokeFunctionResponse> => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data } = await supabase.auth.getSession();
    if (!data.session || !sessionKey || !addressSeed || !sessionExpiry || !accountAddress) {
      throw new Error('Missing session state');
    }

    if (proofMode === 'disabled') {
      throw new Error('Proof generation is not configured');
    }

    const jwt = await getProofJwt(data.session, proofMode !== 'mock');

    const proofData = await generateProof({
      sessionPubkey: sessionKey.publicKey,
      sessionExpiry,
      addressSeed,
      jwt,
    });

    if (proofData.publicInputs.length !== 8) {
      throw new Error('Invalid public inputs length');
    }

    const call = buildRotateSessionCall(proofData, accountAddress, sessionKey, sessionExpiry);

    let response: InvokeFunctionResponse;
    try {
      response = await executeWithPaymasterFallback(call);
    } catch (err) {
      throw mapProofExecutionError(err, proofData.proofSystem ?? 'sp1');
    }
    await storeSecureSession(addressSeed, { sessionKey, sessionExpiry });
    await refreshAccountStatus();
    return response;
  }, [accountAddress, addressSeed, proofMode, refreshAccountStatus, sessionExpiry, sessionKey]);

  const repayDebt = useCallback(async (): Promise<InvokeFunctionResponse> => {
    if (!accountAddress) {
      throw new Error('Account address not available');
    }
    const debtValue = accountDebt ? BigInt(accountDebt) : 0n;
    if (debtValue === 0n) {
      throw new Error('No outstanding debt');
    }
    const call = buildRepayDebtCall(accountAddress, debtValue);
    const response = await executeWithPaymasterFallback(call);
    await refreshAccountStatus();
    return response;
  }, [accountAddress, accountDebt, refreshAccountStatus]);

  const logout = useCallback(async () => {
    if (!supabase) throw new Error('Supabase is not configured');
    await supabase.auth.signOut();
    clearStoredIdToken();
    if (addressSeed) {
      await clearSecureSession(addressSeed);
    }
    reset();
  }, [addressSeed, reset]);

  const relayerConfig = getRelayerConfig();
  const configWarnings = [
    !isSupabaseConfigured ? 'Supabase credentials not set' : null,
    !CONTRACT_ADDRESSES.login ? 'Missing login contract address' : null,
    !relayerConfig.address || relayerConfig.address === '0x0' ? 'Relayer address not set' : null,
    !relayerConfig.privateKey || relayerConfig.privateKey === '0x0' ? 'Relayer key not set' : null,
    !paymasterEnabled ? 'Paymaster URL not set' : null,
    proofMode === 'mock' ? 'Proofs are mocked (development only)' : null,
    proofMode === 'disabled' ? 'Proof generation not configured' : null,
  ].filter(Boolean) as string[];

  return {
    status,
    error,
    isLoggedIn,
    provider,
    addressSeed,
    accountAddress,
    sessionKey,
    sessionExpiry,
    accountDeployed,
    accountDebt,
    currentBlock,
    sessionMatchesOnchain,
    onchainSessionExpiry,
    onchainSessionKey,
    proofMode,
    configWarnings,
    loginWithGoogle,
    deployAccount,
    rotateSessionKey,
    repayDebt,
    refreshAccountStatus,
    logout,
  };
}
