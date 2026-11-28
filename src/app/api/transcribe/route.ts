import { languageSchema } from "@/lib/schemas";
import { config } from "@/server/config";
import { AppError } from "@/server/errors";
import { boundedBody, handler, sameOrigin, spendProviderRequest } from "@/server/http";
import { SarvamSpeech } from "@/server/providers";

export const runtime = "nodejs";
const extensions = new Map([
  ["audio/webm","webm"],["audio/mp4","m4a"],["audio/ogg","ogg"],["audio/wav","wav"],["audio/mpeg","mp3"],
  ["audio/x-wav","wav"],["audio/aac","aac"],["audio/opus","opus"],["audio/x-m4a","m4a"]
]);

export function POST(request: Request) {
  return handler(async () => {
    sameOrigin(request);
    const settings = config();
    if (settings.mode !== "live") throw new AppError("Demo mode uses labelled sample turns instead of microphone audio.", 409);
    if (request.headers.get("x-recording-consent") !== "yes") throw new AppError("Recording consent is required.", 403);
    const language = languageSchema.parse(request.headers.get("x-voice-language"));
    const type = request.headers.get("content-type")?.split(";")[0].trim() ?? "";
    const extension = extensions.get(type);
    if (!extension) throw new AppError("This audio format is unsupported. Try Chrome, Edge, Safari or Firefox with MediaRecorder support.", 415);
    const audio = await boundedBody(request, settings.maxBytes);
    if (!audio.length) throw new AppError("The recording is empty. Try recording again.");
    spendProviderRequest(settings);
    const speech = new SarvamSpeech(settings);
    return { transcript: await speech.transcribe(new File([new Uint8Array(audio)], `turn.${extension}`, { type }), language) };
  });
}
