import {
  ENGLISH_STRINGS,
  getSignLabel,
  tDisplay,
  tPrimary,
  TRANSLATIONS,
  type TranslationKey,
} from "@/lib/kinesign/i18n/translations";
import type { LangPref, Sign } from "@/lib/kinesign/types";

export {
  getKeyTipLines,
  getLanguageMeta,
  getSignLabel,
  getSignMotion,
  getSignTipLines,
  isSupportedLang,
  SIGN_TRANSLATIONS,
  SUPPORTED_LANGUAGES,
  tDisplay,
  tPrimary,
  TRANSLATIONS,
} from "@/lib/kinesign/i18n/translations";

/** Legacy-compatible EN/BM map derived directly from translations.ts (single source of truth). */
export const STRINGS = Object.fromEntries(
  (Object.keys(ENGLISH_STRINGS) as TranslationKey[]).map((key) => [
    key,
    [ENGLISH_STRINGS[key], TRANSLATIONS.bm[key] ?? ENGLISH_STRINGS[key]] as const,
  ]),
) as Record<TranslationKey, readonly [string, string]>;

export type StringKey = TranslationKey;

export function pick(lang: LangPref, en: string, bm: string, showEnSubtitle = false): string {
  if (lang === "en") return en;
  if (lang === "bm") {
    if (!showEnSubtitle || en === bm) return bm;
    return en.length + bm.length > 48 ? `${bm}\n${en}` : `${bm} · ${en}`;
  }
  return en;
}

/** Label in the chosen display language; optionally includes English subtitle when enabled. */
export function translate(lang: LangPref, key: StringKey, showEnSubtitle = false): string {
  return tDisplay(lang, key, showEnSubtitle);
}

/** Single-language label with automatic fallback to English. */
export function primary(lang: LangPref, key: StringKey): string {
  return tPrimary(lang, key);
}

export function signLabel(lang: LangPref, sign: Sign, showEnSubtitle = false): string {
  return getSignLabel(lang, sign, showEnSubtitle);
}

/** Tip lines: active language first, optional English subtitle underneath. */
export function tipLines(
  lang: LangPref,
  en: string,
  bm: string,
  showEnSubtitle = false,
): [string, string | null] {
  if (lang === "bm") return [bm, showEnSubtitle && en !== bm ? en : null];
  return [en, null];
}
