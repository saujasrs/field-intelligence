import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./errors";
import type { RuntimeConfig } from "./config";

export function json<T>(body: T, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handler(work: () => unknown | Promise<unknown>) {
  try {
    return json(await work());
  } catch (error) {
    if (error instanceof AppError) return json({ error: error.message, code: error.code }, error.status);
    if (error instanceof ZodError) return json({ error: "The request or structured response was invalid. Review it and try again.", code: "validation_error" }, 422);
    console.error("Field Intelligence request failed", error);
    return json({ error: "The workspace operation failed. Retry after checking the server.", code: "server_error" }, 500);
  }
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (origin && new URL(origin).host !== host) throw new AppError("This request must come from the app.", 403);
}

export async function boundedBody(request: Request, max: number) {
  if ((Number(request.headers.get("content-length")) || 0) > max) throw new AppError("This upload exceeds the configured size limit.", 413);
  if (!request.body) throw new AppError("The request is empty.");
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new AppError("This upload exceeds the configured size limit.", 413);
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(parts, size);
}

export async function readJson(request: Request): Promise<unknown> {
  sameOrigin(request);
  const body = await boundedBody(request, 32768);
  try { return JSON.parse(body.toString("utf8")); }
  catch { throw new AppError("Send a valid JSON request."); }
}

const budget = globalThis as typeof globalThis & { fieldProviderBudget?: { start: number; count: number } };
export function spendProviderRequest(settings: RuntimeConfig) {
  const time = Date.now();
  if (!budget.fieldProviderBudget || time - budget.fieldProviderBudget.start >= 60000) {
    budget.fieldProviderBudget = { start: time, count: 0 };
  }
  if (budget.fieldProviderBudget.count >= settings.providerBudget) {
    throw new AppError("The workspace reached its provider request limit. Retry in a minute.", 429);
  }
  budget.fieldProviderBudget.count++;
}
