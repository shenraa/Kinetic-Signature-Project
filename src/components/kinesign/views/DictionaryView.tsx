import { CUES_ALL_22, getNativeLetter, NATIVE_ALPHABET_22, THUMB_ALL_22 } from "@/lib/kinesign/i18n/alphabetAll22.generated";
import { DICTIONARY_ALL_22 } from "@/lib/kinesign/i18n/dictionaryAll22.generated";
import { GENERATED_GLOSS_LABELS, GENERATED_STUDIO_LABELS } from "@/lib/kinesign/i18n/quickSpeakGlosses.generated";
import { Bookmark, Search } from "lucide-react";
import { createElement as h, Fragment, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import WORD_TRANSLATIONS from "@/data/wordTranslations.json";
import { GENERATED_SIGN_TRANSLATIONS } from "@/lib/kinesign/i18n/generatedTranslations";
import { getSignLabel, getSignMotion, getSignTipLines } from "@/lib/kinesign/i18n/i18n";
import { findSignLanguage } from "@/lib/kinesign/i18n/signLanguages";
import { useApp, useSignLanguage } from "@/lib/kinesign/store";
import { SIGN_PROCEDURAL_CURLS } from "@/lib/kinesign/engine/textToSignSequence";
import type { LangPref, Sign } from "@/lib/kinesign/types";
import { TipText } from "@/components/kinesign/studio/StudioPrimitives";
import { ASL_ALPHABET_POSES, ASL_LETTERS, SignMotionPlayer } from "@/components/kinesign/stage/SignMotionPlayer";

interface PoseManifest {
  langCode: string;
  verified?: boolean;
  alphabet?: string[];
  words?: string[];
}

const ONE_HANDED_LATIN_SL = new Set(["ASL_US", "KTBM_MY", "BIM_MY", "SGN_BN", "FSL_PH", "BISINDO_ID", "SIBI_ID", "SGSL_SG"]);

const STARTER_ALIAS: Record<string, string> = {
  WATER: "AIR", EAT: "MAKAN", DRINK: "MINUM", WANT: "MAHU", NO: "TIDAK", HELP: "TOLONG",
  THANK_YOU: "TERIMA_KASIH", SORRY: "MAAF", WAIT: "TUNGGU", HOT: "PANAS", TIRED: "PENAT", PAIN: "SAKIT",
};

const THUMB_LABELS: Record<string, { en: string; bm: string }> = {
  side: { en: "Along side of index", bm: "Di sisi telunjuk" },
  across: { en: "Across front of fingers", bm: "Melintas hadapan jari" },
  under1: { en: "Tucked under 1 finger (T)", bm: "Selit bawah 1 jari (T)" },
  under2: { en: "Tucked under 2 fingers (N)", bm: "Selit bawah 2 jari (N)" },
  under3: { en: "Tucked under 3 fingers (M)", bm: "Selit bawah 3 jari (M)" },
  extended: { en: "Extended outward", bm: "Terentang ke luar" },
  opposed: { en: "Opposed beneath fingertips", bm: "Bertentangan di bawah hujung jari" },
  pinch_index: { en: "Pinched with index tip", bm: "Mencubit hujung telunjuk" },
  pinch_all: { en: "Meeting all fingertips", bm: "Bertemu semua hujung jari" },
  touch_middle: { en: "Touching middle/ring tips", bm: "Menyentuh jari tengah/manis" },
  between_im: { en: "Wedged between index & middle", bm: "Di celah telunjuk & tengah" },
};

function humanize(t: string): string {
  return t.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function getWordLabel(id: string, starter: Sign | undefined, lang: LangPref): string { 
  if (lang === "en") return starter ? starter.labelEn : humanize(id);
  const wt = (WORD_TRANSLATIONS as Record<string, Record<string, string | undefined>>)[id]?.[lang];
  if (wt) return wt;
  const gen = GENERATED_SIGN_TRANSLATIONS as Record<string, Record<string, { label?: string } | undefined>>;
  if (starter) {
    const g = gen[starter.id]?.[lang]?.label;
    if (g) return g;
    const p = getSignLabel(lang, starter, false);
    if (p && p !== starter.labelEn) return p;
  }
  const alias = STARTER_ALIAS[id];
  if (alias && gen[alias]?.[lang]?.label) return gen[alias]![lang]!.label!;
  if (gen[id]?.[lang]?.label) return gen[id]![lang]!.label!; if (GENERATED_GLOSS_LABELS[lang]?.[id.toUpperCase()]) return GENERATED_GLOSS_LABELS[lang]![id.toUpperCase()]!;
  return starter ? starter.labelEn : humanize(id);
}

export function DictionaryView() {
  const { state, lang, showEnSubtitle, t, t1, update, focusSign } = useApp();
  const { signLang } = useSignLanguage();
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"words" | "alphabet">("words");
  const [selectedId, setSelectedId] = useState<string | null>(() => state.signs[0]?.id ?? null);
  const [selectedLetter, setSelectedLetter] = useState("A");
  const [mlVocab, setMlVocab] = useState<Record<string, string[]>>({});
  const [manifest, setManifest] = useState<PoseManifest | null>(null);

  useEffect(() => {
    fetch("/ml/labels.json").then((r) => (r.ok ? r.json() : null)).then((arr) => {
      if (!Array.isArray(arr)) return;
      const map: Record<string, string[]> = {};
      for (const s of arr) {
        if (typeof s !== "string" || !s.includes("__")) continue;
        const [code, word] = s.split("__");
        if (code && word) (map[code.toUpperCase()] ??= []).push(word.toUpperCase());
      }
      setMlVocab(map);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    const norm = signLang.toUpperCase();
    setManifest(null);
    fetch("/ml/poses/" + norm + "/manifest.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PoseManifest | null) => {
        if (!cancelled && data) setManifest(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signLang]);

  const signMeta = useMemo(() => findSignLanguage(signLang), [signLang]);
  const normSignLang = signLang.toUpperCase();

  const nativeLetters = useMemo(() => {
    if (manifest?.alphabet && manifest.alphabet.length > 0) return manifest.alphabet;
    return signLang === "ASL_US" ? ASL_LETTERS : [];
  }, [manifest, normSignLang]);

  useEffect(() => {
    if (nativeLetters.length > 0 && !nativeLetters.includes(selectedLetter)) {
      setSelectedLetter(nativeLetters[0]!);
    }
  }, [nativeLetters, selectedLetter]);

  const allEntries = useMemo(() => {
    const list: { id: string; starter?: Sign; en: string; loc: string; pinned: boolean; native: boolean; kw: string[] }[] = [];
    const seen = new Set<string>();
    const nativeWordSet = new Set<string>([
      ...(manifest?.words ?? []).map((w) => w.toUpperCase()),
      ...(mlVocab[normSignLang] ?? []),
    ]);

    for (const s of state.signs) {
      const id = s.id.toUpperCase();
      seen.add(id);
      seen.add(s.labelEn.toUpperCase().replace(/[^A-Z0-9]+/g, "_"));
      const loc = getWordLabel(id, s, lang);
      list.push({ id: s.id, starter: s, en: s.labelEn, loc, pinned: s.pinned, native: nativeWordSet.has(id), kw: [s.id, s.labelEn, s.labelBm, loc, ...(s.keywords ?? [])] });
    }
    for (const w of nativeWordSet) {
      if (seen.has(w)) continue;
      seen.add(w);
      const loc = getWordLabel(w, undefined, lang);
      list.push({ id: w, en: humanize(w), loc, pinned: false, native: true, kw: [w, humanize(w), loc] });
    }
    for (const k of Object.keys(SIGN_PROCEDURAL_CURLS)) {
      if (seen.has(k)) continue;
      seen.add(k);
      const loc = getWordLabel(k, undefined, lang);
      list.push({ id: k, en: humanize(k), loc, pinned: false, native: false, kw: [k, humanize(k), loc] });
    }
    return list;
  }, [state.signs, lang, mlVocab, manifest, normSignLang]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const m = !q ? allEntries : allEntries.filter((e) => e.kw.some((k) => k.toLowerCase().includes(q)));
    return [...m.filter((e) => e.pinned), ...m.filter((e) => !e.pinned)];
  }, [allEntries, query]);

  const activeEntry = activeTab === "alphabet" ? null : (filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null);
  const activePose = activeTab === "alphabet" && nativeLetters.length > 0 ? (ASL_ALPHABET_POSES[selectedLetter] ?? ASL_ALPHABET_POSES.A!) : null;

  const togglePin = (id: string) => {
    update({ signs: state.signs.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s)) });
  };

  const leftStage = activeTab === "alphabet" ? activePose && nativeLetters.length > 0 ? h(Fragment, null,
h("div", { className: "flex shrink-0 items-end justify-between gap-4 border-b border-[#232D33] pb-2.5" },
h("div", { className: "min-w-0" },
h("p", { className: "font-sans text-[11px] font-medium tabular-nums text-[#8FA8B8]" },
signMeta.code + " \u00b7 " + String(nativeLetters.indexOf(selectedLetter) + 1).padStart(2, "0") + " / " + nativeLetters.length
),
h("div", { className: "mt-0.5 flex items-baseline gap-3" },
h("h2", { className: "text-2xl font-semibold tracking-tight text-[#F7F5F0] sm:text-3xl" }, getNativeLetter(lang, selectedLetter)),
h("p", { className: "truncate text-xs text-[#8FA8B8] sm:text-sm" }, (CUES_ALL_22[lang]?.[selectedLetter] ?? (lang === "bm" ? activePose.cueBm : activePose.cueEn)))
)
)
),
h(SignMotionPlayer, { word: selectedLetter, langCode: signLang, fill: true, className: "min-h-0 w-full flex-1" })
)
: h("div", { className: "flex flex-1 flex-col items-center justify-center gap-2.5 rounded-[8px] border border-[#232D33] bg-[#0E1316] p-6 text-center" },
h("span", { className: "rounded border border-[#E5C07B]/50 bg-[#E5C07B]/12 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-[#8FA8B8]" }, signMeta.code),
h("h3", { className: "text-base font-semibold text-[#F7F5F0]" }, signMeta.name + " Manual Alphabet"),
h("p", { className: "max-w-md text-xs leading-relaxed text-[#8FA8B8]" },
"The native manual alphabet for " + signMeta.name + " is currently being verified with local Deaf reviewers. Switch to the Words tab to explore available signs."
)
)
: !activeEntry ? h("div", { className: "flex flex-1 items-center justify-center rounded-[8px] border border-[#232D33] bg-[#0E1316] p-6 text-center" },
h("p", { className: "text-sm text-[#8FA8B8]" }, t("noSignsMatch"))
)
: h(Fragment, null,
h("div", { className: "flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#232D33] py-3" },
h("div", { className: "min-w-0" },
h("p", { className: "font-sans text-[11px] font-medium tabular-nums text-[#8FA8B8]" },
String(filtered.indexOf(activeEntry) + 1).padStart(2, "0") + " " + (GENERATED_STUDIO_LABELS[lang]?.of ?? "of") + " " + String(filtered.length).padStart(2, "0") + " \u00b7 " + signMeta.name + (activeEntry.native ? " \u00b7 " + (GENERATED_STUDIO_LABELS[lang]?.verified ?? "Verified") : "")
),),
activeEntry.starter ? h("div", { className: "flex shrink-0 items-center gap-3" },
h("button", {
type: "button",
"aria-pressed": activeEntry.pinned,
"aria-label": activeEntry.pinned ? t1("unpinSign") : t1("pinSign"),
onClick: () => togglePin(activeEntry.id),
className: cn("inline-flex items-center justify-center rounded-md p-1.5 transition-colors hover:bg-white/5 hover:text-[#8FA8B8]", activeEntry.pinned ? "text-[#8FA8B8]" : "text-[#8FA8B8]"),
}, h(Bookmark, { className: cn("h-[15px] w-[15px]", activeEntry.pinned && "fill-[#E5C07B] text-[#8FA8B8]"), strokeWidth: 1.75, fill: activeEntry.pinned ? "#E5C07B" : "none" })),
h("button", {
type: "button",
onClick: () => focusSign(activeEntry.id),
className: "group tap inline-flex h-9 items-center gap-1.5 rounded-[4px] px-1 text-sm font-semibold text-[#8FA8B8] whitespace-nowrap transition-colors hover:text-[#F3D89C]",
}, h("span", null, t1("practiceSign")), h("span", { "aria-hidden": "true", className: "font-sans transition-transform duration-150 group-hover:translate-x-1" }, "\u2192"))
)
: null
),
activeEntry.starter ? h(SignMotionPlayer, { sign: activeEntry.starter, langCode: signLang, fill: true, className: "min-h-0 w-full flex-1" })
: h(SignMotionPlayer, { word: activeEntry.id, langCode: signLang, fill: true, className: "min-h-0 w-full flex-1" }),
activeEntry.starter ? h("div", { className: "hidden shrink-0 rounded-[6px] border border-[#232D33] bg-[#141A1E]/65 px-3.5 py-2.5 sm:block" },
h(TipText, { lines: [(DICTIONARY_ALL_22[activeEntry.id.toUpperCase()]?.[lang]?.tip || getSignTipLines(lang, activeEntry.starter, showEnSubtitle)[0]), null] as [string, string | null], className: "truncate text-xs text-[#F7F5F0]/90" }),
h("p", { className: "mt-0.5 truncate text-[11px] text-[#8FA8B8]" },
h("span", { className: "font-medium text-[#F7F5F0]/80" }, t1("motion") + ": "),
(DICTIONARY_ALL_22[activeEntry.id.toUpperCase()]?.[lang]?.motion || getSignMotion(lang, activeEntry.starter))
)
)
: null
);
const rightSidebar = h("aside", { className: "flex min-h-0 flex-col overflow-hidden rounded-[8px] border border-[#232D33] bg-[#11171A]/80" },
h("div", { className: "grid shrink-0 grid-cols-2 border-b border-[#232D33]" },
(["words", "alphabet"] as const).map((id) => {
const on = activeTab === id;
const rawAlpha = t1("alphabetTab"); const label = id === "words" ? t1("wordsTab") : (NATIVE_ALPHABET_22[lang] ? rawAlpha.replace("A-Z", NATIVE_ALPHABET_22[lang]!.range) : rawAlpha);
return h("button", {
key: id,
type: "button",
onClick: () => setActiveTab(id),
className: cn("relative -mb-px flex items-center justify-center gap-1.5 border-b-2 px-3 py-3 text-xs font-medium whitespace-nowrap transition-colors", on ? "border-[#E5C07B] bg-[#141A1E]/70 text-[#F7F5F0]" : "border-transparent text-[#8FA8B8] hover:text-[#F7F5F0]"),
}, h("span", null, label), h("span", { className: "font-sans text-[11px] tabular-nums text-[#8FA8B8]" }, id === "words" ? allEntries.length : nativeLetters.length));
})
),
activeTab === "words" ? h(Fragment, null,
h("div", { className: "flex shrink-0 items-center gap-2 border-b border-[#232D33] px-3 py-2.5" },
h(Search, { className: "size-3.5 shrink-0 text-[#8FA8B8]/70", strokeWidth: 1.75 }),
h("input", {
value: query,
onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value),
placeholder: t1("searchSigns"),
"aria-label": t1("searchSigns"),
className: "w-full bg-transparent text-xs text-[#F7F5F0] placeholder:text-[#8FA8B8]/70 focus:outline-hidden",
})
),
filtered.length === 0 ? h("p", { className: "p-4 text-xs text-[#8FA8B8]" }, t("noSignsMatch"))
: h("ul", { className: "dictionary-scrollbar min-h-0 flex-1 overflow-y-auto" },
filtered.map((e, idx) => {
const isSel = activeEntry?.id === e.id;
return h("li", {
key: e.id,
className: cn("flex items-center justify-between gap-2 border-b border-[#232D33]/75 transition-colors", isSel ? "bg-[#192126]" : "bg-transparent hover:bg-[#141A1E]/65"),
},
h("button", {
type: "button",
onClick: () => setSelectedId(e.id),
"aria-current": isSel ? "true" : undefined,
className: "flex min-w-0 flex-1 items-baseline gap-2.5 px-3 py-2.5 text-left",
},
h("span", { className: cn("shrink-0 font-sans text-[11px] font-medium tabular-nums", isSel ? "text-[#8FA8B8]" : "text-[#8FA8B8]/65") }, String(idx + 1).padStart(2, "0")),
h("div", { className: "min-w-0" },
h("span", { className: "block truncate font-sans text-xs font-medium text-[#F7F5F0]" }, e.loc.toUpperCase()),
false ? null
: null
)
),
e.starter ? h("button", {
type: "button",
"aria-pressed": e.pinned,
"aria-label": (e.pinned ? t1("unpinSign") : t1("pinSign")) + ": " + e.id,
onClick: () => togglePin(e.id),
className: cn("mr-2 inline-flex shrink-0 items-center justify-center rounded-md p-1.5 transition-colors hover:bg-white/5 hover:text-[#8FA8B8]", e.pinned ? "text-[#8FA8B8]" : "text-[#8FA8B8]"),
}, h(Bookmark, { className: cn("h-[15px] w-[15px]", e.pinned && "fill-[#E5C07B] text-[#8FA8B8]"), strokeWidth: 1.75, fill: e.pinned ? "#E5C07B" : "none" }))
: null
);
})
)
)
: h("div", { className: "dictionary-scrollbar min-h-0 flex-1 overflow-y-auto p-3" },
nativeLetters.length > 0 ? h("div", { className: "grid grid-cols-6 gap-1.5" },
nativeLetters.map((letter) => {
const on = selectedLetter === letter;
return h("button", {
key: letter,
type: "button",
onClick: () => setSelectedLetter(letter),
"aria-pressed": on,
className: cn("tap flex h-11 items-center justify-center rounded-[4px] border font-sans text-xs font-semibold transition-colors", on ? "border-[#E5C07B] bg-[#E5C07B]/18 text-[#8FA8B8]" : "border-[#253037] bg-[#0E1316]/80 text-[#F7F5F0]/85 hover:border-[#8FA8B8]/50 hover:text-[#F7F5F0]"),
}, getNativeLetter(lang, letter));
})
)
: h("p", { className: "p-2 text-xs leading-relaxed text-[#8FA8B8]" },
"0 verified manual alphabet characters loaded for " + signMeta.name + "."
),
activePose ? h("div", { className: "mt-4 space-y-3 border-t border-[#232D33] pt-3" },
h("p", { className: "text-[11px] leading-relaxed text-[#8FA8B8]" }, t1("fingerspellNote")),
h("div", { className: "space-y-1.5 text-[11px]" },
h("div", { className: "flex items-baseline justify-between gap-2" },
h("span", { className: "text-[#8FA8B8]" }, t1("fThumb")),
h("span", { className: "text-right font-medium text-[#F7F5F0]" }, (THUMB_ALL_22[lang]?.[activePose.thumb] ?? (lang === "bm" ? THUMB_LABELS[activePose.thumb]?.bm : THUMB_LABELS[activePose.thumb]?.en) ?? activePose.thumb))
)
)
)
: null
)
);
return h("div", { className: "mx-auto grid h-[calc(100dvh-4.5rem)] max-h-full w-full max-w-6xl grid-cols-1 grid-rows-[minmax(280px,54%)_minmax(0,46%)] gap-4 overflow-hidden px-4 pb-3 pt-2 lg:grid-cols-[1fr_340px] lg:grid-rows-none lg:gap-6" },
h("section", { className: "flex min-h-0 flex-col gap-3 overflow-hidden" }, leftStage),
rightSidebar
);
}


