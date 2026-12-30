const LANG_TO_BCP47: Record<string, string[]> = {
  ms: ["ms-BN", "ms-MY", "id-ID", "ms"],
  zlm: ["ms-BN", "ms-MY", "id-ID", "ms"],
  bsl: ["ms-BN", "ms-MY", "en-GB", "en-US"],
  id: ["id-ID", "ms-MY", "id"],
  ind: ["id-ID", "ms-MY", "id"],
  ar: ["ar-SA", "ar-AE", "ar-EG", "ar"],
  ara: ["ar-SA", "ar-AE", "ar-EG", "ar"],
  ko: ["ko-KR", "ko"],
  kor: ["ko-KR", "ko"],
  ja: ["ja-JP", "ja"],
  jpn: ["ja-JP", "ja"],
  zh: ["zh-CN", "zh-TW", "zh-HK", "zh"],
  cmn: ["zh-CN", "zh-TW", "zh-HK", "zh"],
  hi: ["hi-IN", "hi"],
  hin: ["hi-IN", "hi"],
  th: ["th-TH", "th"],
  tha: ["th-TH", "th"],
  vi: ["vi-VN", "vi"],
  vie: ["vi-VN", "vi"],
  tl: ["fil-PH", "tl-PH", "en-PH"],
  tgl: ["fil-PH", "tl-PH", "en-PH"],
  ta: ["ta-IN", "ta-SG", "ta-MY", "ta"],
  tam: ["ta-IN", "ta-SG", "ta-MY", "ta"],
  bn: ["bn-BD", "bn-IN", "bn"],
  ben: ["bn-BD", "bn-IN", "bn"],
  ur: ["ur-PK", "ur-IN", "ur"],
  urd: ["ur-PK", "ur-IN", "ur"],
  es: ["es-ES", "es-MX", "es-US", "es"],
  spa: ["es-ES", "es-MX", "es-US", "es"],
  fr: ["fr-FR", "fr-CA", "fr"],
  fra: ["fr-FR", "fr-CA", "fr"],
  de: ["de-DE", "de"],
  deu: ["de-DE", "de"],
  it: ["it-IT", "it"],
  ita: ["it-IT", "it"],
  pt: ["pt-BR", "pt-PT", "pt"],
  por: ["pt-BR", "pt-PT", "pt"],
  ru: ["ru-RU", "ru"],
  rus: ["ru-RU", "ru"],
  tr: ["tr-TR", "tr"],
  tur: ["tr-TR", "tr"],
  en: ["en-GB", "en-US", "en-AU", "en"],
  eng: ["en-GB", "en-US", "en-AU", "en"],
};

export function normalizeLangCandidates(rawLang?: string): string[] {
  const clean = String(rawLang || "en").trim().replace("_", "-");
  const base = clean.split("-")[0].toLowerCase();
  const mapped = LANG_TO_BCP47[base] ?? [];
  return Array.from(new Set([clean, ...mapped, base, "en-US"]));
}

export async function speakWithNativeFallback(
  text: string,
  lang?: string,
  rate = 0.96,
): Promise<boolean> {
  const cleanText = String(text || "").trim();
  if (!cleanText || typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    let voices = synth.getVoices();
    if (!voices || voices.length === 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 250);
        synth.onvoiceschanged = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      voices = synth.getVoices();
    }

    const candidates = normalizeLangCandidates(lang);
    let chosenVoice: SpeechSynthesisVoice | undefined;
    for (const tag of candidates) {
      const lowerTag = tag.toLowerCase();
      chosenVoice =
        voices.find((v) => v.lang.toLowerCase() === lowerTag) ??
        voices.find((v) => v.lang.toLowerCase().startsWith(lowerTag + "-")) ??
        voices.find((v) => v.lang.toLowerCase().split("-")[0] === lowerTag.split("-")[0]);
      if (chosenVoice) break;
    }

    return await new Promise<boolean>((resolve) => {
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = chosenVoice?.lang ?? candidates[0] ?? "en-US";
      if (chosenVoice) utter.voice = chosenVoice;
      utter.rate = rate;
      utter.pitch = 1.0;
      utter.volume = 1.0;

      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      utter.onend = () => done(true);
      utter.onerror = () => done(false);
      setTimeout(() => done(true), Math.max(2500, cleanText.length * 140));

      synth.speak(utter);
    });
  } catch {
    return false;
  }
}