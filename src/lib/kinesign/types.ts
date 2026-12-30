export type Curls = [number, number, number, number, number];

export interface Sign {
  id: string;
  labelEn: string;
  labelBm: string;
  /** Target curl angles in degrees: thumb, index, middle, ring, pinky. */
  fingerCurls: Curls;
  motion: string;
  tipEn: string;
  tipBm: string;
  pinned: boolean;
  verifiedBy: string;
  /** Words (English or Malay) that map to this sign. Nothing else ever does. */
  keywords: string[];
}

export interface SentenceTemplate {
  id: string;
  signOrder: string[];
  swappableItems: string[];
  sayEn?: string;
  sayBm?: string;
  wordsEn?: Record<string, string>;
  wordsBm?: Record<string, string>;
}

export interface SentencePack {
  trailingOrder: string[];
  templates: SentenceTemplate[];
}

export type LangPref =
  | "en"
  | "bm"
  | "zh"
  | "ar"
  | "id"
  | "tl"
  | "ja"
  | "ko"
  | "fr"
  | "es"
  | "de"
  | "pt"
  | "it"
  | "ru"
  | "hi"
  | "th"
  | "vi"
  | "tr"
  | "nl"
  | "sv"
  | "pl"
  | "uk" | "dz";
export type Hand = "right" | "left" | "both";

export interface Profile {
  nickname: string;
  lang: LangPref;
  showEnSubtitle?: boolean;
  hand: Hand;
  goal: 3 | 5;
}

export interface RequestedSign {
  word: string;
  phrase: string;
  at: string;
}

export const PENDING_REVIEW = "Pending local Deaf reviewer check";
export const DEFAULT_PINS = ["TOLONG", "TERIMA_KASIH", "TUNGGU", "MAAF"];
export const SLOT = "[ITEM]";
