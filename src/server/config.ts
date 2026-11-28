export function config(env: Readonly<Record<string, string | undefined>> = process.env) {
  const limit = (key: string, fallback: number, min: number, max: number) => {
    const value = Number(env[key]);
    return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
  };
  return {
    mode: env.APP_MODE === "live" ? "live" as const : "demo" as const,
    openaiKey: env.OPENAI_API_KEY?.trim() || "",
    sarvamKey: env.SARVAM_API_KEY?.trim() || "",
    openaiModel: env.OPENAI_MODEL || "gpt-4.1-mini",
    sttModel: env.SARVAM_STT_MODEL || "saaras:v4",
    ttsModel: env.SARVAM_TTS_MODEL || "bulbul:v3",
    ttsSpeaker: env.SARVAM_TTS_SPEAKER || "shubh",
    maxSeconds: limit("VOICE_MAX_SECONDS", 28, 5, 29),
    maxBytes: limit("VOICE_MAX_BYTES", 4194304, 65536, 8388608),
    timeout: limit("PROVIDER_TIMEOUT_MS", 30000, 3000, 90000),
    providerBudget: limit("PROVIDER_REQUESTS_PER_MINUTE", 40, 5, 120)
  };
}
export type RuntimeConfig = ReturnType<typeof config>;
export function publicConfig(c: RuntimeConfig) {
  return { mode: c.mode, maxSeconds: c.maxSeconds, maxBytes: c.maxBytes, speechAvailable: Boolean(c.sarvamKey), reasoningAvailable: Boolean(c.openaiKey) };
}
export type PublicConfig = ReturnType<typeof publicConfig>;

