import { describe, expect, it } from "vitest";

import {
  bestMatch,
  computeCurls,
  curlErrors,
  HoldTracker,
  isMatch,
  type Point3,
} from "@/lib/kinesign/engine/hand";
import { defaultSentences, defaultSigns } from "@/lib/kinesign/engine/pack";
import {
  buildSequence,
  composeLine,
  isLineLocked,
  matchTemplate,
  parsePhrase,
} from "@/lib/kinesign/engine/phrase";
import { applyMatch, applyMiss, initialState, migratePins } from "@/lib/kinesign/store";
import {
  getLanguageMeta,
  getSignLabel,
  SUPPORTED_LANGUAGES,
  tDisplay,
  tPrimary,
} from "@/lib/kinesign/i18n/translations";
import type { Curls } from "@/lib/kinesign/types";

const signs = defaultSigns();
const pack = defaultSentences();

describe("starter pack", () => {
  it("has the 12 starter signs, pending review, with the default pins", () => {
    expect(signs.map((s) => s.id)).toEqual([
      "AIR",
      "MAKAN",
      "MINUM",
      "MAHU",
      "TIDAK",
      "TOLONG",
      "TERIMA_KASIH",
      "MAAF",
      "TUNGGU",
      "PANAS",
      "PENAT",
      "SAKIT",
    ]);
    expect(signs.every((s) => s.verifiedBy === "Pending local Deaf reviewer check")).toBe(true);
    expect(signs.filter((s) => s.pinned).map((s) => s.id)).toEqual([
      "TOLONG",
      "TERIMA_KASIH",
      "MAAF",
      "TUNGGU",
    ]);
  });

  it("every starter chip maps to verified signs with nothing missing", () => {
    const chips: [string, string[]][] = [
      ["Need help", ["TOLONG", "MAHU"]],
      ["Thank you", ["TERIMA_KASIH"]],
      ["Wait a moment", ["TUNGGU"]],
      ["I'm sorry", ["MAAF"]],
      ["Perlu tolong", ["TOLONG", "MAHU"]],
      ["Terima kasih", ["TERIMA_KASIH"]],
      ["Tunggu sekejap", ["TUNGGU"]],
      ["Minta maaf", ["MAAF"]],
    ];
    for (const [phrase, want] of chips) {
      const { ids, missing } = parsePhrase(phrase, signs);
      expect(missing, phrase).toEqual([]);
      expect(buildSequence(ids, pack), phrase).toEqual(want);
    }
  });

  it("moves saved pins from the first defaults to the new ones, and keeps chosen pins", () => {
    const old = signs.map((s) => ({
      ...s,
      pinned: ["AIR", "MAKAN", "TOLONG", "TERIMA_KASIH"].includes(s.id),
    }));
    expect(
      migratePins(old)
        .filter((s) => s.pinned)
        .map((s) => s.id),
    ).toEqual(["TOLONG", "TERIMA_KASIH", "MAAF", "TUNGGU"]);
    const chosen = signs.map((s) => ({ ...s, pinned: ["AIR", "PANAS"].includes(s.id) }));
    expect(
      migratePins(chosen)
        .filter((s) => s.pinned)
        .map((s) => s.id),
    ).toEqual(["AIR", "PANAS"]);
  });

  it("no hand pose can match two signs at once", () => {
    for (const a of signs) {
      for (const b of signs) {
        if (a.id === b.id) continue;
        const gap = Math.max(...curlErrors(a.fingerCurls, b.fingerCurls));
        expect(gap, `${a.id} vs ${b.id}`).toBeGreaterThanOrEqual(30);
      }
    }
  });
});

describe("say to sign whitelist", () => {
  it("places the topic before the action", () => {
    const { ids, missing } = parsePhrase("Want water?", signs);
    expect(missing).toEqual([]);
    expect(buildSequence(ids, pack)).toEqual(["AIR", "MAHU"]);
  });

  it("understands casual and Malay phrases", () => {
    expect(buildSequence(parsePhrase("tolong air", signs).ids, pack)).toEqual(["AIR", "TOLONG"]);
    const casual = parsePhrase("want drink water ah", signs);
    expect(casual.missing).toEqual([]);
    expect(buildSequence(casual.ids, pack)).toEqual(["MINUM", "AIR", "MAHU"]);
    expect(parsePhrase("Wait a moment", signs)).toEqual({ ids: ["TUNGGU"], missing: [] });
    expect(parsePhrase("terima kasih", signs).ids).toEqual(["TERIMA_KASIH"]);
  });

  it("never invents a sign for an unknown word", () => {
    const out = parsePhrase("want pizza", signs);
    expect(out.ids).toEqual(["MAHU"]);
    expect(out.missing).toEqual(["pizza"]);
  });

  it("offers the swappable items for the slot", () => {
    const match = matchTemplate(["AIR", "MAHU"], pack);
    expect(match?.template.id).toBe("want_item");
    expect(match?.item).toBe("AIR");
    expect(match?.template.swappableItems).toEqual(["AIR", "MAKAN", "MINUM", "TOLONG"]);
  });
});

describe("sign to say", () => {
  it("writes one short line from the matched tokens", () => {
    expect(composeLine(["AIR", "MAHU"], signs, pack, "en")).toBe("I want water.");
    expect(composeLine(["AIR", "MAHU"], signs, pack, "bm")).toBe("Saya mahu air.");
    expect(composeLine(["PENAT", "MAAF"], signs, pack, "en")).toBe("Tired, sorry.");
  });

  it("rejects a model line that adds words outside the tokens", () => {
    expect(isLineLocked("I want water please", ["AIR", "MAHU"], signs, pack)).toBe(true);
    expect(isLineLocked("I want cold water from the fridge", ["AIR", "MAHU"], signs, pack)).toBe(
      false,
    );
  });
});

describe("hand matching", () => {
  it("matches only when all five fingers are within 15 degrees", () => {
    const target: Curls = [55, 5, 5, 5, 150];
    expect(isMatch([60, 10, 0, 12, 140], target)).toBe(true);
    expect(isMatch([60, 10, 0, 20, 140], target)).toBe(false);
    expect(bestMatch([52, 8, 3, 9, 146], signs)?.id).toBe("AIR");
    expect(bestMatch([30, 30, 100, 20, 80], signs)).toBeNull();
  });

  it("needs a steady 500ms hold and fires once", () => {
    const hold = new HoldTracker();
    expect(hold.update("AIR", 0).fired).toBe(false);
    expect(hold.update("AIR", 300).fired).toBe(false);
    expect(hold.update(null, 350).fired).toBe(false); // a wave breaks the hold
    expect(hold.update("AIR", 400).fired).toBe(false);
    expect(hold.update("AIR", 899).fired).toBe(false);
    expect(hold.update("AIR", 900).fired).toBe(true);
    expect(hold.update("AIR", 1600).fired).toBe(false);
  });

  it("reads a straight finger as 0 and a folded finger as a large curl", () => {
    const hand: Point3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
    for (let f = 0; f < 5; f++) {
      for (let j = 0; j < 4; j++) hand[1 + f * 4 + j] = { x: f, y: j, z: 0 };
    }
    // Fold the index finger: its last bone points back down.
    hand[7] = { x: 1.5, y: 1, z: 0 };
    hand[8] = { x: 1.5, y: 0, z: 0 };
    const curls = computeCurls(hand);
    expect(curls?.[0]).toBe(0);
    expect(curls?.[1]).toBe(180);
    expect(curls?.[2]).toBe(0);
  });
});

describe("daily goal and mentor review", () => {
  it("fills one dot per sign practised today", () => {
    let s = initialState();
    s = applyMatch(s, "AIR", "2026-12-26");
    s = applyMatch(s, "AIR", "2026-12-26");
    expect(s.daily.ids).toEqual(["AIR"]);
    s = applyMatch(s, "MAKAN", "2026-12-26");
    s = applyMatch(s, "TOLONG", "2026-12-26");
    expect(s.daily.ids).toHaveLength(3);
    expect(s.streak).toEqual({ count: 1, last: "2026-12-26" });
    s = applyMatch(s, "AIR", "2026-12-27");
    expect(s.daily).toEqual({ date: "2026-12-27", ids: ["AIR"] });
  });

  it("adds a sign to review after three misses", () => {
    let s = initialState();
    s = applyMiss(s, "PANAS");
    s = applyMiss(s, "PANAS");
    expect(s.review).toEqual([]);
    s = applyMiss(s, "PANAS");
    expect(s.review).toEqual(["PANAS"]);
  });
});

describe("multilingual dictionary", () => {
  it("defaults to English with bilingual subtitles off", () => {
    const s = initialState();
    expect(s.profile.lang).toBe("en");
    expect(s.profile.showEnSubtitle).toBe(false);
  });

  it("supports all 22 languages including RTL Arabic", () => {
    expect(SUPPORTED_LANGUAGES.map((l) => l.code)).toEqual([
      "en", "bm", "zh", "ar", "id", "tl", "ja", "ko", "fr", "es", "de",
      "pt", "it", "ru", "hi", "th", "vi", "tr", "nl", "sv", "pl", "uk",
    ]);
    expect(getLanguageMeta("ar").dir).toBe("rtl");
    expect(getLanguageMeta("en").dir).toBe("ltr");
    expect(tPrimary("ja", "modeDictionary")).toBe("辞書");
    expect(tPrimary("zh", "modeLive")).toBe("实时摄像头");
    expect(tDisplay("ar", "modeSettings", false)).toBe("الإعدادات");
    expect(tDisplay("ar", "modeSettings", true)).toContain("Settings");
    const water = signs.find((s) => s.id === "AIR")!;
    expect(getSignLabel("en", water, false)).toBe("Water");
    expect(getSignLabel("tl", water, true)).toBe("Tubig · Water");
  });
});
