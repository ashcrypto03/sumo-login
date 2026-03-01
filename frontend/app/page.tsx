"use client";

import { LoginView } from "@/components/LoginView";
import { DashboardView } from "@/components/DashboardView";
import { useSumo } from "@/hooks/useSumo";
import { Toaster } from "sonner";

export default function Home() {
  const { isLoggedIn } = useSumo();

  return (
    <>
      {isLoggedIn ? <DashboardView /> : <LoginView />}
      <Toaster position="bottom-center" richColors />
    </>
  );
}
