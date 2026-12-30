import { ArrowLeft, ArrowRight, Check, Mic, MicOff, Send } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { curlErrors, FINGERS, HoldTracker, isMatch } from "@/lib/kinesign/engine/hand";
import {
  getKeyTipLines,
  getLanguageMeta,
  getSignLabel,
  getSignMotion,
  getSignTipLines,
  primary,
  type StringKey,
} from "@/lib/kinesign/i18n/i18n";
import {
  buildSequence,
  matchTemplate,
  orderWithOllama,
  parsePhrase,
  requestedSignsText,
} from "@/lib/kinesign/engine/phrase";
import { downloadText, MISSES_BEFORE_REVIEW, useApp, useSignLanguage } from "@/lib/kinesign/store";
import { useLiveCurls, useTracker } from "@/lib/kinesign/ai/tracker";
import {
  hasProceduralSign,
  isFingerspelledToken,
  textToSignSequence,
} from "@/lib/kinesign/engine/textToSignSequence";
import { PENDING_REVIEW, SLOT } from "@/lib/kinesign/types";

import { btn, HandGuide, HoldRing, TipText } from "@/components/kinesign/studio/StudioPrimitives";
import { CameraStage } from "@/components/kinesign/stage/CameraStage";
import { SignMotionPlayer } from "@/components/kinesign/stage/SignMotionPlayer";

const STARTERS: StringKey[] = ["chipHelp", "chipThanks", "chipWait", "chipSorry"];
const FINGER_KEYS: StringKey[] = ["fThumb", "fIndex", "fMiddle", "fRing", "fPinky"];
const ATTEMPT_MS = 6000;

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getRecognition(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"] ?? null) as
    (new () => Recognition) | null;
}

export function SayToSign() {
  const { state, t, t1, lang, sign, logRequested, recordMatch, recordMiss, focus } =
    useApp();
  const { signLang } = useSignLanguage();
  const { subscribe, status } = useTracker();
  const { curls, hasHand } = useLiveCurls();

  const [text, setText] = useState("");
  const [phrase, setPhrase] = useState("");
  const [seq, setSeq] = useState<string[]>([]);
  const [spellQueue, setSpellQueue] = useState<string[]>([]);
  const [selectedSpellLetter, setSelectedSpellLetter] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [source, setSource] = useState<"keyword" | "checking" | "ollama">("keyword");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState(false);
  const [progress, setProgress] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [attemptEnds, setAttemptEnds] = useState<number | null>(null);
  const [note, setNote] = useState<"miss" | "review" | null>(null);
  const request = useRef(0);
  const recognition = useRef<Recognition | null>(null);

  const active = activeId ? sign(activeId) : undefined;
  const template = matchTemplate(seq, state.sentences);

  const submit = useCallback(
    (raw: string) => {
      const said = raw.trim();
      if (!said) return;
      const mine = ++request.current;
      const parsed = parsePhrase(said, state.signs);
      const order = buildSequence(parsed.ids, state.sentences);
      const proceduralQueue = textToSignSequence(said);

      setPhrase(said);
      setSeq(order);
      setSelectedSpellLetter(null);
      setMissing(parsed.missing);
      setActiveId(order[0] ?? null);
      setNote(null);
      setAttemptEnds(null);
      setSource("keyword");
      setText("");

      if (parsed.missing.length > 0) {
        setSpellQueue(proceduralQueue);
        const nonSingleMissing = parsed.missing.filter((m) => !/^[A-Za-z]$/.test(m));
        if (nonSingleMissing.length > 0) {
          const allProcedural = nonSingleMissing.every((m) => hasProceduralSign(m));
          if (!allProcedural) {
            logRequested(nonSingleMissing, said);
          }
        }
        return;
      }

      setSpellQueue([]);

      if (order.length > 1) {
        setSource("checking");
        void orderWithOllama(
          { url: state.ollamaUrl, model: state.ollamaModel },
          said,
          order,
          state.sentences,
        ).then((better) => {
          if (request.current !== mine) return;
          if (better) {
            setSeq(better);
            setSource("ollama");
          } else {
            setSource("keyword");
          }
        });
      }
    },
    [state.signs, state.sentences, state.ollamaUrl, state.ollamaModel, logRequested],
  );

  useEffect(() => {
    if (!focus) return;
    request.current += 1;
    setPhrase("");
    setSeq([focus.id]);
    setSpellQueue([]);
    setSelectedSpellLetter(null);
    setMissing([]);
    setActiveId(focus.id);
    setSource("keyword");
    setNote(null);
    setAttemptEnds(null);
  }, [focus]);

  const activeRef = useRef(active);
  activeRef.current = active;
  const seqRef = useRef(seq);
  seqRef.current = seq;
  const tolRef = useRef(state.matchTolerance);
  tolRef.current = state.matchTolerance;

  useEffect(() => {
    const hold = new HoldTracker(state.holdMs);
    let shown = 0;

    return subscribe((frame) => {
      const target = activeRef.current;
      const ok = Boolean(
        target && frame.curls && isMatch(frame.curls, target.fingerCurls, tolRef.current),
      );
      const r = hold.update(ok && target ? target.id : null, frame.time);

      if (Math.abs(r.progress - shown) > 0.08 || r.progress === 0 || r.progress === 1) {
        shown = r.progress;
        setProgress(r.progress);
      }

      if (r.fired && r.id) {
        const id = r.id;
        recordMatch(id);
        setFlash(id);
        setAttemptEnds(null);
        setNote(null);

        window.setTimeout(() => {
          setFlash((f) => (f === id ? null : f));
          const order = seqRef.current;
          const next = order[order.indexOf(id) + 1];
          if (next && activeRef.current?.id === id) setActiveId(next);
        }, 1100);
      }
    });
  }, [subscribe, recordMatch, state.holdMs]);

  useEffect(() => {
    if (attemptEnds === null || !activeId) return;

    const id = activeId;
    const timer = window.setTimeout(
      () => {
        setAttemptEnds(null);
        setNote(recordMiss(id) ? "review" : "miss");
      },
      Math.max(0, attemptEnds - Date.now()),
    );

    return () => window.clearTimeout(timer);
  }, [attemptEnds, activeId, recordMiss]);

  const toggleMic = () => {
    if (listening) {
      recognition.current?.stop();
      return;
    }

    const SR = getRecognition();
    if (!SR) {
      setMicNote(true);
      return;
    }

    const rec = new SR();
    rec.lang = getLanguageMeta(lang).speechLang;
    rec.interimResults = false;

    rec.onresult = (e) => {
      const heard = e.results[0]?.[0]?.transcript ?? "";
      if (heard) submit(heard);
    };

    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognition.current = rec;
    setListening(true);

    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const move = (index: number, by: number) =>
    setSeq((cur) => {
      const next = [...cur];
      const a = next[index];
      const b = next[index + by];

      if (a === undefined || b === undefined) return cur;

      next[index] = b;
      next[index + by] = a;
      return next;
    });

  const swapSlot = (to: string) => {
    if (!template?.item) return;

    const from = template.item;
    setSeq((cur) => cur.map((id) => (id === from ? to : id)));
    setActiveId((cur) => (cur === from ? to : cur));
  };

  const errors = active && curls ? curlErrors(curls, active.fingerCurls) : null;
  const allGood = errors ? errors.every((e) => e < state.matchTolerance) : false;

  let coachTip: [string, string | null] | null = null;

  if (active && status === "ready") {
    if (!hasHand || !errors || !curls) {
      coachTip = getKeyTipLines(lang, "tipNoHand", false);
    } else if (allGood) {
      coachTip = getKeyTipLines(lang, "tipHold", false);
    } else {
      const worst = errors.indexOf(Math.max(...errors));
      const key: StringKey =
        (curls[worst] ?? 0) < (active.fingerCurls[worst] ?? 0) ? "tipCurl" : "tipOpen";
      const finger = FINGER_KEYS[worst] ?? "fIndex";
      coachTip = getKeyTipLines(lang, key, false, { from: "{f}", toKey: finger });
    }
  }

  const misses = active ? (state.misses[active.id] ?? 0) : 0;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-10">
      <div className="min-w-0 space-y-6">
        <div className="border-b border-[#232D33] pb-6">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={listening ? t1("listening") : t1("inputPlaceholder")}
              aria-label={t1("inputPlaceholder")}
              className="h-12 min-w-0 flex-1 rounded-sm border border-[#232D33] bg-[#141A1E] px-4 text-base text-[#F7F5F0] placeholder:text-[#8FA8B8]/70 focus:border-[#E5C07B] focus:outline-hidden"
            />

            <button
              type="button"
              onClick={toggleMic}
              aria-label={listening ? t("micStop") : t("mic")}
              aria-pressed={listening}
              className={cn(
                btn.icon,
                listening && "border-[#F59E0B] bg-adjust-soft text-adjust-ink",
              )}
            >
              {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </button>

            <button
              type="submit"
              aria-label={t("send")}
              disabled={!text.trim()}
              className={cn(btn.primary, "size-12 shrink-0 px-0")}
            >
              <Send className="size-4" />
            </button>
          </form>

          {micNote && (
            <p className="mt-2 text-xs text-adjust-ink" role="status">
              {t("micUnsupported")}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {STARTERS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => submit(t1(key))}
                className="border-b border-transparent pb-0.5 text-xs font-medium text-[#8FA8B8] transition-colors hover:border-[#E5C07B] hover:text-[#F7F5F0]"
              >
                {t1(key)}
              </button>
            ))}
          </div>
        </div>

        {missing.length > 0 && spellQueue.length > 0 && (
          <div className="fade-up space-y-3 border border-[#E5C07B]/35 bg-[#141A1E]/75 p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#E5C07B]">{t1("fingerspellMode")}</p>
              {phrase && <span className="font-sans text-xs text-[#8FA8B8]">“{phrase}”</span>}
            </div>
            <p className="text-xs leading-relaxed text-[#8FA8B8]">{t1("fingerspellNote")}</p>
            <div className="flex flex-wrap gap-1.5">
              {spellQueue.map((tok, ti) => {
                const isWord = !isFingerspelledToken(tok) && !hasProceduralSign(tok);
                if (isWord) {
                  const letters = tok.replace(/[^A-Z]/g, "").split("");
                  return letters.map((lt, li) => {
                    const activeLt = selectedSpellLetter === lt;
                    return (
                      <button
                        key={`${tok}-${ti}-${li}`}
                        type="button"
                        onClick={() => setSelectedSpellLetter((cur) => (cur === lt ? null : lt))}
                        className={cn(
                          "tap flex h-9 min-w-[36px] items-center justify-center rounded-[3px] border px-2 font-sans text-xs font-semibold transition-colors",
                          activeLt ? "border-[#E5C07B] bg-[#E5C07B]/18 text-[#E5C07B]"
                            : "border-[#253037] bg-[#0E1316] text-[#F7F5F0] hover:border-[#E5C07B]/50",
                        )}
                      >
                        {lt}
                      </button>
                    );
                  });
                }
                const activeTok = selectedSpellLetter === tok;
                return (
                  <button
                    key={`${tok}-${ti}`}
                    type="button"
                    onClick={() => setSelectedSpellLetter((cur) => (cur === tok ? null : tok))}
                    className={cn(
                      "tap flex h-9 items-center justify-center rounded-[3px] border px-3 font-sans text-xs font-semibold transition-colors",
                      activeTok ? "border-[#E5C07B] bg-[#E5C07B]/18 text-[#E5C07B]"
                        : "border-[#253037] bg-[#0E1316] text-[#F7F5F0] hover:border-[#E5C07B]/50",
                    )}
                  >
                    {tok.replace(/_/g, " ")}
                  </button>
                );
              })}
            </div>
            {missing.some((m) => !/^[A-Za-z]$/.test(m) && !hasProceduralSign(m)) && (
              <div className="border-t border-[#232D33] pt-3">
                <button
                  type="button"
                  className={btn.ghost}
                  onClick={() =>
                    downloadText("requested_signs.txt", requestedSignsText(state.requested))
                  }
                >
                  {t("downloadRequested")}
                </button>
              </div>
            )}
          </div>
        )}

        {seq.length === 0 ? (
          missing.length === 0 && (
            <div className="py-8 text-center text-sm text-[#8FA8B8]">{t("emptySay")}</div>
          )
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#F7F5F0]">{t("signOrder")}</h3>
                {phrase && <p className="mt-1 text-xs text-[#8FA8B8]">“{phrase}”</p>}
              </div>
              <span className="text-xs text-[#8FA8B8]">
                {t(
                  source === "ollama" ? "srcOllama"
                    : source === "checking" ? "srcChecking"
                      : "srcKeyword",
                )}
              </span>
            </div>

            {seq.map((id, index) => {
              const s = sign(id);
              return (
                <div
                  key={`${id}-${index}`}
                  className={cn(
                    "flex items-center gap-3 border-b border-[#232D33] py-3",
                    activeId === id && "border-[#E5C07B]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block text-xs text-[#8FA8B8]">{index + 1}</span>
                    <span className="block text-sm font-medium text-[#F7F5F0]">
                      {s ? getSignLabel(lang, s) : id.replace(/_/g, " ")}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={t("moveEarlier")}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    className={btn.icon}
                  >
                    <ArrowLeft className="size-4" />
                  </button>

                  <button
                    type="button"
                    aria-label={t("moveLater")}
                    disabled={index === seq.length - 1}
                    onClick={() => move(index, 1)}
                    className={btn.icon}
                  >
                    <ArrowRight className="size-4" />
                  </button>
                </div>
              );
            })}

            {template?.item && template.template.swappableItems.length > 1 && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-[#8FA8B8]">
                  {t("swap")} {SLOT}:
                </span>

                {template.template.swappableItems
                  .filter((id) => sign(id))
                  .map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={id === template.item}
                      onClick={() => swapSlot(id)}
                      className={cn(
                        "border-b pb-0.5 font-sans text-xs font-medium transition-colors",
                        id === template.item ? "border-[#E5C07B] text-[#E5C07B]"
                          : "border-transparent text-[#8FA8B8] hover:text-[#F7F5F0]",
                      )}
                    >
                      {id.replace(/_/g, " ")}
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 space-y-5">
        <div className="flex items-center justify-between border-b border-[#232D33] pb-4">
          <h3 className="text-sm font-semibold text-[#F7F5F0]">{t("coach")}</h3>

          {active && (
            <span
              className={cn(
                "inline-flex items-center gap-2 font-sans text-xs font-semibold",
                flash === active.id || allGood ? "text-match-ink" : "text-[#E5C07B]",
              )}
            >
              <HoldRing progress={flash === active.id ? 1 : progress} size={24} />
              {flash === active.id ? `${t1("matched")} · ` : ""}
              {active.id.replace(/_/g, " ")}
            </span>
          )}
        </div>

        {spellQueue.length > 0 ? (
          <SignMotionPlayer
            word={selectedSpellLetter ?? undefined}
            signQueue={selectedSpellLetter ? undefined : spellQueue}
            langCode={signLang}
          />
        ) : (
          active && (
            <SignMotionPlayer
              sign={active}
              signQueue={seq.length > 1 ? seq : undefined}
              langCode={signLang}
            />
          )
        )}

        <CameraStage
          target={active?.fingerCurls ?? null}
          className="aspect-[16/10] min-h-[260px] flex-none max-w-5xl"
        />

        {!active ? (
          <p className="py-8 text-center text-sm text-[#8FA8B8]">{t("coachPick")}</p>
        ) : (
          <div className="space-y-5">
            <div className="space-y-3">
              {FINGERS.map((f, i) => {
                const err = errors?.[i];
                const good = err !== undefined && err < state.matchTolerance;

                return (
                  <div key={f} className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[#8FA8B8]">{t1(FINGER_KEYS[i] ?? "fIndex")}</span>
                    <span
                      className={cn(
                        "font-sans text-xs font-medium",
                        good ? "text-match-ink" : "text-[#E5C07B]",
                      )}
                    >
                      {good ? <Check className="inline size-3" /> : "—"}
                    </span>
                  </div>
                );
              })}
            </div>

            <TipText
              lines={coachTip ?? getSignTipLines(lang, active, false)}
              className="text-sm font-medium leading-relaxed text-[#F7F5F0]"
            />

            {coachTip && <TipText lines={getSignTipLines(lang, active, false)} />}

            <p className="text-xs text-[#8FA8B8]">{getSignMotion(lang, active)}</p>

            <p className="text-xs text-[#8FA8B8]">
              {active.verifiedBy === PENDING_REVIEW ? t("pending") : active.verifiedBy}
            </p>

            <button
              type="button"
              className={btn.primary}
              disabled={status !== "ready" || attemptEnds !== null}
              onClick={() => {
                setNote(null);
                setAttemptEnds(Date.now() + ATTEMPT_MS);
              }}
            >
              {attemptEnds !== null ? t("trying") : t("tryIt")}
            </button>

            {misses > 0 && (
              <p className="text-xs text-[#8FA8B8]">
                {t("missed")} {misses}/{MISSES_BEFORE_REVIEW}
              </p>
            )}

            {note && (
              <p className="text-xs text-adjust-ink" role="status">
                {note === "review" ? t("reviewAdded") : t("missNote")}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
