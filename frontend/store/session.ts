import { create } from 'zustand';

export type SessionKey = {
  privateKey: string;
  publicKey: string;
};

type SessionStatus = 'idle' | 'loading' | 'ready' | 'error';

interface SessionState {
  status: SessionStatus;
  error?: string;
  isLoggedIn: boolean;
  provider: string | null;
  addressSeed: string | null;
  accountAddress: string | null;
  sessionKey: SessionKey | null;
  sessionExpiry: number | null;
  accountDeployed: boolean | null;
  accountDebt: string | null;
  currentBlock: number | null;
  sessionMatchesOnchain: boolean | null;
  onchainSessionExpiry: number | null;
  onchainSessionKey: string | null;
  setState: (partial: Partial<SessionState>) => void;
  reset: () => void;
}

const initialState: Omit<SessionState, 'setState' | 'reset'> = {
  status: 'idle',
  error: undefined,
  isLoggedIn: false,
  provider: null,
  addressSeed: null,
  accountAddress: null,
  sessionKey: null,
  sessionExpiry: null,
  accountDeployed: null,
  accountDebt: null,
  currentBlock: null,
  sessionMatchesOnchain: null,
  onchainSessionExpiry: null,
  onchainSessionKey: null,
};

export const useSessionStore = create<SessionState>((set) => ({
  ...initialState,
  setState: (partial) => set(partial),
  reset: () => set(initialState),
}));
