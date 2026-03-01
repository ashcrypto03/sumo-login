"use client";

import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSumo } from "@/hooks/useSumo";
import { formatBlockDelta, formatNumber, shortenAddress } from "@/lib/utils";
import {
  ArrowUpRight,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { type ChangeEvent, useMemo, useState } from "react";
import { GAS_TOKEN_ADDRESS, NETWORK_LABEL, STARKNET_NETWORK } from "@/lib/constants";
import { getProofSystem, setProofSystem, type ProofSystem } from "@/lib/proof";

const explorerBase =
  process.env.NEXT_PUBLIC_EXPLORER_URL ||
  (STARKNET_NETWORK === "mainnet" ? "https://starkscan.co" : "https://sepolia.starkscan.co");

export function DashboardView() {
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
    onchainSessionKey,
    proofMode,
    configWarnings,
  } = useSumo();

  const [isDeploying, setIsDeploying] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRepaying, setIsRepaying] = useState(false);
  const [proofSystem, setProofSystemState] = useState<ProofSystem>(getProofSystem());

  const expiryDelta = useMemo(() => {
    if (!sessionExpiry || !currentBlock) return null;
    return sessionExpiry - currentBlock;
  }, [sessionExpiry, currentBlock]);

  const onchainExpiryDelta = useMemo(() => {
    if (!onchainSessionExpiry || !currentBlock) return null;
    return onchainSessionExpiry - currentBlock;
  }, [onchainSessionExpiry, currentBlock]);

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

  const handleDeploy = async () => {
    setIsDeploying(true);
    const toastId = toast.loading("Verifying proof & deploying…");
    try {
      await deployAccount();
      toast.success("Account deployed and session key rotated", { id: toastId });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Deploy failed. Check relayer/prover config.";
      toast.error(message, { id: toastId });
      console.error(e);
    } finally {
      setIsDeploying(false);
    }
  };

  const handleProofSystemChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value as ProofSystem;
    setProofSystem(next);
    setProofSystemState(next);
  };

  const handleRotate = async () => {
    setIsRotating(true);
    const toastId = toast.loading("Rotating session key…");
    try {
      await rotateSessionKey();
      toast.success("Session key rotated", { id: toastId });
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
    } catch (e) {
      const message = e instanceof Error ? e.message : "Repay failed. Check relayer + token balance.";
      toast.error(message, { id: toastId });
      console.error(e);
    } finally {
      setIsRepaying(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshAccountStatus();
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
              S
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">SUMO CONSOLE</p>
              <h1 className="font-display text-2xl">Welcome back</h1>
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
                  <ShieldCheck className="h-4 w-4" /> Account Identity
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
                    <KeyRound className="h-4 w-4" /> Session Key
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Local session</p>
                    <p className="mt-1 font-mono text-xs break-all">{sessionKey?.publicKey || "—"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Expires in</p>
                    <p className="mt-1 text-lg font-semibold">{formatBlockDelta(expiryDelta)}</p>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-3xl border-foreground/10 bg-card/80 p-6">
                <CardContent className="p-0 space-y-4">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-muted-foreground">
                    <Sparkles className="h-4 w-4" /> On-chain
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Account status</p>
                    <p className="mt-1 text-lg font-semibold capitalize">{accountStatus}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Session match</p>
                    <p className="mt-1 text-lg font-semibold">
                      {sessionMatchesOnchain === null ? "—" : sessionMatchesOnchain ? "synced" : "mismatch"}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Debt</p>
                    <p className="mt-1 text-lg font-semibold">{accountDebt ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">On-chain expiry</p>
                    <p className="mt-1 text-lg font-semibold">{formatBlockDelta(onchainExpiryDelta)}</p>
                  </div>
                  {onchainSessionKey && (
                    <p className="text-xs font-mono text-muted-foreground break-all">{onchainSessionKey}</p>
                  )}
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
                  <h3 className="font-display text-xl">Move your session on-chain</h3>
                </div>
                <Button
                  className="h-12 w-full rounded-2xl bg-foreground text-background text-base font-semibold hover:cursor-pointer"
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
                  <p className="font-semibold">Proof mode: {proofMode}</p>
                  <div className="mt-3 space-y-2">
                    <label className="block text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                      Proof system
                    </label>
                    <select
                      className="h-10 w-full rounded-xl border border-foreground/10 bg-background/80 px-3 text-sm text-foreground"
                      value={proofSystem}
                      onChange={handleProofSystemChange}
                    >
                      <option value="sp1">SP1 Groth16</option>
                      <option value="noir">Noir</option>
                    </select>
                  </div>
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
