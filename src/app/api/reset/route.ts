import { z } from "zod";
import { config } from "@/server/config";
import { AppError } from "@/server/errors";
import { handler, readJson } from "@/server/http";
import { seed } from "@/server/seed";
import { store } from "@/server/store";

export const runtime = "nodejs";
export function POST(request: Request) {
  return handler(async () => {
    if (config().mode !== "demo") throw new AppError("Reset is available only in demo mode.", 403);
    z.strictObject({ confirm: z.literal(true) }).parse(await readJson(request));
    seed(store(), true);
    return { reset: true };
  });
}
