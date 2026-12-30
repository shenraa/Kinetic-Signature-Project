import rawSentences from "@/data/sentences.json";
import rawSigns from "@/data/signs.json";

import {
  PENDING_REVIEW,
  type Curls,
  type SentencePack,
  type SentenceTemplate,
  type Sign,
} from "@/lib/kinesign/types";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

function strMap(v: unknown): Record<string, string> | undefined {
  if (!isRecord(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) if (typeof val === "string") out[k] = val;
  return out;
}

/** Reads a signs.json value; returns null unless every sign has an id and five curl angles. */
export function parseSigns(value: unknown): Sign[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const out: Sign[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    const id = str(item["id"]).trim().toUpperCase();
    const curls = item["fingerCurls"];
    if (!id || !Array.isArray(curls) || curls.length !== 5) return null;
    if (!curls.every((c) => typeof c === "number" && Number.isFinite(c) && c >= 0 && c <= 200))
      return null;
    if (out.some((s) => s.id === id)) return null;
    out.push({
      id,
      labelEn: str(item["labelEn"], id),
      labelBm: str(item["labelBm"], id),
      fingerCurls: curls as Curls,
      motion: str(item["motion"]),
      tipEn: str(item["tipEn"]),
      tipBm: str(item["tipBm"]),
      pinned: item["pinned"] === true,
      verifiedBy: str(item["verifiedBy"], PENDING_REVIEW) || PENDING_REVIEW,
      keywords: strList(item["keywords"]),
    });
  }
  return out;
}

export function parseSentences(value: unknown): SentencePack | null {
  const list = Array.isArray(value) ? value : isRecord(value) ? value["templates"] : null;
  if (!Array.isArray(list)) return null;
  const templates: SentenceTemplate[] = [];
  for (const item of list) {
    if (!isRecord(item)) return null;
    const id = str(item["id"]);
    const signOrder = strList(item["signOrder"]);
    if (!id || signOrder.length === 0) return null;
    const t: SentenceTemplate = { id, signOrder, swappableItems: strList(item["swappableItems"]) };
    const sayEn = str(item["sayEn"]);
    const sayBm = str(item["sayBm"]);
    const wordsEn = strMap(item["wordsEn"]);
    const wordsBm = strMap(item["wordsBm"]);
    if (sayEn) t.sayEn = sayEn;
    if (sayBm) t.sayBm = sayBm;
    if (wordsEn) t.wordsEn = wordsEn;
    if (wordsBm) t.wordsBm = wordsBm;
    templates.push(t);
  }
  const trailing = isRecord(value) ? strList(value["trailingOrder"]) : [];
  return { templates, trailingOrder: trailing.length ? trailing : ["MAHU", "TIDAK"] };
}

export function defaultSigns(): Sign[] {
  return parseSigns(rawSigns) ?? [];
}

export function defaultSentences(): SentencePack {
  return parseSentences(rawSentences) ?? { templates: [], trailingOrder: [] };
}
