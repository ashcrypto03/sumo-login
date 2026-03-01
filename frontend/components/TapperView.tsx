"use client";

import { motion } from "framer-motion";
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSumo } from "@/hooks/useSumo";
import {
  buildRepayDebtCall,
  buildTapperCall,
  estimateAndExecute,
  fetchStrkBalance,
  fetchTapperState,
  getSessionAccount,
} from "@/lib/starknet";
import { formatBlockDelta, formatNumber, formatTokenAmount, shortenAddress } from "@/lib/utils";
import { CONTRACT_ADDRESSES, GAS_TOKEN_ADDRESS, NETWORK_LABEL, STARKNET_NETWORK } from "@/lib/constants";
import { getProofSystem, setProofSystem, type ProofSystem } from "@/lib/proof";
import {
  ArrowUpRight,
  Copy,
  Gamepad2,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import type { Call } from "starknet";

const explorerBase =
  process.env.NEXT_PUBLIC_EXPLORER_URL ||
  (STARKNET_NETWORK === "mainnet" ? "https://starkscan.co" : "https://sepolia.starkscan.co");

export function TapperView() {
  const {
    accountAddress,
    deployAccount,
    rotateSessionKey,
    repayDebt,
    refreshAccountStatus,
    logout,
    provider,
    addressSeed,
    sessionKey,
    sessionExpiry,
    currentBlock,
    accountDeployed,
    accountDebt,
    sessionMatchesOnchain,
    onchainSessionExpiry,
    proofMode,
    configWarnings,
  } = useSumo();

  const [isDeploying, setIsDeploying] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRepaying, setIsRepaying] = useState(false);
  const [isTapping, setIsTapping] = useState(false);
  const [isLoadingGame, setIsLoadingGame] = useState(false);
  const [proofSystem, setProofSystemState] = useState<ProofSystem>(getProofSystem());

  const [score, setScore] = useState<number | null>(null);
  const [streak, setStreak] = useState<number | null>(null);
  const [lastTapBlock, setLastTapBlock] = useState<number | null>(null);
  const [streakWindow, setStreakWindow] = useState<number | null>(null);
  const [strkBalance, setStrkBalance] = useState<bigint | null>(null);

  const expiryDelta = useMemo(() => {
    if (!sessionExpiry || !currentBlock) return null;
    return sessionExpiry - currentBlock;
  }, [sessionExpiry, currentBlock]);

  const onchainExpiryDelta = useMemo(() => {
    if (!onchainSessionExpiry || !currentBlock) return null;
    return onchainSessionExpiry - currentBlock;
  }, [onchainSessionExpiry, currentBlock]);

  const effectiveExpiry = onchainSessionExpiry ?? sessionExpiry;
  const sessionExpired =
    effectiveExpiry !== null && currentBlock !== null ? effectiveExpiry <= currentBlock : false;

  const accountStatus = accountDeployed === null ? "unknown" : accountDeployed ? "deployed" : "not deployed";
  const debtValue = useMemo(() => {
    if (!accountDebt) return 0n;
    try {
      return BigInt(accountDebt);
    } catch {
      return 0n;
    }
  }, [accountDebt]);
  const hasDebt = debtValue > 0n;

  const balanceLabel = strkBalance !== null ? formatTokenAmount(strkBalance, 18, 4) : "—";

  const handleCopy = () => {
    if (accountAddress) {
      navigator.clipboard.writeText(accountAddress);
      toast.success("Address copied");
    }
  };

  const handleExplorer = () => {
    if (!accountAddress) return;
    window.open(`${explorerBase}/contract/${accountAddress}`, "_blank", "noopener,noreferrer");
  };

  const handleProofSystemChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value as ProofSystem;
    setProofSystem(next);
    setProofSystemState(next);
  };

  const refreshGame = useCallback(async () => {
    if (!accountAddress) return;
    if (!CONTRACT_ADDRESSES.tapper) return;
    setIsLoadingGame(true);
    try {
      const [state, balance] = await Promise.all([
        fetchTapperState(accountAddress),
        fetchStrkBalance(accountAddress),
      ]);
      setScore(state.score);
      setStreak(state.streak);
      setLastTapBlock(state.lastBlock);
      setStreakWindow(state.streakWindow);
      setStrkBalance(balance);
    } catch (e) {
      console.error(e);
      const message = e instanceof Error ? e.message : "Failed to load tapper state";
      toast.error(message);
    } finally {
      setIsLoadingGame(false);
    }
  }, [accountAddress]);

  useEffect(() => {
    refreshGame();
  }, [refreshGame]);

  const handleDeploy = async () => {
    setIsDeploying(true);
    const toastId = toast.loading("Verifying proof & deploying…");
    try {
      await deployAccount();
      toast.success("Account deployed and session key rotated", { id: toastId });
      await refreshGame();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Deploy failed. Check relayer/prover config.";
      toast.error(message, { id: toastId });
      console.error(e);
    } finally {
      setIsDeploying(false);
    }
  };

  const handleRotate = async () => {
    setIsRotating(true);
    const toastId = toast.loading("Rotating session key…");
    try {
      await rotateSessionKey();
      toast.success("Session key rotated", { id: toastId });
      await refreshGame();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Rotation failed. Check proof + relayer.";
      toast.error(message, { id: toastId });
      console.error(e);
    } finally {
      setIsRotating(false);
    }
  };

  const handleRepay = async () => {
    const debtLabel = accountDebt ?? "0";
    const confirmed = window.confirm(
      `Repay debt of ${debtLabel} (raw token units) to ${GAS_TOKEN_ADDRESS}?`
    );
    if (!confirmed) return;

    setIsRepaying(true);
    const toastId = toast.loading("Repaying debt…");
    try {
      await repayDebt();
      toast.success("Debt repaid", { id: toastId });
      await refreshGame();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Repay failed. Check relayer + token balance.";
      toast.error(message, { id: toastId });
      console.error(e);
    } finally {
      setIsRepaying(false);
    }
  };

  const handleTap = async () => {
    if (!accountAddress) {
      toast.error("Account address not available");
      return;
    }
    if (!sessionKey) {
      toast.error("Session key not available");
      return;
    }
    if (!accountDeployed) {
      toast.error("Deploy the account first");
      return;
    }
    if (!CONTRACT_ADDRESSES.tapper) {
      toast.error("Tapper contract not configured");
      return;
    }
    if (sessionExpired) {
      toast.error("Session expired. Rotate your session key first.");
      return;
    }
    if (sessionMatchesOnchain === false) {
      console.log("Session key mismatch: local session does not match on-chain. Local:", sessionKey, "On-chain:", "unknown");
      toast.error("Session key mismatch. Rotate your session key first.");
      return;
    }

    setIsTapping(true);
    const toastId = toast.loading("Sending tap…");
    try {
      const calls: Call[] = [];
      if (hasDebt) {
        calls.push(buildRepayDebtCall(accountAddress, debtValue));
      }
      calls.push(buildTapperCall());

      const sessionAccount = getSessionAccount(accountAddress, sessionKey.privateKey, false);
      await estimateAndExecute(sessionAccount, calls, { usePaymaster: false });

      toast.success("Tap confirmed", { id: toastId });
      await refreshAccountStatus();
      await refreshGame();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Tap failed";
      toast.error(message, { id: toastId });
      console.error(e);
    } finally {
      setIsTapping(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshAccountStatus();
      await refreshGame();
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 sumo-ambient" />
      <div className="pointer-events-none absolute inset-0 sumo-grid" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-16">
        <motion.nav
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-foreground text-background font-display text-2xl">
              T
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">STREAK TAPPER</p>
              <h1 className="font-display text-2xl">Keep your streak alive</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-foreground/10 bg-card px-3 py-1 text-xs uppercase tracking-[0.25em] text-muted-foreground">
              {NETWORK_LABEL}
            </span>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleRefresh}
              className="rounded-2xl border border-foreground/10 hover:cursor-pointer"
              aria-label="Refresh"
            >
              {isRefreshing ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={logout}
              className="rounded-2xl border border-foreground/10 hover:cursor-pointer"
              aria-label="Log out"
            >
              <LogOut className="h-5 w-5" />
            </Button>
          </div>
        </motion.nav>

        <main className="mt-12 grid gap-10 lg:grid-cols-[1.15fr,0.85fr]">
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7 }}
            className="space-y-6"
          >
            <Card className="rounded-4xl border-foreground/10 bg-card/85 p-8 shadow-[0_30px_80px_rgba(0,0,0,0.08)]">
              <CardHeader className="p-0">
                <CardTitle className="flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-muted-foreground">
                  <ShieldCheck className="h-4 w-4" /> Player Identity
                </CardTitle>
              </CardHeader>
              <CardContent className="mt-6 p-0 space-y-6">
                <div>
                  <p className="text-sm text-muted-foreground">Deterministic Starknet address</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span className="font-mono text-xl sm:text-2xl">
                      {accountAddress ? shortenAddress(accountAddress) : "—"}
                    </span>
                    <Button size="icon" variant="ghost" onClick={handleCopy} className="rounded-2xl border border-foreground/10 hover:cursor-pointer">
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={handleExplorer} className="rounded-2xl border border-foreground/10 hover:cursor-pointer">
                      <ArrowUpRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-foreground/10 bg-background/60 p-4">
                    <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Provider</p>
                    <p className="mt-2 text-lg font-semibold capitalize">{provider || "—"}</p>
                  </div>
                  <div className="rounded-2xl border border-foreground/10 bg-background/60 p-4">
                    <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Address seed</p>
                    <p className="mt-2 font-mono text-xs break-all">{addressSeed || "—"}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-6 sm:grid-cols-2">
              <Card className="rounded-3xl border-foreground/10 bg-card/80 p-6">
                <CardContent className="p-0 space-y-4">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-muted-foreground">
                    <Sparkles className="h-4 w-4" /> Tapper State
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Score</p>
                    <p className="mt-1 text-2xl font-semibold">{score ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Streak</p>
                    <p className="mt-1 text-xl font-semibold">{streak ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Last tap block</p>
                    <p className="mt-1 text-lg font-semibold">
                      {lastTapBlock !== null ? formatNumber(lastTapBlock) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Streak window</p>
                    <p className="mt-1 text-lg font-semibold">
                      {streakWindow !== null ? `${streakWindow} blocks` : "—"}
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-3xl border-foreground/10 bg-card/80 p-6">
                <CardContent className="p-0 space-y-4">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-muted-foreground">
                    <Gamepad2 className="h-4 w-4" /> Session + Balance
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Local session expiry</p>
                    <p className="mt-1 text-lg font-semibold">{formatBlockDelta(expiryDelta)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">On-chain expiry</p>
                    <p className="mt-1 text-lg font-semibold">{formatBlockDelta(onchainExpiryDelta)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Session match</p>
                    <p className="mt-1 text-lg font-semibold">
                      {sessionMatchesOnchain === null ? "—" : sessionMatchesOnchain ? "synced" : "mismatch"}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">STRK balance</p>
                    <p className="mt-1 text-lg font-semibold">{balanceLabel}</p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </motion.section>

          <motion.aside
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="space-y-6"
          >
            <Card className="rounded-4xl border-foreground/10 bg-card/90 p-6">
              <CardContent className="p-0 space-y-5">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Actions</p>
                  <h3 className="font-display text-xl">Play the streak</h3>
                </div>
                <Button
                  className="h-12 w-full rounded-2xl bg-foreground text-background text-base font-semibold hover:cursor-pointer"
                  onClick={handleTap}
                  disabled={isTapping || isLoadingGame || !accountDeployed || sessionExpired}
                >
                  {(isTapping || isLoadingGame) && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                  {sessionExpired ? "Session Expired" : "Tap to score"}
                </Button>
                <Button
                  className="h-12 w-full rounded-2xl border border-foreground/10 bg-background/70 text-foreground font-semibold"
                  variant="ghost"
                  onClick={accountDeployed ? handleRotate : handleDeploy}
                  disabled={isDeploying || isRotating || proofMode === "disabled"}
                >
                  {(isDeploying || isRotating) && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                  {accountDeployed ? "Rotate Session Key" : "Deploy Account"}
                </Button>
                {hasDebt && (
                  <Button
                    className="h-12 w-full rounded-2xl border border-foreground/10 bg-background/70 text-foreground font-semibold"
                    variant="ghost"
                    onClick={handleRepay}
                    disabled={isRepaying || proofMode === "disabled"}
                  >
                    {isRepaying && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                    Repay Debt
                  </Button>
                )}
                <div className="rounded-2xl border border-foreground/10 bg-background/60 p-4 text-sm text-muted-foreground">
                  <p className="font-semibold">Account status: {accountStatus}</p>
                  <p className="mt-1">Debt: {accountDebt ?? "—"}</p>
                  <p className="mt-1">Tapper contract: {CONTRACT_ADDRESSES.tapper ? "configured" : "missing"}</p>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-foreground/10 bg-card/80 p-6">
              <CardContent className="p-0 space-y-3">
                <div className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Network snapshot</div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Current block</span>
                  <span className="font-semibold">{formatNumber(currentBlock)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Session expiry</span>
                  <span className="font-semibold">{sessionExpiry ? formatNumber(sessionExpiry) : "—"}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Proof pipeline</span>
                  <span className="font-semibold capitalize">{proofMode}</span>
                </div>
                <div className="pt-2 text-sm text-muted-foreground">
                  <div className="mb-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                    Proof system
                  </div>
                  <select
                    className="h-10 w-full rounded-xl border border-foreground/10 bg-background/80 px-3 text-sm text-foreground"
                    value={proofSystem}
                    onChange={handleProofSystemChange}
                  >
                    <option value="sp1">SP1 Groth16</option>
                    <option value="noir">Noir</option>
                  </select>
                </div>
              </CardContent>
            </Card>

            {configWarnings.length > 0 && (
              <Card className="rounded-3xl border-foreground/10 bg-card/70 p-6">
                <CardContent className="p-0 space-y-3">
                  <div className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Configuration</div>
                  <ul className="space-y-2 text-sm text-muted-foreground">
                    {configWarnings.map((warning) => (
                      <li key={warning} className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-amber-400" /> {warning}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </motion.aside>
        </main>
      </div>
    </div>
  );
}
