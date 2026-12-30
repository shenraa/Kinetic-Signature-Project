import { SLOT, type SentencePack, type SentenceTemplate, type Sign } from "@/lib/kinesign/types";

const STOPWORDS = new Set(
  (
    "i me my mine you your we us our a an the is am are was be it its to of some any please pls plz ah lah la " +
    "kah ke can could do does did have has for now very so too this that more and with on in at here there just " +
    "im ive id feel feeling little bit one give get got may let lets hey hi hello oh ok okay ya yes yeah " +
    "saya aku awak kamu kita kami dia ini itu sangat sikit sedikit sila boleh ada dan dengan di sini sana " +
    "lagi dulu jap eh bah kan pun rasa ok baik ya"
  ).split(" "),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

export interface ParsedPhrase {
  /** Verified sign ids, in the order the words were said, without repeats. */
  ids: string[];
  /** Words with no verified sign. These are never guessed. */
  missing: string[];
}

/** Strict whitelist match: a word maps to a sign only when the sign lists it as a keyword. */
export function parsePhrase(text: string, signs: readonly Sign[]): ParsedPhrase {
  const lexicon = new Map<string, string>();
  for (const sign of signs) {
    const words = [sign.id.replace(/_/g, " "), sign.labelEn, sign.labelBm, ...sign.keywords];
    for (const w of words) {
      const key = tokenize(w).join(" ");
      if (key && !lexicon.has(key)) lexicon.set(key, sign.id);
    }
  }
  const tokens = tokenize(text);
  const ids: string[] = [];
  const missing: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let hit: string | undefined;
    let used = 0;
    for (let n = Math.min(3, tokens.length - i); n >= 1; n--) {
      const found = lexicon.get(tokens.slice(i, i + n).join(" "));
      if (found) {
        hit = found;
        used = n;
        break;
      }
    }
    if (hit) {
      if (!ids.includes(hit)) ids.push(hit);
      i += used;
      continue;
    }
    const word = tokens[i] ?? "";
    if (!STOPWORDS.has(word) && !missing.includes(word)) missing.push(word);
    i += 1;
  }
  return { ids, missing };
}

export interface TemplateMatch {
  template: SentenceTemplate;
  /** The sign filling the [ITEM] slot, when the template has one. */
  item: string | null;
}

/** Finds the template that uses exactly these signs, in any order. */
export function matchTemplate(ids: readonly string[], pack: SentencePack): TemplateMatch | null {
  for (const template of pack.templates) {
    if (template.signOrder.length !== ids.length) continue;
    const fixed = template.signOrder.filter((s) => s !== SLOT);
    if (!fixed.every((f) => ids.includes(f))) continue;
    const rest = ids.filter((id) => !fixed.includes(id));
    const hasSlot = template.signOrder.includes(SLOT);
    if (!hasSlot && rest.length === 0) return { template, item: null };
    const item = rest[0];
    if (hasSlot && rest.length === 1 && item && template.swappableItems.includes(item)) {
      return { template, item };
    }
  }
  return null;
}

export function fillTemplate(template: SentenceTemplate, item: string | null): string[] {
  return template.signOrder.map((s) => (s === SLOT ? (item ?? s) : s)).filter((s) => s !== SLOT);
}

/** Signing order: a matching template's order, otherwise topics first and action words last. */
export function buildSequence(ids: readonly string[], pack: SentencePack): string[] {
  const match = matchTemplate(ids, pack);
  if (match) return fillTemplate(match.template, match.item);
  const trailing = pack.trailingOrder.filter((t) => ids.includes(t));
  return [...ids.filter((id) => !trailing.includes(id)), ...trailing];
}

export type SayLang = "en" | "bm";

/** One short line for the matched tokens, using only their own words. */
export function composeLine(
  tokens: readonly string[],
  signs: readonly Sign[],
  pack: SentencePack,
  lang: SayLang,
): string {
  if (tokens.length === 0) return "";
  const label = (id: string) => {
    const s = signs.find((x) => x.id === id);
    if (!s) return id;
    return (lang === "en" ? s.labelEn : s.labelBm).split("/")[0]?.trim() ?? id;
  };
  const match = matchTemplate(tokens, pack);
  const pattern = match ? (lang === "en" ? match.template.sayEn : match.template.sayBm) : undefined;
  if (match && pattern) {
    const words = lang === "en" ? match.template.wordsEn : match.template.wordsBm;
    const item = match.item ? (words?.[match.item] ?? label(match.item).toLowerCase()) : "";
    const line = pattern.replace("{ITEM}", item);
    return line.charAt(0).toUpperCase() + line.slice(1);
  }
  const line = tokens.map((t) => label(t).toLowerCase()).join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1) + ".";
}

const FUNCTION_WORDS = new Set(
  (
    "i me my am is are the a an to it not do no please some with and feel im " +
    "saya aku tidak tak ini itu sila yang dengan dan rasa"
  ).split(" "),
);

/** Accepts a model-written line only if every word comes from the matched tokens or plain glue words. */
export function isLineLocked(
  line: string,
  tokens: readonly string[],
  signs: readonly Sign[],
  pack: SentencePack,
): boolean {
  const words = tokenize(line);
  if (words.length === 0 || words.length > 12) return false;
  const allowed = new Set<string>(FUNCTION_WORDS);
  for (const id of tokens) {
    const sign = signs.find((s) => s.id === id);
    if (!sign) return false;
    for (const w of [sign.labelEn, sign.labelBm, sign.id.replace(/_/g, " "), ...sign.keywords]) {
      tokenize(w).forEach((t) => allowed.add(t));
    }
  }
  for (const template of pack.templates) {
    for (const dict of [template.wordsEn, template.wordsBm]) {
      for (const id of tokens) {
        const w = dict?.[id];
        if (w) tokenize(w).forEach((t) => allowed.add(t));
      }
    }
  }
  return words.every((w) => allowed.has(w));
}

export interface OllamaConfig {
  url: string;
  model: string;
}

/** Calls a local Ollama server and returns its JSON answer, or null when it cannot be reached. */
export async function askOllama(
  cfg: OllamaConfig,
  prompt: string,
  timeoutMs = 4000,
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: cfg.model, prompt, format: "json", stream: false }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    if (!body || typeof body !== "object" || !("response" in body)) return null;
    const raw = (body as { response: unknown }).response;
    if (typeof raw !== "string") return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks Ollama for a signing order. The answer is used only when it is exactly the
 * same verified signs the keyword match found, so the model can reorder but never add.
 */
export async function orderWithOllama(
  cfg: OllamaConfig,
  phrase: string,
  ids: readonly string[],
  pack: SentencePack,
): Promise<string[] | null> {
  const examples = pack.templates
    .filter((t) => t.signOrder.length > 1)
    .map((t) => t.signOrder.join(" "))
    .join("; ");
  const prompt =
    `You order sign glosses for an everyday signing practice app. Topic comes before action or question.\n` +
    `Allowed glosses (use every one exactly once, add nothing else): ${ids.join(", ")}.\n` +
    `Order patterns: ${examples}.\nPhrase: "${phrase}"\n` +
    `Reply with JSON only: {"signs": ["GLOSS", ...]}`;
  const out = await askOllama(cfg, prompt);
  const list = out?.["signs"];
  if (!Array.isArray(list)) return null;
  const got = list
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.toUpperCase().trim());
  const same =
    got.length === ids.length &&
    ids.every((id) => got.includes(id)) &&
    new Set(got).size === got.length;
  return same ? got : null;
}

export async function lineWithOllama(
  cfg: OllamaConfig,
  tokens: readonly string[],
  signs: readonly Sign[],
  pack: SentencePack,
  lang: SayLang,
): Promise<string | null> {
  const gloss = tokens
    .map((id) => {
      const s = signs.find((x) => x.id === id);
      return s ? `${id} (${lang === "en" ? s.labelEn : s.labelBm})` : id;
    })
    .join(", ");
  const prompt =
    `Turn these signed glosses into ONE short natural ${lang === "en" ? "English" : "Bahasa Melayu"} line a person would say.\n` +
    `Glosses in signed order: ${gloss}.\n` +
    `Use only the meanings of these glosses plus small glue words. Do not add any new object, person, place or detail.\n` +
    `Reply with JSON only: {"line": "..."}`;
  const out = await askOllama(cfg, prompt);
  const line = out?.["line"];
  if (typeof line !== "string") return null;
  const clean = line.trim();
  return isLineLocked(clean, tokens, signs, pack) ? clean : null;
}

export function requestedSignsText(
  items: readonly { word: string; phrase: string; at: string }[],
): string {
  const head =
    "# KineSign Studio — requested signs (words with no verified sign yet)\n# word\tphrase\tlogged\n";
  return head + items.map((r) => `${r.word}\t${r.phrase}\t${r.at}`).join("\n") + "\n";
}
