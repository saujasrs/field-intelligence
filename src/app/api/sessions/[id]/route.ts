import { z } from "zod";
import { actionSchema } from "@/lib/schemas";
import { config } from "@/server/config";
import { actOnDebrief } from "@/server/debrief";
import { handler, readJson, spendProviderRequest } from "@/server/http";
import { session } from "@/server/repository";
import { store } from "@/server/store";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

export function GET(_request: Request, context: Params) {
  return handler(async () => session(store(), z.uuid().parse((await context.params).id)));
}
export function POST(request: Request, context: Params) {
  return handler(async () => {
    const input = actionSchema.parse(await readJson(request));
    const id = z.uuid().parse((await context.params).id);
    const settings = config();
    const current = session(store(), id);
    if (settings.mode === "live" && current.state !== "saved") spendProviderRequest(settings);
    return actOnDebrief(store(), settings, id, input);
  });
}
