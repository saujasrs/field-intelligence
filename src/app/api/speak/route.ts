import { z } from "zod";
import { languageSchema } from "@/lib/schemas";
import { config } from "@/server/config";
import { AppError } from "@/server/errors";
import { handler, readJson, spendProviderRequest } from "@/server/http";
import { SarvamSpeech } from "@/server/providers";

export const runtime = "nodejs";
const input = z.strictObject({ text: z.string().trim().min(1).max(2500), language: languageSchema });

export function POST(request: Request) {
  return handler(async () => {
    const settings = config();
    if (settings.mode !== "live") throw new AppError("Demo playback uses browser speech.", 409);
    const { text, language } = input.parse(await readJson(request));
    spendProviderRequest(settings);
    return { audio: await new SarvamSpeech(settings).synthesize(text, language), provider: "Sarvam" };
  });
}
