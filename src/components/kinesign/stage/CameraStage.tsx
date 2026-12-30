import { CameraOff, Loader2 } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { curlErrors, fingerOfLandmark, HAND_CONNECTIONS } from "@/lib/kinesign/engine/hand";
import { useApp } from "@/lib/kinesign/store";
import { useTracker } from "@/lib/kinesign/ai/tracker";
import type { Curls } from "@/lib/kinesign/types";

/**
 * The camera view: live video (or dots only on a dark canvas in privacy mode) with the
 * 21 hand landmarks drawn on top. With a target, each finger is green when it is within
 * 15 degrees and amber when it needs adjusting.
 */
export function CameraStage({
  target,
  className,
  children,
}: {
  target?: Curls | null;
  className?: string;
  children?: ReactNode;
}) {
  const { state, t } = useApp();
  const { status, stream, start, stop, subscribe } = useTracker();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef<Curls | null>(target ?? null);
  targetRef.current = target ?? null;
  const privacy = state.privacyDots;
  const mirror = state.cameraMirror;
  const mirrorRef = useRef(mirror);
  mirrorRef.current = mirror;
  const toleranceRef = useRef(state.matchTolerance);
  toleranceRef.current = state.matchTolerance;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream, privacy, status]);

  useEffect(() => () => stop(), [stop]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || status !== "ready") return;
    const css = getComputedStyle(document.documentElement);
    const color = (name: string) => css.getPropertyValue(name).trim();
    const cMatch = color("--match");
    const cAdjust = color("--adjust");
    const cNeutral = color("--stage-foreground");
    return subscribe((frame) => {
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
      const handsToDraw =
        frame.hands.length > 0 ? frame.hands : frame.landmarks ? [frame.landmarks] : [];
      if (handsToDraw.length === 0) return;
      const settings = stream?.getVideoTracks()[0]?.getSettings();
      const vw = settings?.width ?? 640;
      const vh = settings?.height ?? 480;
      const scale = Math.max(cw / vw, ch / vh);
      const ox = (cw - vw * scale) / 2;
      const oy = (ch - vh * scale) / 2;
      const goal = targetRef.current;
      const tolerance = toleranceRef.current;
      const isMirrored = mirrorRef.current;
      const errors = goal && frame.curls ? curlErrors(frame.curls, goal) : null;

      handsToDraw.forEach((rawPoints) => {
        const isPrimary = rawPoints === frame.landmarks;
        const pts = rawPoints.map((p) => {
          const sx = p.x * vw * scale + ox;
          return { x: isMirrored ? cw - sx : sx, y: p.y * vh * scale + oy };
        });
        const tone = (finger: number) => {
          if (!isPrimary || !errors || finger < 0) return cNeutral;
          return (errors[finger] ?? 0) < tolerance ? cMatch : cAdjust;
        };
        ctx.lineCap = "round";
        ctx.lineWidth = isPrimary ? 2 : 1.5;
        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = pts[a];
          const pb = pts[b];
          if (!pa || !pb) continue;
          ctx.strokeStyle = tone(fingerOfLandmark(b));
          ctx.globalAlpha = isPrimary ? 0.85 : 0.45;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        }
        ctx.globalAlpha = isPrimary ? 1 : 0.65;
        pts.forEach((p, i) => {
          const isTip = i % 4 === 0 && i > 0;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isTip ? 3.2 : i === 0 ? 3.5 : 2.2, 0, Math.PI * 2);
          ctx.fillStyle = tone(fingerOfLandmark(i));
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = "#0B0F12";
          ctx.stroke();
        });
      });
      ctx.globalAlpha = 1;
    });
  }, [status, stream, subscribe]);

  const message =
    status === "denied" ? t("camDenied")
      : status === "error" ? t("camError")
        : status === "unsupported" ? t("camUnsupported")
          : t("camIdle");

  return (
    <div
      className={cn(
        "relative mx-auto flex-1 min-h-0 w-full overflow-hidden rounded-xl border border-[#253037] bg-[#0B0F12] text-stage-foreground",
        className,
      )}
    >
      {status === "ready" ? (
        <>
          {!privacy && (
            <video
              ref={videoRef}
              muted
              playsInline
              className={cn(
                "absolute inset-0 h-full w-full object-cover",
                mirror && "-scale-x-100",
              )}
            />
          )}
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full object-cover"
            data-testid="landmark-canvas"
          />
          <button
            type="button"
            onClick={stop}
            aria-label={t("stopCamera")}
            title={t("stopCamera")}
            className="tap absolute right-3 top-3 z-20 inline-flex size-10 items-center justify-center rounded-[2px] border border-[#253037] bg-[#0B0F12]/85 text-stage-foreground transition-colors hover:border-[#E5C07B]/60 hover:bg-[#0B0F12] max-md:size-11"
          >
            <CameraOff className="size-4" strokeWidth={1.75} />
          </button>
          {privacy && (
            <span className="absolute left-3 top-3 z-10 font-sans text-xs font-medium tracking-normal text-[#8FA8B8]">
              {t("privacy")}
            </span>
          )}
          {children}
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 text-center">
          {status === "loading" ? (
            <>
              <Loader2 className="size-6 animate-spin text-[#E5C07B]/80" strokeWidth={1.5} />
              <p className="text-sm text-[#8FA8B8]">{t("camLoading")}</p>
            </>
          ) : (
            <>
              <p
                className={cn(
                  status === "idle" ? "max-w-xs text-xs leading-relaxed tracking-wide text-[#8FA8B8]/80"
                    : "max-w-xs text-sm leading-relaxed text-[#8FA8B8]",
                )}
                role={status === "idle" ? undefined : "alert"}
              >
                {message}
              </p>
              {status !== "unsupported" && (
                <button
                  type="button"
                  onClick={() => void start()}
                  className="tap inline-flex items-center justify-center rounded-[2px] bg-[#E5C07B] px-6 py-2.5 text-sm font-semibold text-[#0E1316] transition-colors hover:bg-[#ebd098]"
                >
                  {status === "idle" ? t("startCamera") : t("retry")}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
