import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { getLanguageMeta, isSupportedLang, pick, primary, translate, type StringKey } from "@/lib/kinesign/i18n/i18n";
import { kineSignClassifier } from "@/lib/kinesign/ai/gestureClassifier";
import { defaultSentences, defaultSigns, parseSentences, parseSigns } from "@/lib/kinesign/engine/pack";
import {
  DEFAULT_SIGN_LANGUAGE,
  findSignLanguage,
  signLanguageToAppLang,
  type SignLangOption,
} from "@/lib/kinesign/i18n/signLanguages";
import { pushEdgeTelemetry } from "@/components/kinesign/studio/EdgeTelemetryPill";
import { DEFAULT_KOKORO_VOICE, type KokoroVoiceId } from "@/lib/kinesign/engine/ttsEngine";
import {
  DEFAULT_PINS,
  type Curls,
  type LangPref,
  type Profile,
  type RequestedSign,
  type SentencePack,
  type Sign,
} from "@/lib/kinesign/types";

const STORAGE_KEY = "kinesign.studio.v2";
export const THEME_STORAGE_KEY = "kinesign_theme";
export type ThemeMode = "dark" | "light";
export const MISSES_BEFORE_REVIEW = 3;
export const DEFAULT_OLLAMA_URL = "http://localhost:11434/api/generate";
export const DEFAULT_OLLAMA_MODEL = "llama3.2";

let currentThemeMode: ThemeMode = "dark";
const themeListeners = new Set<(mode: ThemeMode) => void>();

export function getCurrentTheme(): ThemeMode {
  return currentThemeMode;
}

export function subscribeTheme(listener: (mode: ThemeMode) => void): () => void {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

function readStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function applyThemeToDom(mode: ThemeMode) {
  currentThemeMode = mode;
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.classList.toggle("light", mode === "light");
    root.classList.toggle("dark", mode === "dark");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", mode === "light" ? "#F6F4EF" : "#0E1316");
    }
  }
  themeListeners.forEach((listener) => listener(mode));
}

export interface AppState {
  setupDone: boolean;
  profile: Profile;
  signs: Sign[];
  sentences: SentencePack;
  daily: { date: string; ids: string[] };
  streak: { count: number; last: string };
  misses: Record<string, number>;
  review: string[];
  reviewChecked: string[];
  requested: RequestedSign[];
  privacyDots: boolean;
  cameraMirror: boolean;
  cameraDeviceId: string;
  showReticle: boolean;
  holdMs: number;
  autoSpeak: boolean;
  speechRate: number;
  kokoroVoice: KokoroVoiceId;
  defaultSignLang: string;
  matchTolerance: number;
  ollamaUrl: string;
  ollamaModel: string;
  /** Version of the default pins this saved state has seen. */
  pinDefaults: number;
}

export type DrawerSection = "profile" | "review" | "calibrate" | "advanced";
export type Tab = "say" | "sign";
export type Screen =
  "menu" | "live" | "video" | "image" | "phrases" | "dictionary" | "settings" | "about";
export type PendingMedia = { kind: "video" | "image"; file: File } | null;

export function dayKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function previousDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) - 1));
}

const PIN_DEFAULTS_VERSION = 2;
const FIRST_DEFAULT_PINS = ["AIR", "MAKAN", "TOLONG", "TERIMA_KASIH"];

/** Saved pins still on the first default set move to the current defaults; chosen pins stay. */
export function migratePins(signs: Sign[]): Sign[] {
  const pinned = signs.filter((s) => s.pinned).map((s) => s.id);
  const untouched =
    pinned.length === FIRST_DEFAULT_PINS.length &&
    FIRST_DEFAULT_PINS.every((id) => pinned.includes(id));
  if (!untouched || !DEFAULT_PINS.every((id) => signs.some((s) => s.id === id))) return signs;
  return signs.map((s) => ({ ...s, pinned: DEFAULT_PINS.includes(s.id) }));
}

export function initialState(): AppState {
  return {
    setupDone: false,
    profile: { nickname: "", lang: "en", showEnSubtitle: false, hand: "right", goal: 3 },
    signs: defaultSigns(),
    sentences: defaultSentences(),
    daily: { date: dayKey(), ids: [] },
    streak: { count: 0, last: "" },
    misses: {},
    review: [],
    reviewChecked: [],
    requested: [],
    privacyDots: false,
    cameraMirror: true,
    cameraDeviceId: "",
    showReticle: true,
    holdMs: 500,
    autoSpeak: false,
    speechRate: 1,
    kokoroVoice: DEFAULT_KOKORO_VOICE,
    defaultSignLang: DEFAULT_SIGN_LANGUAGE,
    matchTolerance: 15,
    ollamaUrl: DEFAULT_OLLAMA_URL,
    ollamaModel: DEFAULT_OLLAMA_MODEL,
    pinDefaults: PIN_DEFAULTS_VERSION,
  };
}

/** A completed match: fills one dot for a sign not yet practised today and keeps the streak. */
export function applyMatch(state: AppState, id: string, today = dayKey()): AppState {
  const daily = state.daily.date === today ? state.daily : { date: today, ids: [] };
  const misses = { ...state.misses };
  delete misses[id];
  if (daily.ids.includes(id)) return { ...state, daily, misses };
  const ids = [...daily.ids, id];
  let streak = state.streak;
  if (ids.length === state.profile.goal && streak.last !== today) {
    streak = { count: streak.last === previousDay(today) ? streak.count + 1 : 1, last: today };
  }
  return { ...state, daily: { date: today, ids }, streak, misses };
}

/** A missed attempt: the third miss puts the sign on the mentor review list. */
export function applyMiss(state: AppState, id: string): AppState {
  const count = (state.misses[id] ?? 0) + 1;
  if (count < MISSES_BEFORE_REVIEW) return { ...state, misses: { ...state.misses, [id]: count } };
  const misses = { ...state.misses };
  delete misses[id];
  return {
    ...state,
    misses,
    review: state.review.includes(id) ? state.review : [...state.review, id],
    reviewChecked: state.reviewChecked.filter((x) => x !== id),
  };
}

export function currentStreak(state: AppState, today = dayKey()): number {
  return state.streak.last === today || state.streak.last === previousDay(today)
    ? state.streak.count
    : 0;
}

function load(): AppState {
  const base = initialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<AppState>;
    const rawProfile = saved.profile as (Partial<Profile> & { lang?: string }) | undefined;
    const rawLang: string | undefined = rawProfile?.lang;
    let resolvedLang: LangPref = "en";
    let resolvedSubtitle = Boolean(rawProfile?.showEnSubtitle);
    if (rawLang === "both") {
      resolvedLang = "bm";
      resolvedSubtitle = rawProfile?.showEnSubtitle ?? true;
    } else if (isSupportedLang(rawLang)) {
      resolvedLang = rawLang;
    }
    const merged: AppState = {
      ...base,
      ...saved,
      profile: {
        ...base.profile,
        ...rawProfile,
        lang: resolvedLang,
        showEnSubtitle: resolvedSubtitle,
      },
    };
    merged.defaultSignLang =
      typeof saved.defaultSignLang === "string" && saved.defaultSignLang.trim().length > 0
        ? saved.defaultSignLang.trim().toUpperCase()
        : DEFAULT_SIGN_LANGUAGE;
    merged.profile.lang = signLanguageToAppLang(merged.defaultSignLang);
    merged.signs = parseSigns(saved.signs) ?? base.signs;
    merged.sentences = parseSentences(saved.sentences) ?? base.sentences;
    if (saved.pinDefaults !== PIN_DEFAULTS_VERSION) merged.signs = migratePins(merged.signs);
    merged.pinDefaults = PIN_DEFAULTS_VERSION;
    if (merged.daily.date !== dayKey()) merged.daily = { date: dayKey(), ids: [] };
    return merged;
  } catch {
    return base;
  }
}

interface Ctx {
  state: AppState;
  ready: boolean;
  lang: LangPref;
  showEnSubtitle: boolean;
  t: (key: StringKey) => string;
  t1: (key: StringKey) => string;
  p: (en: string, bm: string) => string;
  sign: (id: string) => Sign | undefined;
  pinned: Sign[];
  update: (patch: Partial<AppState>) => void;
  resetAll: () => void;
  saveProfile: (profile: Profile, pins: string[]) => void;
  recordMatch: (id: string) => void;
  /** Returns true when this miss moved the sign onto the review list. */
  recordMiss: (id: string) => boolean;
  logRequested: (words: string[], phrase: string) => void;
  calibrate: (id: string, curls: Curls, by: string) => void;
  tab: Tab;
  setTab: (tab: Tab) => void;
  screen: Screen;
  setScreen: (screen: Screen) => void;
  pendingMedia: PendingMedia;
  setPendingMedia: (media: PendingMedia) => void;
  drawer: DrawerSection | null;
  openDrawer: (section: DrawerSection | null) => void;
  /** A sign chosen from the pinned row or dictionary, with a counter so repeat taps register. */
  focus: { id: string; n: number } | null;
  focusSign: (id: string) => void;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
}

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(initialState);
  const [ready, setReady] = useState(false);
  const stateRef = useRef(state);
  const [tab, setTab] = useState<Tab>("say");
  const [screen, setScreen] = useState<Screen>("menu");
  const [pendingMedia, setPendingMedia] = useState<PendingMedia>(null);
  const [drawer, setDrawer] = useState<DrawerSection | null>(null);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>("dark");

  useEffect(() => {
    const loaded = load();
    stateRef.current = loaded;
    setState(loaded);
    const savedTheme = readStoredTheme();
    setThemeState(savedTheme);
    applyThemeToDom(savedTheme);
    setReady(true);
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    const next: ThemeMode = mode === "light" ? "light" : "dark";
    setThemeState(next);
    applyThemeToDom(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
    }
  }, []);

  const commit = useCallback((next: AppState) => {
    stateRef.current = next;
    setState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
    }
  }, []);

  const lang = isSupportedLang(state.profile.lang) ? state.profile.lang : "en";
  const showEnSubtitle = Boolean(state.profile.showEnSubtitle);
  useEffect(() => {
    const meta = getLanguageMeta(lang);
    document.documentElement.lang = meta.htmlLang;
    document.documentElement.dir = meta.dir;
  }, [lang]);

  useEffect(() => {
    if (!ready) return;
    kineSignClassifier.setActiveLanguage(state.defaultSignLang);
    pushEdgeTelemetry({ activeLang: state.defaultSignLang });
  }, [ready, state.defaultSignLang]);

  const value = useMemo<Ctx>(() => {
    const cur = () => stateRef.current;
    return {
      state,
      ready,
      lang,
      showEnSubtitle,
      t: (key) => translate(lang, key, showEnSubtitle),
      t1: (key) => primary(lang, key),
      p: (en, bm) => pick(lang, en, bm, showEnSubtitle),
      sign: (id) => state.signs.find((s) => s.id === id),
      pinned: state.signs.filter((s) => s.pinned),
      update: (patch) => {
        const prev = cur();
        const next = { ...prev, ...patch };
        if (patch.defaultSignLang && !patch.profile) {
          next.profile = { ...next.profile, lang: signLanguageToAppLang(patch.defaultSignLang) };
        }
        commit(next);
      },
      resetAll: () => {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch {
        }
        commit(initialState());
      },
      saveProfile: (profile, pins) =>
        commit({
          ...cur(),
          setupDone: true,
          profile,
          signs: cur().signs.map((s) => ({ ...s, pinned: pins.includes(s.id) })),
        }),
      recordMatch: (id) => commit(applyMatch(cur(), id)),
      recordMiss: (id) => {
        const next = applyMiss(cur(), id);
        const added = next.review.includes(id) && !cur().review.includes(id);
        commit(next);
        return added;
      },
      logRequested: (words, phrase) => {
        if (words.length === 0) return;
        const at = new Date().toISOString();
        commit({
          ...cur(),
          requested: [...cur().requested, ...words.map((word) => ({ word, phrase, at }))],
        });
      },
      calibrate: (id, curls, by) =>
        commit({
          ...cur(),
          signs: cur().signs.map((s) =>
            s.id === id ? { ...s, fingerCurls: curls, verifiedBy: by } : s,
          ),
        }),
      tab,
      setTab,
      screen,
      setScreen,
      pendingMedia,
      setPendingMedia,
      drawer,
      openDrawer: setDrawer,
      focus,
      focusSign: (id) => {
        setTab("say");
        setScreen("live");
        setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }));
      },
      theme,
      setTheme,
    };
  }, [
    state,
    ready,
    lang,
    showEnSubtitle,
    tab,
    screen,
    pendingMedia,
    drawer,
    focus,
    theme,
    setTheme,
    commit,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export function useSignLanguage(): {
  signLang: string;
  signLanguage: SignLangOption;
  setSignLang: (code: string) => void;
} {
  const { state, update } = useApp();
  const signLang = state.defaultSignLang || DEFAULT_SIGN_LANGUAGE;
  const signLanguage = useMemo(() => findSignLanguage(signLang), [signLang]);
  const setSignLang = useCallback(
    (code: string) => {
      const next = code.trim().toUpperCase() || DEFAULT_SIGN_LANGUAGE;
      const nextLang = signLanguageToAppLang(next);
      update({
        defaultSignLang: next,
        profile: { ...state.profile, lang: nextLang },
      });
    },
    [state.profile, update],
  );
  return { signLang, signLanguage, setSignLang };
}

export function useTheme(): {
  theme: ThemeMode;
  isLight: boolean;
  setTheme: (mode: ThemeMode) => void;
} {
  const { theme, setTheme } = useApp();
  return { theme, isLight: theme === "light", setTheme };
}

export function downloadText(filename: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
