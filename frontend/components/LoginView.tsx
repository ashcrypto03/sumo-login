"use client";

import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSumo } from "@/hooks/useSumo";
import { AlertTriangle, ArrowRight, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const featureCards = [
  {
    title: "JWT → ZK proof",
    description: "Identity is verified without exposing the token on-chain.",
  },
  {
    title: "Ephemeral session key",
    description: "Each login issues a short-lived key, no extensions required.",
  },
  {
    title: "Deterministic account",
    description: "Your Starknet address is stable across devices.",
  },
  {
    title: "Sponsor-first UX",
    description: "Deploy and rotate with a paymaster + relayer flow.",
  },
];

const flowSteps = [
  {
    title: "Authenticate",
    detail: "OAuth provider returns a signed JWT after login.",
  },
  {
    title: "Prove",
    detail: "Client derives a session key and generates a ZK proof.",
  },
  {
    title: "Deploy or Rotate",
    detail: "Login contract deploys/rotates your smart account.",
  },
  {
    title: "Operate",
    detail: "Sign Starknet transactions with the session key.",
  },
];

export function LoginView() {
  const { loginWithGoogle, configWarnings, proofMode, status, error } = useSumo();
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async () => {
    setIsLoading(true);
    try {
      await loginWithGoogle();
    } catch (e) {
      toast.error("Google authentication failed");
      console.error(e);
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 sumo-ambient" />
      <div className="pointer-events-none absolute inset-0 sumo-grid" />

      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-16 lg:py-24">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
          className="flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-foreground text-background font-display text-2xl">S</div>
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">SUMO LOGIN</p>
              <h1 className="font-display text-2xl tracking-tight">ZK Social Wallet</h1>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-foreground/10 bg-card px-3 py-1 text-xs uppercase tracking-[0.2em] text-muted-foreground">
              Proof: {proofMode}
            </span>
            <span className="rounded-full border border-foreground/10 bg-card px-3 py-1 text-xs uppercase tracking-[0.2em] text-muted-foreground">
              Status: {status}
            </span>
          </div>
        </motion.div>

        <div className="mt-12 grid gap-12 lg:grid-cols-[1.15fr,0.85fr]">
          <motion.section
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.1 }}
            className="flex flex-col gap-8"
          >
            <div className="space-y-5">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-foreground text-background px-3 py-1 text-xs font-semibold uppercase tracking-[0.25em]">
                  zk-powered
                </span>
                <span className="rounded-full border border-foreground/10 bg-card px-3 py-1 text-xs font-semibold uppercase tracking-[0.25em]">
                  account abstraction
                </span>
              </div>
              <h2 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">
                Onboard Web2 users into Starknet wallets without exposing identity data.
              </h2>
              <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
                SUMO turns OAuth tokens into zero-knowledge proofs, binds them to ephemeral session keys, and
                deploys deterministic smart accounts that remain consistent across devices.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {featureCards.map((item) => (
                <Card
                  key={item.title}
                  className="rounded-3xl border-foreground/10 bg-card/80 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.06)] backdrop-blur"
                >
                  <CardContent className="p-0">
                    <h3 className="font-display text-lg tracking-tight">{item.title}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="rounded-3xl border border-foreground/10 bg-card/70 p-6">
              <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.3em] text-muted-foreground">
                <Sparkles className="h-4 w-4" /> Flow
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {flowSteps.map((step, index) => (
                  <div key={step.title} className="flex items-start gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-foreground text-background font-display">
                      {index + 1}
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{step.title}</p>
                      <p className="text-xs text-muted-foreground">{step.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.section>

          <motion.aside
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="flex flex-col gap-6"
          >
            <Card className="rounded-4xl border-foreground/10 bg-card/90 p-8 shadow-[0_35px_80px_rgba(0,0,0,0.08)]">
              <CardContent className="p-0 space-y-6">
                <div className="space-y-2">
                  <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Get started</p>
                  <h3 className="font-display text-2xl">Sign in to mint your session</h3>
                  <p className="text-sm text-muted-foreground">
                    SUMO never stores your JWT. The proof is generated client-side and verified on-chain.
                  </p>
                </div>

                <Button
                  className="h-14 w-full rounded-2xl bg-foreground text-background text-base font-semibold tracking-wide shadow-[0_20px_40px_rgba(16,24,40,0.25)] hover:bg-foreground/90 hover:cursor-pointer"
                  onClick={handleLogin}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  ) : (
                    <ShieldCheck className="mr-2 h-5 w-5" />
                  )}
                  {isLoading ? "Redirecting…" : "Continue with Google"}
                </Button>

                <div className="rounded-2xl border border-foreground/10 bg-background/60 p-4 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2 font-semibold uppercase tracking-[0.25em] text-foreground">
                    <ArrowRight className="h-4 w-4" /> What happens next
                  </div>
                  <ul className="mt-3 space-y-2">
                    <li>We derive a deterministic address from your OAuth identity.</li>
                    <li>We build a session key that expires after the configured block window.</li>
                    <li>We prepare a ZK proof and send it to the Login contract.</li>
                  </ul>
                </div>

                {error && (
                  <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-700">
                    {error}
                  </div>
                )}
              </CardContent>
            </Card>

            {configWarnings.length > 0 && (
              <Card className="rounded-3xl border-foreground/10 bg-card/70 p-6">
                <CardContent className="p-0 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">
                    <AlertTriangle className="h-4 w-4" /> Configuration
                  </div>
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
        </div>
      </main>
    </div>
  );
}
