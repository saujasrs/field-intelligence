import type { PublicConfig } from "@/server/config";
import type { Snapshot } from "@/server/repository";

export type Workspace = Snapshot & { settings: PublicConfig };

export class ClientError extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init });
  const body = await response.json();
  if (!response.ok) throw new ClientError(body.error || "The request failed. Try again.", body.code ?? "request_failed");
  return body as T;
}

export function post<T>(path: string, body: unknown) {
  return api<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export const dateLabel = (date: string | null, options?: Intl.DateTimeFormatOptions) => date
  ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", ...options }).format(new Date(date))
  : "Date open";
export const currency = (value: number | null) => value === null ? "Not specified" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
export const initials = (name: string) => name.split(" ").map(word => word[0]).slice(0,2).join("").toUpperCase();
