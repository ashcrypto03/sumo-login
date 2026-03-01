import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SUMO | ZK Social Login",
  description: "Zero-knowledge social login for Starknet smart accounts",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
