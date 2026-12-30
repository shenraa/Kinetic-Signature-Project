import { getLanguageMeta } from "@/lib/kinesign/i18n/i18n";
import type { LangPref } from "@/lib/kinesign/types";

const REGIONAL_FALLBACKS: Record<string, string[]> = {
  ms: ["ms-BN", "ms-MY", "id-ID", "ms"],
  bsl: ["ms-BN", "ms-MY", "id-ID", "en-GB", "en-US"],
  id: ["id-ID", "ms-MY", "id"],
  ar: ["ar-SA", "ar-AE", "ar-EG", "ar"],
  ko: ["ko-KR", "ko"],
  ja: ["ja-JP", "ja"],
  zh: ["zh-CN", "zh-TW", "zh-HK", "zh"],
  hi: ["hi-IN", "hi"],
  th: ["th-TH", "th"],
  vi: ["vi-VN", "vi"],
  tl: ["fil-PH", "tl-PH", "en-PH"],
  fil: ["fil-PH", "tl-PH", "en-PH"],
  ta: ["ta-IN", "ta-SG", "ta-MY", "ta"],
  bn: ["bn-BD", "bn-IN", "bn"],
  ur: ["ur-PK", "ur-IN", "ur"],
  es: ["es-ES", "es-MX", "es-US", "es"],
  fr: ["fr-FR", "fr-CA", "fr"],
  de: ["de-DE", "de"],
  it: ["it-IT", "it"],
  pt: ["pt-BR", "pt-PT", "pt"],
  ru: ["ru-RU", "ru"],
  tr: ["tr-TR", "tr"],
  en: ["en-GB", "en-US", "en-AU", "en"],
};

let cachedVoices: SpeechSynthesisVoice[] = [];
let speakTimer: ReturnType<typeof setTimeout> | null = null;

function refreshVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const list = window.speechSynthesis.getVoices();
  if (list && list.length > 0) {
    cachedVoices = list;
  }
  return cachedVoices;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
}

function pickBestVoice(targetLang: string, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  if (!voices.length) return undefined;
  const clean = targetLang.trim().replace("_", "-");
  const base = clean.split("-")[0].toLowerCase();
  const candidates = Array.from(
    new Set([clean, ...(REGIONAL_FALLBACKS[base] ?? []), base, "en-GB", "en-US"]),
  );

  for (const tag of candidates) {
    const low = tag.toLowerCase();
    const match =
      voices.find((v) => v.lang.toLowerCase() === low) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(low + "-")) ??
      voices.find((v) => v.lang.toLowerCase().split("-")[0] === low.split("-")[0]);
    if (match) return match;
  }
  return voices.find((v) => v.default) ?? voices[0];
}

/**
 * Speak text aloud using the browser's Web Speech API in the active locale.
 * Resolves installed OS voices with regional fallbacks and avoids WebView2 cancel() race drops.
 */
export function speak(text: string, langOrBm: boolean | LangPref, rate = 0.92): boolean {
  const cleanText = String(text ?? "").trim();
  if (!cleanText || typeof window === "undefined" || !("speechSynthesis" in window)) return false;

  const targetLang =
    typeof langOrBm === "boolean"
      ? langOrBm
        ? "ms-BN"
        : "en-GB"
      : getLanguageMeta(langOrBm).speechLang;

  const safeRate = Math.min(1.5, Math.max(0.75, rate));
  const synth = window.speechSynthesis;

  if (speakTimer !== null) {
    clearTimeout(speakTimer);
    speakTimer = null;
  }

  try {
    synth.cancel();
    if (synth.paused) synth.resume();
  } catch {
    // Ignore WebView2 state quirks before fresh utterance
  }

  // Defer 25ms after cancel() so Chromium/Tauri WebView2 does not drop the new utterance
  speakTimer = setTimeout(() => {
    speakTimer = null;
    try {
      const voices = refreshVoices();
      const matchedVoice = pickBestVoice(targetLang, voices);

      const u = new SpeechSynthesisUtterance(cleanText);
      u.lang = matchedVoice?.lang || targetLang || "en-GB";
      if (matchedVoice) u.voice = matchedVoice;
      u.rate = safeRate;
      u.pitch = 1.0;
      u.volume = 1.0;

      if (synth.paused) synth.resume();
      synth.speak(u);
    } catch {
      // Fallback: bare utterance if voice assignment fails
      try {
        const fallbackUtter = new SpeechSynthesisUtterance(cleanText);
        fallbackUtter.lang = "en-US";
        fallbackUtter.rate = safeRate;
        synth.speak(fallbackUtter);
      } catch {
        // Speech synthesis blocked
      }
    }
  }, 25);

  return true;
}