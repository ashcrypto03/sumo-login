import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function shortenAddress(address: string, front = 6, back = 4) {
  if (!address) return "";
  if (address.length <= front + back + 3) return address;
  return `${address.slice(0, front)}…${address.slice(-back)}`;
}

export function normalizeHex(value?: string | null) {
  return (value || "").toLowerCase();
}

export function formatBlockDelta(delta?: number | null) {
  if (delta === null || delta === undefined) return "—";
  if (delta <= 0) return "expired";
  if (delta === 1) return "1 block";
  return `${delta} blocks`;
}

export function formatNumber(value?: number | null) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatTokenAmount(value: bigint, decimals = 18, precision = 4) {
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = value % base;
  if (precision <= 0) return whole.toString();
  const fractionStr = fraction.toString().padStart(decimals, "0").slice(0, precision);
  const trimmed = fractionStr.replace(/0+$/, "");
  return trimmed.length > 0 ? `${whole}.${trimmed}` : whole.toString();
}
