import { z } from "zod";
import { dialogueSchema, intelligenceSchema, transcriptSchema, type Language } from "@/lib/schemas";
import type { RuntimeConfig } from "./config";
import { AppError } from "./errors";
import { dialoguePrompt } from "./prompts/dialogue";
import { intelligencePrompt } from "./prompts/intelligence";

export interface SpeechRecognition {
  transcribe(file: File, language: Language): Promise<string>;
}
export interface SpeechSynthesis {
  synthesize(text: string, language: Language): Promise<string>;
}
export interface Reasoning {
  dialogue(input: unknown): Promise<z.infer<typeof dialogueSchema>>;
  intelligence(input: unknown): Promise<z.infer<typeof intelligenceSchema>>;
}

const modelOutput = z.object({
  status: z.literal("completed"),
  output: z.array(z.object({ content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional() }))
});
const speechOutput = z.object({ audios: z.array(z.string().min(32).regex(/^[A-Za-z0-9+/]+={0,2}$/)).min(1) });
type Fetch = typeof fetch;

function requireKey(key: string, name: string) {
  if (!key) throw new AppError(`${name} credentials are missing. Configure the server key or use demo mode.`, 503, "missing_credentials");
}

async function providerJson(fetcher: Fetch, url: string, options: RequestInit, timeout: number, service: string) {
  try {
    const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(timeout), cache: "no-store" });
    if (!response.ok) throw new AppError(`${service} returned HTTP ${response.status}. Try again or continue with the transcript where available.`, 502, "provider_error");
    try {
      return await response.json();
    } catch {
      throw new AppError(`${service} returned an unreadable response. Try again.`, 502, "invalid_provider_response");
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(`${service} is unavailable. Check the connection and retry.`, 502, "provider_unavailable");
  }
}

function validated<T>(schema: z.ZodType<T>, value: unknown, service: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(`${service} did not return a usable result. Try again.`, 502, "invalid_provider_response");
  return result.data;
}

export class OpenAIReasoning implements Reasoning {
  constructor(private readonly settings: RuntimeConfig, private readonly fetcher: Fetch = fetch) {}

  private async generate<T>(name: string, schema: z.ZodType<T>, instructions: string, input: unknown, maxTokens: number) {
    requireKey(this.settings.openaiKey, "OpenAI");
    const definition = z.toJSONSchema(schema, { target: "draft-7" });
    delete definition.$schema;
    const payload = await providerJson(this.fetcher, "https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.settings.openaiKey}` },
      body: JSON.stringify({
        model: this.settings.openaiModel, store: false, instructions,
        input: JSON.stringify(input), max_output_tokens: maxTokens,
        text: { format: { type: "json_schema", name, strict: true, schema: definition } }
      })
    }, this.settings.timeout, "OpenAI");
    const completed = validated(modelOutput, payload, "OpenAI");
    const result = completed.output.flatMap(item => item.content ?? []).find(item => item.type === "output_text")?.text;
    let parsed: unknown;
    try { parsed = JSON.parse(result ?? ""); }
    catch { throw new AppError("OpenAI did not return usable structured data. Try again.", 502, "invalid_provider_response"); }
    return validated(schema, parsed, "OpenAI");
  }

  dialogue(input: unknown) { return this.generate("commercial_debrief", dialogueSchema, dialoguePrompt, input, 1600); }
  intelligence(input: unknown) { return this.generate("commercial_intelligence", intelligenceSchema, intelligencePrompt, input, 3800); }
}

export class SarvamSpeech implements SpeechRecognition, SpeechSynthesis {
  constructor(private readonly settings: RuntimeConfig, private readonly fetcher: Fetch = fetch) {}

  async transcribe(file: File, language: Language) {
    requireKey(this.settings.sarvamKey, "Sarvam");
    const data = new FormData();
    data.set("file", file);
    data.set("model", this.settings.sttModel);
    data.set("language_code", language === "hinglish" ? "hi-IN" : language);
    data.set("mode", language === "hinglish" ? "codemix" : "transcribe");
    const body = await providerJson(this.fetcher, "https://api.sarvam.ai/speech-to-text", {
      method: "POST", headers: { "api-subscription-key": this.settings.sarvamKey }, body: data
    }, this.settings.timeout, "Sarvam transcription");
    return validated(z.object({ transcript: transcriptSchema }), body, "Sarvam transcription").transcript;
  }

  async synthesize(text: string, language: Language) {
    requireKey(this.settings.sarvamKey, "Sarvam");
    const body = await providerJson(this.fetcher, "https://api.sarvam.ai/text-to-speech", {
      method: "POST", headers: { "Content-Type": "application/json", "api-subscription-key": this.settings.sarvamKey },
      body: JSON.stringify({
        text, language_code: language === "hinglish" ? "hi-IN" : language, model: this.settings.ttsModel,
        speaker: this.settings.ttsSpeaker, output_audio_codec: "mp3"
      })
    }, this.settings.timeout, "Sarvam speech synthesis");
    return validated(speechOutput, body, "Sarvam speech synthesis").audios[0];
  }
}
