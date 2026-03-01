"use client";

import { TapperView } from "@/components/TapperView";
import { LoginView } from "@/components/LoginView";
import { useSumo } from "@/hooks/useSumo";

export default function TapperPage() {
  const { isLoggedIn, status } = useSumo();

  if (!isLoggedIn && status !== "loading") {
    return <LoginView />;
  }

  return <TapperView />;
}
