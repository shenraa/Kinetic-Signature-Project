import { Film, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import {
  bestMatch,
  computeCurls,
  fingerOfLandmark,
  HAND_CONNECTIONS,
  HoldTracker,
  type Point3,
} from "@/lib/kinesign/engine/hand";
import { composeLine } from "@/lib/kinesign/engine/phrase";
import { useApp } from "@/lib/kinesign/store";
import { MODEL_URL, WASM_URL } from "@/lib/kinesign/ai/tracker";

import { speakText } from "@/lib/kinesign/engine/ttsEngine";
import { btn, Card, HoldRing } from "@/components/kinesign/studio/StudioPrimitives";

interface Landmarker {
  detectForVideo: (
    video: HTMLVideoElement,
    time: number,
  ) => {
    landmarks: Point3[][];
    worldLandmarks: Point3[][];
    handedness: { categoryName: string }[][];
  };
  close: () => void;
}

export function MediaVideoView() {
  const { state, lang, t, t1, pendingMedia, setPendingMedia } = useApp();
  const [file, setFile] = useState<File | null>(() =>
    pendingMedia?.kind === "video" ? pendingMedia.file : null,
  );
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [playing, setPlaying] = useState(false);
  const [tokens, setTokens] = useState<string[]>([]);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [handsCount, setHandsCount] = useState(0);
  const [speakNote, setSpeakNote] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const landmarkerRef = useRef<Landmarker | null>(null);
  const rafRef = useRef(0);
  const signsRef = useRef(state.signs);
  signsRef.current = state.signs;
  const tolRef = useRef(state.matchTolerance);
  tolRef.current = state.matchTolerance;
  const handRef = useRef(state.profile.hand);
  handRef.current = state.profile.hand;

  const sayLang = lang === "bm" ? "bm" : "en";
  const line = composeLine(tokens, state.signs, state.sentences, sayLang);

  useEffect(() => {
    if (pendingMedia?.kind === "video") {
      setFile(pendingMedia.file);
      setPendingMedia(null);
    }
  }, [pendingMedia, setPendingMedia]);

  useEffect(() => {
    if (!file) {
      setVideoUrl(null);
      setStatus("idle");
      return;
    }
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setTokens([]);
    setCandidate(null);
    setProgress(0);
    setHandsCount(0);
    setPlaying(false);
    setStatus("loading");
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!videoUrl) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!landmarkerRef.current) {
          const vision = await import("@mediapipe/tasks-vision");
          const files = await vision.FilesetResolver.forVisionTasks(WASM_URL);
          const make = (delegate: "GPU" | "CPU") =>
            vision.HandLandmarker.createFromOptions(files, {
              baseOptions: { modelAssetPath: MODEL_URL, delegate },
              runningMode: "VIDEO",
              numHands: 2,
            });
          landmarkerRef.current = (await make("GPU").catch(() =>
            make("CPU"),
          )) as unknown as Landmarker;
        }
        if (!cancelled) setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoUrl]);

  useEffect(() => {
    if (status !== "ready" || !videoUrl) return;
    const hold = new HoldTracker(state.holdMs);
    let lastTime = -1;
    let lastProgress = 0;
    const css = getComputedStyle(document.documentElement);
    const cMatch = css.getPropertyValue("--match").trim() || "#10B981";
    const cNeutral = css.getPropertyValue("--stage-foreground").trim() || "#F7F5F0";

    const drawHands = (hands: Point3[][], primaryIdx: number, matched: boolean) => {
      const canvas = canvasRef.current;
      const el = videoRef.current;
      if (!canvas || !el) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      if (hands.length === 0) return;

      const vw = el.videoWidth || 640;
      const vh = el.videoHeight || 480;
      const scale = Math.min(cw / vw, ch / vh);
      const ox = (cw - vw * scale) / 2;
      const oy = (ch - vh * scale) / 2;

      hands.forEach((raw, idx) => {
        const isPrimary = idx === primaryIdx;
        const pts = raw.map((p) => ({ x: p.x * vw * scale + ox, y: p.y * vh * scale + oy }));
        const color = isPrimary && matched ? cMatch : cNeutral;
        ctx.lineCap = "round";
        ctx.lineWidth = isPrimary ? 3 : 2.2;
        ctx.strokeStyle = color;
        ctx.globalAlpha = isPrimary ? 0.85 : 0.45;
        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = pts[a];
          const pb = pts[b];
          if (!pa || !pb) continue;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        }
        ctx.globalAlpha = isPrimary ? 1 : 0.65;
        pts.forEach((p, i) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, i === 0 ? 5.5 : isPrimary ? 4.2 : 3.2, 0, Math.PI * 2);
          ctx.fillStyle = fingerOfLandmark(i) >= 0 && isPrimary && matched ? cMatch : cNeutral;
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = "#0B0F12";
          ctx.stroke();
        });
      });
      ctx.globalAlpha = 1;
    };

    const tick = () => {
      rafRef.current = requestAnimationFrame(tick);
      const el = videoRef.current;
      const lm = landmarkerRef.current;
      if (!el || !lm || el.readyState < 2 || el.currentTime === lastTime) return;
      lastTime = el.currentTime;
      const now = el.currentTime * 1000;
      try {
        const result = lm.detectForVideo(el, performance.now());
        setHandsCount(result.landmarks.length);
        let idx = 0;
        if (handRef.current !== "both") {
          const wanted = handRef.current === "right" ? "Right" : "Left";
          const foundIdx = result.handedness.findIndex((h) => h[0]?.categoryName === wanted);
          if (foundIdx >= 0) idx = foundIdx;
        }
        const points = result.landmarks[idx];
        const world = result.worldLandmarks[idx];
        const curls = points ? computeCurls(world ?? points) : null;
        const found = curls ? bestMatch(curls, signsRef.current, tolRef.current) : null;
        const r = hold.update(found?.id ?? null, now);
        setCandidate((cur) => (cur === r.id ? cur : r.id));
        if (Math.abs(r.progress - lastProgress) > 0.08 || r.progress === 0 || r.progress === 1) {
          lastProgress = r.progress;
          setProgress(r.progress);
        }
        if (r.fired && r.id) {
          const id = r.id;
          setTokens((cur) => [...cur, id]);
        }
        drawHands(result.landmarks, idx, Boolean(found));
      } catch {
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [status, videoUrl, state.holdMs]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      landmarkerRef.current?.close();
    },
    [],
  );

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused || el.ended) {
      if (el.ended) el.currentTime = 0;
      void el.play();
    } else {
      el.pause();
    }
  };

  const replay = () => {
    const el = videoRef.current;
    if (!el) return;
    setTokens([]);
    el.currentTime = 0;
    void el.play();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-6">
      <Card className="min-w-0 p-4 sm:p-5">
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
          className="sr-only"
          aria-label={t1("chooseVideo")}
          onChange={(e) => {
            const next = e.target.files?.[0];
            e.target.value = "";
            if (next) setFile(next);
          }}
        />

        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[2px] border border-[#253037] bg-[#0B0F12] text-stage-foreground">
          {[
            "left-3 top-3 border-l border-t",
            "right-3 top-3 border-r border-t",
            "left-3 bottom-3 border-l border-b",
            "right-3 bottom-3 border-r border-b",
          ].map((pos) => (
            <span
              key={pos}
              className={cn("pointer-events-none absolute z-10 size-4 border-[#E5C07B]/50", pos)}
              aria-hidden="true"
            />
          ))}
          {videoUrl ? (
            <>
              <video
                ref={videoRef}
                src={videoUrl}
                playsInline
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onError={() => setStatus("error")}
                className="absolute inset-0 size-full object-contain"
              />
              <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full" />
              {status === "loading" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stage/80 backdrop-blur-xs">
                  <Loader2 className="size-7 animate-spin text-primary" />
                  <p className="text-sm text-stage-muted">{t1("analyzingMedia")}</p>
                </div>
              )}
              {status === "ready" && (
                <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4">
                  <span
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-4 text-xs font-semibold backdrop-blur-sm",
                      candidate ? "bg-stage-foreground text-stage" : "bg-stage/75 text-stage-muted",
                    )}
                  >
                    <HoldRing progress={progress} size={30} />
                    <span className="font-sans">
                      {candidate ? candidate.replace(/_/g, " ")
                        : `${t1("handsDetectedLabel")}: ${handsCount}`}
                    </span>
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <Film className="size-9 text-muted-foreground" strokeWidth={1.5} />
              <p className="max-w-xs text-sm leading-relaxed text-stage-muted">
                {t1("videoEmptyPrompt")}
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className={btn.primary}
              >
                {t1("chooseVideo")}
              </button>
            </div>
          )}
        </div>

        {status === "error" && (
          <p className="mt-3 text-sm text-adjust-ink" role="alert">
            {t1("mediaLoadError")}
          </p>
        )}

        {videoUrl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                disabled={status !== "ready"}
                className={btn.primary}
              >
                {playing ? t1("pauseVideo") : t1("playVideo")}
              </button>
              <button
                type="button"
                onClick={replay}
                disabled={status !== "ready"}
                className={btn.ghost}
              >
                {t1("replayVideo")}
              </button>
            </div>
            <button type="button" onClick={() => inputRef.current?.click()} className={btn.ghost}>
              {t1("chooseVideo")}
            </button>
          </div>
        )}
      </Card>

      <Card className="min-w-0 self-start p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">{t("tokens")}</h2>
          {tokens.length > 0 && (
            <button
              type="button"
              className={cn(btn.quiet, "px-3 py-1.5")}
              onClick={() => setTokens([])}
            >
              {t("clear")}
            </button>
          )}
        </div>
        {file && <p className="mt-1 truncate text-xs text-muted-foreground">{file.name}</p>}
        {tokens.length === 0 ? (
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t("tokensEmpty")}</p>
        ) : (
          <>
            <ul className="mt-3 flex flex-wrap gap-2">
              {tokens.map((id, i) => (
                <li
                  key={`${id}-${i}`}
                  className="fade-up inline-flex items-center rounded-full border border-match/30 bg-match-soft pl-4 text-sm font-semibold tracking-wide text-match-ink"
                >
                  {id.replace(/_/g, " ")}
                  <button
                    type="button"
                    aria-label={`${t("remove")}: ${id}`}
                    onClick={() => setTokens((cur) => cur.filter((_, idx) => idx !== i))}
                    className="tap ml-1 inline-flex size-10 items-center justify-center rounded-full hover:bg-match/10"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-5 rounded-[2px] border border-[#253037] bg-background px-4 py-4">
              <p className="text-xs font-medium text-muted-foreground">{t("line")}</p>
              <p
                className="mt-1 text-2xl font-bold leading-snug tracking-tight text-foreground"
                aria-live="polite"
              >
                {line}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className={btn.primary}
                onClick={() => {
                  void speakText(line, {
                    lang: sayLang === "bm" ? "bm" : "en",
                    voice: state.kokoroVoice,
                    speed: state.speechRate,
                  }).then((res) => setSpeakNote(!res.ok));
                }}
              >
                {t("speak")}
              </button>
            </div>
            {speakNote && (
              <p className="mt-2 text-xs text-adjust-ink" role="status">
                {t("speakUnsupported")}
              </p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
