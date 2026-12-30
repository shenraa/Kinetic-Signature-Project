import { speakWithNativeFallback } from "./nativeSpeechFallback";
import type { KokoroTTS as KokoroTTSInstance } from "kokoro-js";

import { speak as speakBrowser } from "./speech";
import type { LangPref } from "./types";

export const KOKORO_MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

export const KOKORO_VOICES = [
  { id: "af_heart", label: "Heart", meta: "US Female" },
  { id: "am_michael", label: "Michael", meta: "US Male" },
] as const;

export type KokoroVoiceId = (typeof KOKORO_VOICES)[number]["id"];
export const DEFAULT_KOKORO_VOICE: KokoroVoiceId = "af_heart";

export type TtsModelStatus = "idle" | "loading" | "ready" | "error";
export type TtsBackend = "webgpu" | "wasm" | null;

export interface TtsStatusSnapshot {
  status: TtsModelStatus;
  progress: number | null;
  error: string | null;
  isGenerating: boolean;
  backend: TtsBackend;
}

export interface SpeakTextOptions {
  lang: LangPref | "ms";
  voice?: KokoroVoiceId;
  speed?: number;
}

export interface SpeakTextResult {
  ok: boolean;
  engine: "kokoro" | "browser" | "none";
  error?: string;
}

const KOKORO_SUPPORTED_LANGS = new Set<string>(["en", "zh", "ja"]);

const KOKORO_LANGS = new Set(["en", "hi", "ja", "zh", "es", "fr", "it", "pt"]);

export function isKokoroSupported(lang?: string | null): boolean {
  if (!lang) return true;
  return KOKORO_LANGS.has(lang.trim().toLowerCase());
}

let snapshot: TtsStatusSnapshot = {
  status: "idle",
  progress: null,
  error: null,
  isGenerating: false,
  backend: null,
};

interface PhonemizerModule {
  phonemize: (text: string, lang?: string) => Promise<string[]>;
}

interface WebGpuNavigator extends Navigator {
  gpu?: {
    requestAdapter: () => Promise<unknown | null>;
  };
}

const PHONEMIZER_URL = "/vendor/phonemizer.js";
const PUNCTUATION_SPLIT_RE =
  /(\s*[;:,.!?¡¿—…"«»“”(){}[\]]+\s*)+/g;

const audioCache = new Map<string, Blob>();
const AUDIO_CACHE_NAME = "kinesign-tts-audio-v2";
const warmQueue = new Map<
  string,
  { text: string; voice: KokoroVoiceId; speed: number }
>();
let warmWorkerRunning = false;

function makeAudioCacheKey(
  voice: KokoroVoiceId,
  speed: number,
  text: string,
): string {
  return `${voice}_${speed.toFixed(2)}_${text.trim()}`;
}

function makeAudioCacheRequest(key: string): Request | null {
  if (typeof window === "undefined") return null;
  return new Request(
    `${window.location.origin}/__kinesign_tts_audio__/${encodeURIComponent(key)}`,
  );
}

async function getCachedAudio(key: string): Promise<Blob | null> {
  const memoryBlob = audioCache.get(key);
  if (memoryBlob) return memoryBlob;
  if (typeof window === "undefined" || !("caches" in window)) return null;

  try {
    const request = makeAudioCacheRequest(key);
    if (!request) return null;
    const cache = await window.caches.open(AUDIO_CACHE_NAME);
    const response = await cache.match(request);
    if (!response) return null;
    const blob = await response.blob();
    audioCache.set(key, blob);
    return blob;
  } catch {
    return null;
  }
}

async function storeCachedAudio(key: string, blob: Blob): Promise<void> {
  audioCache.set(key, blob);
  if (typeof window === "undefined" || !("caches" in window)) return;

  try {
    const request = makeAudioCacheRequest(key);
    if (!request) return;
    const cache = await window.caches.open(AUDIO_CACHE_NAME);
    await cache.put(
      request,
      new Response(blob, {
        headers: { "Content-Type": blob.type || "audio/wav" },
      }),
    );
  } catch {
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function runWarmQueue(): Promise<void> {
  if (warmWorkerRunning || typeof window === "undefined") return;
  warmWorkerRunning = true;

  try {
    const tts = await ensureKokoro();
    while (warmQueue.size > 0) {
      while (snapshot.isGenerating) await sleep(150);
      const next = warmQueue.entries().next().value as
        | [string, { text: string; voice: KokoroVoiceId; speed: number }]
        | undefined;
      if (!next) break;
      const [cacheKey, item] = next;
      warmQueue.delete(cacheKey);
      if (await getCachedAudio(cacheKey)) continue;
      if (snapshot.isGenerating) {
        warmQueue.set(cacheKey, item);
        continue;
      }

      try {
        const voicePrefix = tts._validate_voice(item.voice);
        const phonemes = await phonemizeForKokoro(item.text, voicePrefix);
        if (snapshot.isGenerating) {
          warmQueue.set(cacheKey, item);
          continue;
        }
        const { input_ids } = tts.tokenizer(phonemes, { truncation: true });
        const audio = await tts.generate_from_ids(input_ids, {
          voice: item.voice,
          speed: item.speed,
        });
        await storeCachedAudio(cacheKey, audio.toBlob());
      } catch {
      }
      await sleep(80);
    }
  } catch {
    warmQueue.clear();
  } finally {
    warmWorkerRunning = false;
    if (warmQueue.size > 0 && !snapshot.isGenerating) {
      void sleep(150).then(() => runWarmQueue());
    }
  }
}

export function warmTtsPhrases(
  phrases: string[],
  opts: { voice?: KokoroVoiceId; speed?: number } = {},
): void {
  if (typeof window === "undefined") return;
  const voice = KOKORO_VOICES.some((item) => item.id === opts.voice)
    ? (opts.voice as KokoroVoiceId)
    : DEFAULT_KOKORO_VOICE;
  const speed =
    Math.round(Math.min(1.5, Math.max(0.75, opts.speed ?? 1)) * 100) / 100;

  for (const rawText of phrases) {
    const text = rawText.trim();
    if (!text) continue;
    const cacheKey = makeAudioCacheKey(voice, speed, text);
    if (!audioCache.has(cacheKey)) {
      warmQueue.set(cacheKey, { text, voice, speed });
    }
  }
  if (warmQueue.size > 0) void runWarmQueue();
}

let instance: KokoroTTSInstance | null = null;
let loadPromise: Promise<KokoroTTSInstance> | null = null;
let wasmFallbackPromise: Promise<KokoroTTSInstance> | null = null;
let phonemizerPromise: Promise<PhonemizerModule> | null = null;
let currentAudio: HTMLAudioElement | null = null;
let currentAudioUrl: string | null = null;
let requestSeq = 0;

const listeners = new Set<(snap: TtsStatusSnapshot) => void>();

function patchSnapshot(partial: Partial<TtsStatusSnapshot>) {
  snapshot = { ...snapshot, ...partial };
  listeners.forEach((fn) => fn(snapshot));
}

function formatError(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err.trim()) return err.trim();
  return String(err);
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

async function hasWebGpu(): Promise<boolean> {
  if (typeof navigator === "undefined") return false;

  const gpu = (navigator as WebGpuNavigator).gpu;

  if (!gpu || typeof gpu.requestAdapter !== "function") return false;

  try {
    const adapter = await gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

function ensurePhonemizer(): Promise<PhonemizerModule> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("Phonemizer requires a browser environment."),
    );
  }

  if (!phonemizerPromise) {
    phonemizerPromise = (async () => {
      const response = await fetch(PHONEMIZER_URL);

      if (!response.ok) {
        throw new Error(
          `Failed to load phonemizer (${response.status}).`,
        );
      }

      const contentType = response.headers.get("content-type") ?? "";

      if (contentType.includes("text/html")) {
        throw new Error(
          "Phonemizer asset returned HTML instead of JavaScript.",
        );
      }

      const source = await response.text();
      const blobUrl = URL.createObjectURL(
        new Blob([source], { type: "text/javascript" }),
      );

      try {
        return (await import(
          /* @vite-ignore */ blobUrl
        )) as PhonemizerModule;
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    })().catch((err: unknown) => {
      phonemizerPromise = null;
      throw err;
    });
  }

  return phonemizerPromise;
}

function normalizeTimeOrYear(match: string): string {
  if (match.includes(".")) return match;

  if (match.includes(":")) {
    const [rawH, rawM] = match.split(":");
    const h = Number(rawH);
    const m = Number(rawM);

    if (m === 0) return `${h} o'clock`;
    return m < 10 ? `${h} oh ${m}` : `${h} ${m}`;
  }

  const year = parseInt(match.slice(0, 4), 10);

  if (year < 1100 || year % 1000 < 10) return match;

  const left = match.slice(0, 2);
  const right = parseInt(match.slice(2, 4), 10);
  const suffix = match.endsWith("s") ? "s" : "";

  if (year % 1000 >= 100 && year % 1000 <= 999) {
    if (right === 0) return `${left} hundred${suffix}`;
    if (right < 10) return `${left} oh ${right}${suffix}`;
  }

  return `${left} ${right}${suffix}`;
}

function normalizeCurrency(match: string): string {
  const unit = match[0] === "$" ? "dollar" : "pound";
  const body = match.slice(1);

  if (Number.isNaN(Number(body))) {
    return `${body} ${unit}s`;
  }

  if (!match.includes(".")) {
    return `${body} ${unit}${body === "1" ? "" : "s"}`;
  }

  const [dollars = "0", rawCents = "0"] = body.split(".");
  const cents = parseInt(rawCents.padEnd(2, "0"), 10);

  const subUnit =
    match[0] === "$"
      ? cents === 1
        ? "cent"
        : "cents"
      : cents === 1
        ? "penny"
        : "pence";

  return `${dollars} ${unit}${dollars === "1" ? "" : "s"} and ${cents} ${subUnit}`;
}

function normalizeTextForKokoro(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/«/g, "“")
    .replace(/»/g, "”")
    .replace(/[“”]/g, '"')
    .replace(/\(/g, "«")
    .replace(/\)/g, "»")
    .replace(/、/g, ", ")
    .replace(/。/g, ". ")
    .replace(/！/g, "! ")
    .replace(/，/g, ", ")
    .replace(/：/g, ": ")
    .replace(/；/g, "; ")
    .replace(/？/g, "? ")
    .replace(/[^\S \n]/g, " ")
    .replace(/  +/g, " ")
    .replace(/(?<=\n) +(?=\n)/g, "")
    .replace(/\bD[Rr]\.(?= [A-Z])/g, "Doctor")
    .replace(/\b(?:Mr\.|MR\.(?= [A-Z]))/g, "Mister")
    .replace(/\b(?:Ms\.|MS\.(?= [A-Z]))/g, "Miss")
    .replace(/\b(?:Mrs\.|MRS\.(?= [A-Z]))/g, "Mrs")
    .replace(/\betc\.(?! [A-Z])/gi, "etc")
    .replace(/\b(y)eah?\b/gi, "$1e'a")
    .replace(
      /\d*\.\d+|\b\d{4}s?\b|(?<!:)\b(?:[1-9]|1[0-2]):[0-5]\d\b(?!:)/g,
      normalizeTimeOrYear,
    )
    .replace(/(?<=\d),(?=\d)/g, "")
    .replace(
      /[$£]\d+(?:\.\d+)?(?: hundred| thousand| (?:[bm]|tr)illion)*\b|[$£]\d+\.\d\d?\b/gi,
      normalizeCurrency,
    )
    .replace(/\d*\.\d+/g, (m) => {
      const [whole = "", frac = ""] = m.split(".");
      return `${whole} point ${frac.split("").join(" ")}`;
    })
    .replace(/(?<=\d)-(?=\d)/g, " to ")
    .replace(/(?<=\d)S/g, " S")
    .replace(/(?<=[BCDFGHJ-NP-TV-Z])'?s\b/g, "'S")
    .replace(/(?<=X')S\b/g, "s")
    .replace(/(?:[A-Za-z]\.){2,} [a-z]/g, (m) =>
      m.replace(/\./g, "-"),
    )
    .replace(/(?<=[A-Z])\.(?=[A-Z])/gi, "-")
    .trim();
}

function splitPunctuation(
  text: string,
): Array<{ isPunct: boolean; text: string }> {
  const parts: Array<{ isPunct: boolean; text: string }> = [];
  let cursor = 0;

  for (const match of text.matchAll(PUNCTUATION_SPLIT_RE)) {
    const token = match[0];
    const index = match.index ?? 0;

    if (cursor < index) {
      parts.push({
        isPunct: false,
        text: text.slice(cursor, index),
      });
    }

    if (token.length > 0) {
      parts.push({ isPunct: true, text: token });
    }

    cursor = index + token.length;
  }

  if (cursor < text.length) {
    parts.push({
      isPunct: false,
      text: text.slice(cursor),
    });
  }

  return parts;
}

async function phonemizeForKokoro(
  text: string,
  voicePrefix: "a" | "b",
): Promise<string> {
  const { phonemize } = await ensurePhonemizer();
  const espeakLang = voicePrefix === "a" ? "en-us" : "en";
  const segments = splitPunctuation(normalizeTextForKokoro(text));

  const rendered = await Promise.all(
    segments.map(async ({ isPunct, text: seg }) =>
      isPunct ? seg : (await phonemize(seg, espeakLang)).join(" "),
    ),
  );

  let ipa = rendered
    .join("")
    .replace(/kəkˈoːɹoʊ/g, "kˈoʊkəɹoʊ")
    .replace(/kəkˈɔːɹəʊ/g, "kˈəʊkəɹəʊ")
    .replace(/ʲ/g, "j")
    .replace(/r/g, "ɹ")
    .replace(/x/g, "k")
    .replace(/ɬ/g, "l")
    .replace(/(?<=[a-zɹː])(?=hˈʌndɹɪd)/g, " ")
    .replace(/ z(?=[;:,.!?¡¿—…"«»“” ]|$)/g, "z");

  if (voicePrefix === "a") {
    ipa = ipa.replace(/(?<=nˈaɪn)ti(?!ː)/g, "di");
  }

  return ipa.trim();
}

export function getTtsSnapshot(): TtsStatusSnapshot {
  return snapshot;
}

export function getIsGenerating(): boolean {
  return snapshot.isGenerating;
}

export function subscribeTtsStatus(
  fn: (snap: TtsStatusSnapshot) => void,
): () => void {
  listeners.add(fn);
  fn(snapshot);

  return () => {
    listeners.delete(fn);
  };
}

function stopCurrentPlayback() {
  

  if (currentAudio) {
    const prev = currentAudio;
    currentAudio = null;
    prev.pause();
    prev.src = "";
  }

  if (currentAudioUrl) {
    const prevUrl = currentAudioUrl;
    currentAudioUrl = null;
    URL.revokeObjectURL(prevUrl);
  }
}

/**
 * Stop current Kokoro or browser speech and cancel pending playback.
 */
export function stopSpeech(): void {
  requestSeq++;
  stopCurrentPlayback();

  if (snapshot.isGenerating) {
    patchSnapshot({ isGenerating: false });
  }
}

async function playAudioBlob(
  blob: Blob,
  mine: number,
): Promise<boolean> {
  if (mine !== requestSeq) return false;

  const wavBlob = blob.type && blob.type.includes("audio") ? blob : new Blob([blob], { type: "audio/wav" });
  const url = URL.createObjectURL(wavBlob);
  const el = new Audio(url);
  el.volume = 1.0;

  currentAudio = el;
  currentAudioUrl = url;

  let revoked = false;
  const cleanup = () => {
    if (currentAudio === el) currentAudio = null;
    if (currentAudioUrl === url) currentAudioUrl = null;
    if (!revoked) {
      revoked = true;
      URL.revokeObjectURL(url);
    }
  };

  el.addEventListener("ended", cleanup, { once: true });
  el.addEventListener("error", cleanup, { once: true });

  try {
    await el.play();
    return true;
  } catch (err: unknown) {
    cleanup();
    if (mine !== requestSeq || isAbortError(err)) return false;
    throw err;
  }
}

async function loadWasmKokoro(
  onProgress: (info: unknown) => void,
): Promise<KokoroTTSInstance> {
  if (wasmFallbackPromise) return wasmFallbackPromise;

  wasmFallbackPromise = (async () => {
    const [, { KokoroTTS }] = await Promise.all([
      ensurePhonemizer(),
      import("kokoro-js"),
    ]);

    return KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
      dtype: "q4",
      device: "wasm",
      progress_callback: onProgress,
    });
  })()
    .then((model) => {
      instance = model;

      patchSnapshot({
        status: "ready",
        progress: 100,
        error: null,
        backend: "wasm",
      });

      return model;
    })
    .finally(() => {
      wasmFallbackPromise = null;
    });

  return wasmFallbackPromise;
}

/**
 * Lazily load and cache the singleton Kokoro neural TTS instance.
 * Uses q4 weights on WebGPU and WASM.
 */
export function ensureKokoro(): Promise<KokoroTTSInstance> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("Kokoro TTS requires a browser environment."),
    );
  }

  if (instance) return Promise.resolve(instance);
  if (loadPromise) return loadPromise;

  patchSnapshot({
    status: "loading",
    progress: 0,
    error: null,
  });

  const onProgress = (info: unknown) => {
    const progress =
      info &&
      typeof info === "object" &&
      "progress" in info &&
      typeof (info as { progress?: unknown }).progress === "number" &&
      Number.isFinite((info as { progress: number }).progress)
        ? Math.min(
            100,
            Math.max(
              0,
              Math.round(
                (info as { progress: number }).progress,
              ),
            ),
          )
        : snapshot.progress;

    patchSnapshot({
      status: "loading",
      progress,
      error: null,
    });
  };

  loadPromise = (async () => {
    const [, { KokoroTTS }, { env }] = await Promise.all([
      ensurePhonemizer(),
      import("kokoro-js"),
      import("@huggingface/transformers"),
    ]);

    env.localModelPath = "/models/";
    env.allowLocalModels = true;
    env.allowRemoteModels = true;
    if (typeof window !== "undefined" && env.backends?.onnx?.wasm) {
      env.backends.onnx.wasm.numThreads = 1;
    }

    const model = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
      dtype: "q4",
      device: "wasm",
      progress_callback: onProgress,
    });

    return { model, backend: "wasm" as const };
  })()
    .then(({ model, backend }) => {
      instance = model;

      patchSnapshot({
        status: "ready",
        progress: 100,
        error: null,
        backend,
      });

      return model;
    })
    .catch((err: unknown) => {
      loadPromise = null;

      const message = formatError(err);

      console.error("[KokoroTTS] Failed to load model:", err);

      patchSnapshot({
        status: "error",
        progress: null,
        error: message,
        backend: null,
      });

      throw err;
    });

  return loadPromise;
}

/**
 * Start loading Kokoro in the background without throwing.
 */
export function preloadKokoro(): void {
  if (typeof window === "undefined") return;
  if (instance || loadPromise) return;

  void ensureKokoro().catch(() => {
  });
}

/**
 * Unified speech output.
 *
 * Kokoro handles English, Chinese and Japanese.
 * Browser speech handles unsupported languages such as BM/MS, Arabic,
 * Indonesian and Tagalog.
 */

async function getStaticPresetBlob(voice: string, speed: number, text: string): Promise<Blob | null> {
  if (typeof window === "undefined" || Math.abs(speed - 1) > 0.01) return null;
  try {
    const data = new TextEncoder().encode(`${voice}:${text}`);
    const digest = await window.crypto.subtle.digest("SHA-1", data);
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
    const res = await fetch(`/audio/${hex}.wav`);
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!res.ok || ct.includes("text/html")) return null;
    const blob = await res.blob();
    return blob.size > 4096 ? blob : null;
  } catch {
    return null;
  }
}


const MMS_MODEL_BY_LANG: Record<string, string> = {
  bm: "Xenova/mms-tts-zlm",
  ms: "Xenova/mms-tts-zlm",
  id: "Xenova/mms-tts-ind",
  ar: "Xenova/mms-tts-ara",
  tl: "Xenova/mms-tts-tgl",
};

const mmsPipelines = new Map<string, Promise<unknown>>();

function encodeFloat32Wav(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

async function synthesizeMmsBlob(langCode: string, text: string, onProgress: (info: unknown) => void): Promise<Blob> {
  const modelId = MMS_MODEL_BY_LANG[langCode];
  if (!modelId) throw new Error(`Unsupported MMS language: ${langCode}`);
  let pipePromise = mmsPipelines.get(modelId);
  if (!pipePromise) {
    pipePromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.allowLocalModels = false;
      env.allowRemoteModels = true;
      if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;
      return pipeline("text-to-speech", modelId, { progress_callback: onProgress });
    })();
    mmsPipelines.set(modelId, pipePromise);
  }
  const synth = (await pipePromise) as (t: string) => Promise<{ audio: Float32Array; sampling_rate: number }>;
  const out = await synth(text);
  return encodeFloat32Wav(out.audio, out.sampling_rate || 16000);
}


async function tryPlayStaticPresetUrl(voice: string, speed: number, text: string, mine: number): Promise<boolean> {
  if (typeof window === "undefined" || Math.abs(speed - 1) > 0.01) return false;
  try {
    const data = new TextEncoder().encode(`${voice}:${text}`);
    const digest = await window.crypto.subtle.digest("SHA-1", data);
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
    const url = `/audio/${hex}.wav`;
    const el = new Audio(url);
    el.volume = 1.0;
    currentAudio = el;
    el.addEventListener("ended", () => { if (currentAudio === el) currentAudio = null; }, { once: true });
    await el.play();
    if (mine !== requestSeq) {
      el.pause();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function speakText(
  text: string,
  {
    lang: rawLang,
    signLang,
    voice = DEFAULT_KOKORO_VOICE,
    speed = 1,
  }: SpeakTextOptions,
): Promise<SpeakTextResult> {
  const clean = text.trim();

  if (!clean || typeof window === "undefined") {
    return { ok: false, engine: "none" };
  }

  const clampedSpeed =
    Math.round(Math.min(1.5, Math.max(0.75, speed)) * 100) / 100;
  const mine = ++requestSeq;

  stopCurrentPlayback();

  const target = resolveGalileoTtsTarget(rawLang, signLang);
  const lang = target.engine === "kokoro" ? (target.lang as LangPref) : rawLang;

  if (!isKokoroSupported(lang)) {
    const normLang = target.engine === "mms" ? target.iso3 : lang.toLowerCase();
    const mmsModel = MMS_MODEL_BY_LANG[normLang] ?? (normLang.length === 3 ? `Xenova/mms-tts-${normLang}` : undefined);
    if (mmsModel) {
      const mmsKey = makeAudioCacheKey(`mms:${normLang}`, 1, clean);
      if (await tryPlayStaticPresetUrl(`mms:${normLang}`, 1, clean, mine)) {
        patchSnapshot({ status: "ready", isGenerating: false, error: null });
        return { ok: true, engine: "kokoro" };
      }
      const cachedMms = await getCachedAudio(mmsKey);
      if (mine !== requestSeq) return { ok: false, engine: "none" };
      if (cachedMms) {
        patchSnapshot({ status: "ready", isGenerating: false, error: null });
        const played = await playAudioBlob(cachedMms, mine);
        return { ok: played, engine: played ? "kokoro" : "none" };
      }
      patchSnapshot({ status: "loading", progress: 0, isGenerating: true, error: null });
      try {
        const blob = await synthesizeMmsBlob(normLang, clean, (info: unknown) => {
          const p = info && typeof info === "object" && "progress" in info && typeof (info as { progress?: unknown }).progress === "number"
            ? Math.min(100, Math.max(0, Math.round((info as { progress: number }).progress)))
            : snapshot.progress;
          patchSnapshot({ status: "loading", progress: p });
        });
        void storeCachedAudio(mmsKey, blob);
        if (mine !== requestSeq) return { ok: false, engine: "none" };
        patchSnapshot({ status: "ready", progress: 100, isGenerating: false, error: null });
        const played = await playAudioBlob(blob, mine);
        return { ok: played, engine: played ? "kokoro" : "none" };
      } catch (err: unknown) {
        const msg = formatError(err);
        console.error("[Galileo Speech] Synthesis failed:", err);
        patchSnapshot({ status: "error", progress: null, isGenerating: false, error: msg });
        return { ok: false, engine: "none", error: msg };
      }
    }
    patchSnapshot({ status: "error", isGenerating: false, error: "Unsupported language for Galileo Speech." });
    return { ok: false, engine: "none", error: "Unsupported language for Galileo Speech." };
  }

  const validVoice = KOKORO_VOICES.some(
    (v) => v.id === voice,
  )
    ? voice
    : DEFAULT_KOKORO_VOICE;

  const cacheKey = makeAudioCacheKey(validVoice, clampedSpeed, clean);
  if (await tryPlayStaticPresetUrl(validVoice, clampedSpeed, clean, mine)) {
    patchSnapshot({ status: "ready", isGenerating: false, error: null });
    return { ok: true, engine: "kokoro" };
  }
  const cachedBlob = await getCachedAudio(cacheKey);

  if (mine !== requestSeq) {
    return { ok: false, engine: "none" };
  }

  if (cachedBlob && cachedBlob.size > 4096) {
    patchSnapshot({
      status: "ready",
      isGenerating: false,
      error: null,
    });

    try {
      const played = await playAudioBlob(cachedBlob, mine);

      return {
        ok: played,
        engine: played ? "kokoro" : "none",
      };
    } catch (err: unknown) {
      if (mine !== requestSeq || isAbortError(err)) {
        return { ok: false, engine: "none" };
      }

      const message = formatError(err);

      console.error(
        "[KokoroTTS] Cached playback failed:",
        err,
      );

      patchSnapshot({
        status: "error",
        progress: null,
        error: message,
      });

      return {
        ok: false,
        engine: "none",
        error: message,
      };
    }
  }

  patchSnapshot({
    isGenerating: true,
    error: null,
  });

  let tts: KokoroTTSInstance;

  try {
    tts = await ensureKokoro();
  } catch (err: unknown) {
    if (mine === requestSeq) {
      patchSnapshot({ isGenerating: false });
    }

    return {
      ok: false,
      engine: "none",
      error: formatError(err),
    };
  }

  if (mine !== requestSeq) {
    return { ok: false, engine: "none" };
  }

  try {
    const voicePrefix = tts._validate_voice(validVoice);
    const phonemes = await phonemizeForKokoro(
      clean,
      voicePrefix,
    );

    if (mine !== requestSeq) {
      return { ok: false, engine: "none" };
    }

    const { input_ids } = tts.tokenizer(phonemes, {
      truncation: true,
    });

    let audio: Awaited<
      ReturnType<KokoroTTSInstance["generate_from_ids"]>
    >;

    try {
      audio = await tts.generate_from_ids(input_ids, {
        voice: validVoice,
        speed: clampedSpeed,
      });
    } catch (genErr: unknown) {
      if (snapshot.backend !== "webgpu") {
        throw genErr;
      }

      console.warn(
        "[KokoroTTS] WebGPU synthesis failed; falling back to q4/WASM:",
        genErr,
      );

      const onProgress = (info: unknown) => {
        const progress =
          info &&
          typeof info === "object" &&
          "progress" in info &&
          typeof (info as { progress?: unknown }).progress === "number" &&
          Number.isFinite(
            (info as { progress: number }).progress,
          )
            ? Math.min(
                100,
                Math.max(
                  0,
                  Math.round(
                    (info as { progress: number }).progress,
                  ),
                ),
              )
            : snapshot.progress;

        patchSnapshot({
          status: "loading",
          progress,
          error: null,
        });
      };

      const fallbackTts = await loadWasmKokoro(onProgress);

      if (mine !== requestSeq) {
        return { ok: false, engine: "none" };
      }

      const { input_ids: fallbackIds } = fallbackTts.tokenizer(
        phonemes,
        { truncation: true },
      );

      audio = await fallbackTts.generate_from_ids(
        fallbackIds,
        {
          voice: validVoice,
          speed: clampedSpeed,
        },
      );
    }

    const blob = audio.toBlob();
    void storeCachedAudio(cacheKey, blob);

    if (mine !== requestSeq) {
      return { ok: false, engine: "none" };
    }

    patchSnapshot({
      status: "ready",
      progress: 100,
      error: null,
      isGenerating: false,
    });

    const played = await playAudioBlob(blob, mine);

    return {
      ok: played,
      engine: played ? "kokoro" : "none",
    };
  } catch (err: unknown) {
    if (mine !== requestSeq || isAbortError(err)) {
      return { ok: false, engine: "none" };
    }

    const message = formatError(err);

    console.error("[KokoroTTS] Playback failed:", err);

    patchSnapshot({
      status: "error",
      progress: null,
      error: message,
      isGenerating: false,
    });

    return {
      ok: false,
      engine: "none",
      error: message,
    };
  }
}
if (typeof window !== "undefined") { (window as any).__galileoSpeakFallback = speakWithNativeFallback; }
