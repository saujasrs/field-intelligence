import { createSessionSchema } from "@/lib/schemas";
import { config } from "@/server/config";
import { beginDebrief } from "@/server/debrief";
import { handler, readJson } from "@/server/http";
import { store } from "@/server/store";

export const runtime = "nodejs";
export function POST(request: Request) {
  return handler(async () => beginDebrief(store(), config(), createSessionSchema.parse(await readJson(request))));
}
