import { Image as ImageIcon, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import {
  bestMatch,
  computeCurls,
  curlErrors,
  fingerOfLandmark,
  FINGERS,
  HAND_CONNECTIONS,
  type Point3,
} from "@/lib/kinesign/engine/hand";
import { getSignLabel, primary, type StringKey } from "@/lib/kinesign/i18n/i18n";
import { useApp } from "@/lib/kinesign/store";
import { MODEL_URL, WASM_URL } from "@/lib/kinesign/ai/tracker";
import type { Curls, Sign } from "@/lib/kinesign/types";

import { btn } from "@/components/kinesign/studio/StudioPrimitives";

interface StaticLandmarker {
  detect: (image: HTMLImageElement) => {
    landmarks: Point3[][];
    worldLandmarks: Point3[][];
    handedness: { categoryName: string }[][];
  };
  close: () => void;
}

const FINGER_KEYS: StringKey[] = ["fThumb", "fIndex", "fMiddle", "fRing", "fPinky"];

export function MediaImageView() {
  const { state, lang, showEnSubtitle, t1, pendingMedia, setPendingMedia, focusSign } = useApp();
  const [file, setFile] = useState<File | null>(() =>
    pendingMedia?.kind === "image" ? pendingMedia.file : null,
  );
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [handsCount, setHandsCount] = useState(0);
  const [curls, setCurls] = useState<Curls | null>(null);
  const [matched, setMatched] = useState<Sign | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const landmarkerRef = useRef<StaticLandmarker | null>(null);
  const detectedRef = useRef<Point3[][]>([]);

  useEffect(() => {
    if (pendingMedia?.kind === "image") {
      setFile(pendingMedia.file);
      setPendingMedia(null);
    }
  }, [pendingMedia, setPendingMedia]);

  useEffect(() => {
    if (!file) {
      setImgUrl(null);
      setStatus("idle");
      return;
    }
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    setStatus("loading");
    setHandsCount(0);
    setCurls(null);
    setMatched(null);
    detectedRef.current = [];
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(
    () => () => {
      landmarkerRef.current?.close();
    },
    [],
  );

  const drawLandmarks = (hands: Point3[][], hasMatch: boolean) => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw === 0 || ch === 0) return;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (hands.length === 0) return;

    const iw = img.naturalWidth || 1;
    const ih = img.naturalHeight || 1;
    const scale = Math.min(cw / iw, ch / ih);
    const ox = (cw - iw * scale) / 2;
    const oy = (ch - ih * scale) / 2;

    const css = getComputedStyle(document.documentElement);
    const cMatch = css.getPropertyValue("--match").trim() || "#10B981";
    const cNeutral = css.getPropertyValue("--stage-foreground").trim() || "#F7F5F0";

    hands.forEach((raw, idx) => {
      const isPrimary = idx === 0;
      const pts = raw.map((p) => ({ x: p.x * iw * scale + ox, y: p.y * ih * scale + oy }));
      ctx.lineCap = "round";
      ctx.lineWidth = isPrimary ? 3 : 2.2;
      ctx.strokeStyle = isPrimary && hasMatch ? cMatch : cNeutral;
      ctx.globalAlpha = isPrimary ? 0.85 : 0.5;
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = pts[a];
        const pb = pts[b];
        if (!pa || !pb) continue;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
      ctx.globalAlpha = isPrimary ? 1 : 0.7;
      pts.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, i === 0 ? 5.5 : isPrimary ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fillStyle = fingerOfLandmark(i) >= 0 && isPrimary && hasMatch ? cMatch : cNeutral;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "#0B0F12";
        ctx.stroke();
      });
    });
    ctx.globalAlpha = 1;
  };

  const analyzeImage = async () => {
    const img = imgRef.current;
    if (!img) return;
    setStatus("loading");
    try {
      if (!landmarkerRef.current) {
        const vision = await import("@mediapipe/tasks-vision");
        const files = await vision.FilesetResolver.forVisionTasks(WASM_URL);
        const make = (delegate: "GPU" | "CPU") =>
          vision.HandLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate },
            runningMode: "IMAGE",
            numHands: 2,
          });
        landmarkerRef.current = (await make("GPU").catch(() =>
          make("CPU"),
        )) as unknown as StaticLandmarker;
      }
      const result = landmarkerRef.current.detect(img);
      detectedRef.current = result.landmarks;
      setHandsCount(result.landmarks.length);
      const primaryPts = result.landmarks[0];
      const worldPts = result.worldLandmarks[0];
      const liveCurls = primaryPts ? computeCurls(worldPts ?? primaryPts) : null;
      const hit = liveCurls ? bestMatch(liveCurls, state.signs, state.matchTolerance) : null;
      setCurls(liveCurls);
      setMatched(hit);
      drawLandmarks(result.landmarks, Boolean(hit));
      setStatus("done");
    } catch {
      setStatus("error");
    }
  };

  useEffect(() => {
    const onResize = () => {
      if (status === "done") drawLandmarks(detectedRef.current, Boolean(matched));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [status, matched]);

  const errors = matched && curls ? curlErrors(curls, matched.fingerCurls) : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-10">
      <div className="min-w-0">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          className="sr-only"
          aria-label={t1("chooseImage")}
          onChange={(e) => {
            const next = e.target.files?.[0];
            e.target.value = "";
            if (next) setFile(next);
          }}
        />

        <div className="relative aspect-[4/3] w-full overflow-hidden border border-[#232D33] bg-[#0B0F12] text-stage-foreground">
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
          {imgUrl ? (
            <>
              <img
                ref={imgRef}
                src={imgUrl}
                alt={file?.name ?? "Uploaded hand pose"}
                onLoad={() => void analyzeImage()}
                onError={() => setStatus("error")}
                className="absolute inset-0 size-full object-contain"
              />
              <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full" />
              {status === "loading" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0E1316]/85">
                  <Loader2 className="size-6 animate-spin text-[#E5C07B]" />
                  <p className="text-sm text-[#8FA8B8]">{t1("analyzingMedia")}</p>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <ImageIcon className="size-8 text-[#8FA8B8]" strokeWidth={1.5} />
              <p className="max-w-xs text-sm leading-relaxed text-[#8FA8B8]">
                {t1("imageEmptyPrompt")}
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className={btn.primary}
              >
                {t1("chooseImage")}
              </button>
            </div>
          )}
        </div>

        {imgUrl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="truncate font-sans text-xs text-[#8FA8B8]">{file?.name}</span>
            <button type="button" onClick={() => inputRef.current?.click()} className={btn.ghost}>
              {t1("chooseImage")}
            </button>
          </div>
        )}
      </div>

      <section className="min-w-0 self-start border-t border-[#232D33] pt-5 lg:border-t-0 lg:pt-0">
        <h2 className="border-b border-[#232D33] pb-3 text-sm font-semibold text-[#F7F5F0]">
          {t1("detectedSignLabel")}
        </h2>

        {status === "error" ? (
          <p className="mt-4 text-sm text-adjust-ink" role="alert">
            {t1("mediaLoadError")}
          </p>
        ) : status === "loading" ? (
          <p className="mt-4 text-sm text-[#8FA8B8]">{t1("analyzingMedia")}</p>
        ) : status !== "done" ? (
          <p className="mt-4 text-sm leading-relaxed text-[#8FA8B8]">{t1("imageEmptyPrompt")}</p>
        ) : handsCount === 0 ? (
          <p className="mt-4 text-sm leading-relaxed text-[#8FA8B8]">{t1("noHandDetected")}</p>
        ) : (
          <div className="mt-4 space-y-6">
            <p className="text-xs font-medium text-[#8FA8B8]">
              {t1("handsDetectedLabel")}:{" "}
              <span className="font-sans font-semibold tabular-nums text-[#F7F5F0]">
                {handsCount}
              </span>
            </p>

            {matched ? (
              <div className="bg-match-soft px-5 py-5">
                <p className="text-3xl font-semibold tracking-tight text-[#F7F5F0]">
                  {matched.id.replace(/_/g, " ")}
                </p>
                <p className="mt-1 text-sm text-match-ink">
                  {getSignLabel(lang, matched, showEnSubtitle)}
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    className={btn.primary}
                    onClick={() => focusSign(matched.id)}
                  >
                    {t1("practiceSign")}
                  </button>
                </div>
              </div>
            ) : (
              <p className="bg-[#141A1E] px-4 py-3.5 text-sm leading-relaxed text-[#8FA8B8]">
                {t1("noVerifiedMatch")}
              </p>
            )}

            {curls && (
              <div>
                <p className="mb-2 text-xs font-medium text-[#8FA8B8]">{t1("curlAngles")}</p>
                <ul className="divide-y divide-[#232D33] border-b border-t border-[#232D33]">
                  {FINGERS.map((f, i) => {
                    const err = errors?.[i];
                    const good = err !== undefined && err < state.matchTolerance;
                    return (
                      <li
                        key={f}
                        className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-baseline gap-4 py-2.5"
                      >
                        <span className="truncate text-xs font-medium capitalize text-[#8FA8B8]">
                          {primary(lang, FINGER_KEYS[i] ?? "fIndex").replace(/ finger|jari /, "")}
                        </span>
                        <span
                          className={cn(
                            "font-sans text-sm font-semibold tabular-nums",
                            err === undefined ? "text-[#F7F5F0]"
                              : good ? "text-match-ink"
                                : "text-adjust-ink",
                          )}
                        >
                          {curls[i]}°
                        </span>
                        {matched ? (
                          <span className="font-sans text-xs tabular-nums text-[#8FA8B8]">
                            → {matched.fingerCurls[i]}°
                          </span>
                        ) : (
                          <span />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
