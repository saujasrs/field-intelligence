"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { post } from "@/lib/client";
import type { Language } from "@/lib/schemas";

export function usePlayback(mode: "demo" | "live") {
  const [playing, setPlaying] = useState(false);
  const [provider, setProvider] = useState("");
  const [playbackNotice, setPlaybackNotice] = useState("");
  const sequence = useRef(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);

  const cancel = useCallback(() => {
    sequence.current++;
    if (audio.current) {
      audio.current.pause();
      audio.current.removeAttribute("src");
      audio.current = null;
    }
    if (speech.current) {
      window.speechSynthesis?.cancel();
      speech.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  const stop = useCallback(() => {
    cancel();
    setPlaying(false);
  }, [cancel]);

  const play = useCallback(async (text: string, language: Language) => {
    cancel();
    const version = sequence.current;
    setPlaying(true);
    setProvider("");
    setPlaybackNotice("");
    const finish = () => {
      if (sequence.current !== version) return;
      speech.current = null;
      setPlaying(false);
    };
    if (mode === "live") {
      try {
        const { audio: source } = await post<{ audio: string }>("/api/speak", { text: text.slice(0,2500), language });
        if (version !== sequence.current) return;
        const element = new Audio(`data:audio/mpeg;base64,${source}`);
        audio.current = element;
        element.onended = finish;
        element.onerror = () => { if (version === sequence.current) setPlaybackNotice("Audio playback failed. Use Replay or continue with the text."); finish(); };
        await element.play();
        if (version === sequence.current) setProvider("Sarvam playback");
        return;
      } catch {
        if (version !== sequence.current) return;
        setPlaybackNotice("Sarvam audio is unavailable. Trying browser speech. You can use Replay or read the response.");
      }
    }
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      setPlaybackNotice("Speech playback is unavailable in this browser. The response is available as text.");
      finish();
      return;
    }
    const lang = language === "hinglish" ? "hi-IN" : language;
    const voice = window.speechSynthesis.getVoices().find(item => item.lang.toLowerCase().startsWith(lang.slice(0,2)));
    if (mode === "live" && !voice && !lang.startsWith("en")) {
      setPlaybackNotice("Sarvam audio is unavailable and this browser has no installed voice for the selected language.");
      finish();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    if (voice) utterance.voice = voice;
    utterance.onend = finish;
    utterance.onerror = () => { if (sequence.current === version) setPlaybackNotice("Browser speech is unavailable. Use the displayed text or try Replay."); finish(); };
    speech.current = utterance;
    setProvider(mode === "demo" ? "Browser speech · demo" : "Browser speech fallback");
    window.speechSynthesis.speak(utterance);
  }, [cancel, mode]);

  return { playing, provider, playbackNotice, play, stop };
}
