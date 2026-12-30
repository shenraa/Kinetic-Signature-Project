import { GENERATED_STUDIO_LABELS } from "@/lib/kinesign/i18n/quickSpeakGlosses.generated";
import { Maximize2, Minimize2, Radio, Eye, EyeOff, Trash2, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { kineSignClassifier, type Point3D } from "@/lib/kinesign/ai/gestureClassifier";
import { bestMatch, HoldTracker } from "@/lib/kinesign/engine/hand";
import { getSignLabel } from "@/lib/kinesign/i18n/i18n";
import { composeLine } from "@/lib/kinesign/engine/phrase";
import { useApp, useSignLanguage } from "@/lib/kinesign/store";
import { useTracker } from "@/lib/kinesign/ai/tracker";
import { isKokoroSupported, preloadKokoro, speakText, stopSpeech } from "@/lib/kinesign/engine/ttsEngine";

import { HoldRing } from "@/components/kinesign/studio/StudioPrimitives";
import { CameraStage } from "@/components/kinesign/stage/CameraStage";
import { SignMotionPlayer } from "@/components/kinesign/stage/SignMotionPlayer";

export function SignToSay() {
  const { state, t, t1, lang, showEnSubtitle, sign, update } = useApp();
  const { signLang } = useSignLanguage();
  const { subscribe } = useTracker();
  const [tokens, setTokens] = useState<string[]>([]);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [speakNote, setSpeakNote] = useState(false);
  const [showGhost, setShowGhost] = useState(true);
  const [liveMirror, setLiveMirror] = useState(false);
  const [mirrorExpanded, setMirrorExpanded] = useState(false);
  const [liveFrame, setLiveFrame] = useState<number[] | null>(null);

  const historyScrollRef = useRef<HTMLUListElement | null>(null);
  const signsRef = useRef(state.signs);
  signsRef.current = state.signs;
  const tolRef = useRef(state.matchTolerance);
  tolRef.current = state.matchTolerance;
  const sayLang = lang === "bm" ? "bm" : "en";

  const autoSpeakRef = useRef(state.autoSpeak);
  autoSpeakRef.current = state.autoSpeak;
  const speechRateRef = useRef(state.speechRate);
  speechRateRef.current = state.speechRate;
  const voiceRef = useRef(state.kokoroVoice);
  voiceRef.current = state.kokoroVoice;
  const langRef = useRef(lang);
  langRef.current = lang;
  const showEnRef = useRef(showEnSubtitle);
  showEnRef.current = showEnSubtitle;

  const line = composeLine(tokens, state.signs, state.sentences, sayLang);


  useEffect(() => () => stopSpeech(), []);

  useEffect(() => {
    const el = historyScrollRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [tokens.length]);

  useEffect(() => {
    const hold = new HoldTracker(state.holdMs);
    let shown = 0;
    return subscribe((frame) => {
      const found = frame.curls ? bestMatch(frame.curls, signsRef.current, tolRef.current) : null;
      const r = hold.update(found?.id ?? null, frame.time);
      setCandidate((cur) => (cur === r.id ? cur : r.id));
      if (Math.abs(r.progress - shown) > 0.08 || r.progress === 0 || r.progress === 1) {
        shown = r.progress;
        setProgress(r.progress);
      }
      if (r.fired && r.id) {
        const id = r.id;
        setTokens((cur) => [...cur, id]);
        if (autoSpeakRef.current) {
          const matched = signsRef.current.find((s) => s.id === id);
          if (matched) {
            void speakText(getSignLabel(langRef.current, matched, showEnRef.current), {
              lang: langRef.current,
              voice: voiceRef.current,
              speed: speechRateRef.current,
            });
          }
        }
      }
    });
  }, [subscribe, state.holdMs]);

  const dominantHandRef = useRef(state.profile.hand);
  dominantHandRef.current = state.profile.hand;

  useEffect(() => {
    if (!liveMirror) {
      setLiveFrame(null);
      return;
    }

    const mirrorPts = (pts: Point3D[]) => pts.map((pt) => ({ x: 1 - pt.x, y: pt.y, z: pt.z }));

    return subscribe((frame) => {
      if (!frame.hands || frame.hands.length === 0) {
        setLiveFrame(null);
        return;
      }

      let leftHand: Point3D[] | null = null;
      let rightHand: Point3D[] | null = null;

      if (frame.hands.length === 1) {
        const single = mirrorPts(frame.hands[0]);
        if (dominantHandRef.current === "left") {
          leftHand = single;
        } else {
          rightHand = single;
        }
      } else {
        const sorted = [...frame.hands]
          .slice(0, 2)
          .map(mirrorPts)
          .sort((a, b) => (a[0]?.x ?? 0) - (b[0]?.x ?? 0));
        rightHand = sorted[0] ?? null;
        leftHand = sorted[1] ?? null;
      }

      const features = kineSignClassifier.extractNormalizedFeatures({
        leftHand,
        rightHand,
      });
      setLiveFrame(features);
    });
  }, [liveMirror, subscribe]);

  const target = candidate ? (sign(candidate)?.fingerCurls ?? null) : null;
  const activeGhostId = candidate ?? tokens[tokens.length - 1] ?? null;

  return (
    <div className="mx-auto flex h-[calc(100dvh-4.5rem)] max-h-full w-full max-w-6xl flex-col gap-3 overflow-hidden px-4 pb-3 pt-2">
      {/* Live Upper-Body Camera Viewport */}
      <CameraStage
        target={target}
        className="flex-1 min-h-0 w-full rounded-xl overflow-hidden border border-[#253037]"
      >
        {liveMirror ? (
          <div
            className={cn(
              mirrorExpanded ? "absolute inset-0 z-30 flex flex-col bg-[#0E1316]"
                : "absolute right-3 top-3 z-20 w-60 shadow-2xl sm:w-72",
            )}
          >
            <button
              type="button"
              onClick={() => setMirrorExpanded((v) => !v)}
              aria-label={
                mirrorExpanded ? "Minimize Live Mirror stage" : "Expand Live Mirror stage"
              }
              className="absolute right-3 top-14 z-40 inline-flex size-7 items-center justify-center rounded-[2px] border border-[#253037] bg-[#0E1316]/90 text-[#8FA8B8] transition-colors hover:border-[#E5C07B]/60 hover:text-[#E5C07B]"
            >
              {mirrorExpanded ? (
                <Minimize2 className="size-3.5" strokeWidth={1.75} />
              ) : (
                <Maximize2 className="size-3.5" strokeWidth={1.75} />
              )}
            </button>
            <SignMotionPlayer
              sign={activeGhostId ? (sign(activeGhostId) ?? null) : null}
              word="LIVE MIRROR"
              langCode={signLang}
              compact={!mirrorExpanded}
              fill={mirrorExpanded}
              liveFrame={liveFrame}
              className={mirrorExpanded ? "h-full rounded-[6px] border-0" : undefined}
            />
          </div>
        ) : (
          showGhost &&
          activeGhostId && (
            <div className="absolute right-3 top-3 z-20 w-56 shadow-2xl sm:w-64">
              <SignMotionPlayer sign={sign(activeGhostId) ?? null} langCode={signLang} compact />
            </div>
          )
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
          <span
            data-testid="match-pill"
            className={cn(
              "inline-flex items-center gap-2.5 rounded-[2px] border py-1.5 pl-2 pr-4 text-xs font-medium",
              candidate ? "border-[#E5C07B]/70 bg-[#0B0F12]/90 text-[#F7F5F0]"
                : "border-[#253037] bg-[#0B0F12]/80 text-[#8FA8B8]",
            )}
          >
            <HoldRing progress={progress} size={28} />
            <span className="font-sans tracking-wide">
              {candidate ? candidate.replace(/_/g, " ") : t("holdSign")}
            </span>
          </span>
        </div>
      </CameraStage>

      {/* Single Horizontal Detected Sign History Strip */}
      <section
        aria-label={t1("detectedSignHistory")}
        data-testid="sign-history-strip"
        className="flex w-full shrink-0 flex-col gap-3 rounded-[2px] border border-[#253037] bg-[#151C20] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="shrink-0 font-sans text-xs font-medium tracking-normal text-[#8FA8B8]">
            {t1("detectedSignHistory")}
          </span>
          <span className="h-4 w-px shrink-0 bg-[#253037]" aria-hidden="true" />

          {tokens.length === 0 ? (
            <p className="truncate text-xs text-[#8FA8B8]/75">{t1("historyEmpty")}</p>
          ) : (
            <ul
              ref={historyScrollRef}
              data-testid="token-list"
              className="studio-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5"
            >
              {tokens.map((id, i) => (
                <li
                  key={`${id}-${i}`}
                  className="inline-flex shrink-0 items-center rounded-[2px] border border-[#253037] bg-[#0E1316] pl-2.5 text-xs font-medium text-[#F7F5F0]"
                >
                  <span className="mr-1.5 font-sans text-xs font-medium tabular-nums text-[#E5C07B]">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{id.replace(/_/g, " ")}</span>
                  <button
                    type="button"
                    aria-label={`${t("remove")}: ${id}`}
                    onClick={() => setTokens((cur) => cur.filter((_, idx) => idx !== i))}
                    className="ml-1 inline-flex size-7 items-center justify-center text-[#8FA8B8] transition-colors hover:text-[#F7F5F0]"
                  >
                    <X className="size-3" strokeWidth={2} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:pl-2">
          <button
            type="button"
            aria-pressed={state.privacyDots}
            aria-label={t1("privacy")}
            title={t1("privacy")}
            onClick={() => update({ privacyDots: !state.privacyDots })}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-[2px] border px-3 text-xs font-medium whitespace-nowrap transition-colors",
              state.privacyDots ? "border-[#E5C07B]/70 bg-[#E5C07B]/15 text-[#E5C07B]"
                : "border-[#253037] bg-[#0E1316] text-[#8FA8B8] hover:text-[#F7F5F0]",
            )}
          >
            {state.privacyDots ? (
              <EyeOff className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{t1("privacy")}</span>
          </button>

          <button
            type="button"
            aria-pressed={showGhost}
            onClick={() => {
              setShowGhost((v) => !v);
              if (liveMirror) {
                setLiveMirror(false);
                setMirrorExpanded(false);
              }
            }}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-[2px] border px-3 text-xs font-medium whitespace-nowrap transition-colors",
              showGhost && !liveMirror ? "border-[#E5C07B]/70 bg-[#E5C07B]/15 text-[#E5C07B]"
                : "border-[#253037] bg-[#0E1316] text-[#8FA8B8] hover:text-[#F7F5F0]",
            )}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
              <circle cx="12" cy="5.5" r="2.25" />
              <path d="M7.5 11.5c1.3-1.2 3-1.75 4.5-1.75s3.2.55 4.5 1.75" />
              <path d="M12 9.75v6.25" />
              <path d="M9.5 20.5 12 16l2.5 4.5" />
              <ellipse cx="12" cy="20" rx="6.5" ry="1.6" strokeDasharray="2 2" />
            </svg>
            <span>{GENERATED_STUDIO_LABELS[lang]?.ghost ?? "3D Ghost"}</span>
          </button>

          <button
            type="button"
            aria-pressed={liveMirror}
            onClick={() => {
              setLiveMirror((v) => {
                if (v) setMirrorExpanded(false);
                return !v;
              });
            }}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-[2px] border px-3 text-xs font-medium whitespace-nowrap transition-colors",
              liveMirror ? "border-[#E5C07B]/70 bg-[#E5C07B]/15 text-[#E5C07B]"
                : "border-[#253037] bg-[#0E1316] text-[#8FA8B8] hover:text-[#F7F5F0]",
            )}
          >
            <Radio className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{GENERATED_STUDIO_LABELS[lang]?.mirror ?? "Live Mirror"}</span>
          </button>

          <button
            type="button"
            disabled={!line}
            onClick={() => {
              void speakText(line, {
                lang,
                voice: state.kokoroVoice,
                speed: state.speechRate,
              }).then((res) => setSpeakNote(!res.ok));
            }}
            data-testid="history-speak-aloud"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[2px] bg-[#E5C07B] px-3.5 text-xs font-semibold text-[#0E1316] whitespace-nowrap transition-colors hover:bg-[#ebd098] disabled:opacity-40"
          >
            <Volume2 className="size-3.5" strokeWidth={2} aria-hidden="true" />
            <span>{t1("speakAloud")}</span>
          </button>

          <button
            type="button"
            disabled={tokens.length === 0}
            onClick={() => {
              setTokens([]);
              setSpeakNote(false);
            }}
            data-testid="history-clear"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[2px] border border-[#253037] bg-[#0E1316] px-3 text-xs font-medium text-[#8FA8B8] whitespace-nowrap transition-colors hover:border-[#8FA8B8]/50 hover:text-[#F7F5F0] disabled:opacity-40"
          >
            <Trash2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t1("clear")}</span>
          </button>
        </div>
      </section>

      {speakNote && (
        <p className="shrink-0 text-xs text-adjust-ink" role="status">
          {t("speakUnsupported")}
        </p>
      )}
    </div>
  );
}

