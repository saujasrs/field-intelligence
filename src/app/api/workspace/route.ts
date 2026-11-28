import { config, publicConfig } from "@/server/config";
import { handler } from "@/server/http";
import { snapshot } from "@/server/repository";
import { store } from "@/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return handler(() => ({ ...snapshot(store()), settings: publicConfig(config()) }));
}
