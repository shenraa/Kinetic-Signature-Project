import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { kineSignClassifier, type PredictionResult } from "@/lib/kinesign/ai/gestureClassifier";
import { computeCurls, type Point3 } from "@/lib/kinesign/engine/hand";
import type { Curls, Hand } from "@/lib/kinesign/types";

export const WASM_URL = "/mediapipe";
export const MODEL_URL = "/mediapipe/hand_landmarker.task";

export type CameraStatus = "idle" | "loading" | "ready" | "denied" | "unsupported" | "error";

export interface HandFrame {
  /** 21 points in camera-image coordinates (0-1) for the dominant hand, not mirrored. */
  landmarks: Point3[] | null;
  /** All detected hands (up to 2) in camera-image coordinates (0-1), not mirrored. */
  hands: Point3[][];
  curls: Curls | null;
  /** Live neural model prediction from the 30x141 sliding window (when /ml/model.json is loaded). */
  mlPrediction: PredictionResult | null;
  time: number;
}

const EMPTY: HandFrame = {
  landmarks: null,
  hands: [],
  curls: null,
  mlPrediction: null,
  time: 0,
};

interface TrackerCtx {
  status: CameraStatus;
  stream: MediaStream | null;
  start: () => Promise<void>;
  stop: () => void;
  getFrame: () => HandFrame;
  subscribe: (fn: (frame: HandFrame) => void) => () => void;
}

const TrackerContext = createContext<TrackerCtx | null>(null);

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

export function TrackerProvider({
  hand,
  cameraDeviceId = "",
  children,
}: {
  hand: Hand;
  cameraDeviceId?: string;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);

  const frameRef = useRef<HandFrame>(EMPTY);
  const listeners = useRef(new Set<(f: HandFrame) => void>());
  const landmarker = useRef<Landmarker | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const raf = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const startSeqRef = useRef(0);
  const startingRef = useRef(false);
  const handRef = useRef(hand);
  handRef.current = hand;

  const deviceIdRef = useRef(cameraDeviceId);
  deviceIdRef.current = cameraDeviceId;

  const prevDeviceIdRef = useRef(cameraDeviceId);
  const latestMlRef = useRef<PredictionResult | null>(null);

  const publish = useCallback((frame: HandFrame) => {
    frameRef.current = frame;
    listeners.current.forEach((fn) => fn(frame));
  }, []);

  useEffect(() => {
    void kineSignClassifier.init("/ml/model.json", "/ml/labels.json");
  }, []);

  const stop = useCallback(() => {
    startSeqRef.current++;
    startingRef.current = false;

    cancelAnimationFrame(raf.current);
    raf.current = 0;

    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    if (video.current) {
      video.current.pause();
      video.current.srcObject = null;
    }

    kineSignClassifier.resetBuffer();
    latestMlRef.current = null;

    setStream(null);
    setStatus("idle");
    publish(EMPTY);
  }, [publish]);

  useEffect(() => {
    if (prevDeviceIdRef.current !== cameraDeviceId) {
      prevDeviceIdRef.current = cameraDeviceId;

      if (streamRef.current || startingRef.current) {
        stop();
      }
    }
  }, [cameraDeviceId, stop]);

  const start = useCallback(async () => {
    if (streamRef.current || startingRef.current) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unsupported");
      return;
    }

    const mine = ++startSeqRef.current;
    startingRef.current = true;
    setStatus("loading");

    let media: MediaStream;

    try {
      const deviceId = deviceIdRef.current;

      const videoConstraints: MediaTrackConstraints = deviceId
        ? {
            deviceId: { exact: deviceId },
            width: { ideal: 640 },
            height: { ideal: 480 },
          }
        : {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          };

      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
      } catch (innerErr) {
        if (!deviceId) throw innerErr;

        media = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      }
    } catch (err) {
      if (mine !== startSeqRef.current) return;

      startingRef.current = false;

      const name = err instanceof DOMException ? err.name : "";

      setStatus(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
      return;
    }

    if (mine !== startSeqRef.current) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }

    streamRef.current = media;

    try {
      if (!landmarker.current) {
        const vision = await import("@mediapipe/tasks-vision");
        const files = await vision.FilesetResolver.forVisionTasks(WASM_URL);

        const make = (delegate: "GPU" | "CPU") =>
          vision.HandLandmarker.createFromOptions(files, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate,
            },
            runningMode: "VIDEO",
            numHands: 2,
          });

        landmarker.current = (await make("GPU").catch(() => make("CPU"))) as unknown as Landmarker;
      }

      if (mine !== startSeqRef.current) {
        media.getTracks().forEach((t) => t.stop());

        if (streamRef.current === media) {
          streamRef.current = null;
        }

        return;
      }

      const el = video.current ?? document.createElement("video");

      el.muted = true;
      el.playsInline = true;
      el.srcObject = media;
      video.current = el;

      await el.play();
    } catch {
      media.getTracks().forEach((t) => t.stop());

      if (streamRef.current === media) {
        streamRef.current = null;
      }

      if (mine === startSeqRef.current) {
        startingRef.current = false;
        setStatus("error");
      }

      return;
    }

    if (mine !== startSeqRef.current || streamRef.current !== media) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }

    startingRef.current = false;
    setStream(media);
    setStatus("ready");

    let lastTime = -1;

    const loop = () => {
      if (mine !== startSeqRef.current) return;

      raf.current = requestAnimationFrame(loop);

      const el = video.current;
      const lm = landmarker.current;

      if (!el || !lm || el.readyState < 2 || el.currentTime === lastTime) {
        return;
      }

      lastTime = el.currentTime;
      const now = performance.now();
      if (el.currentTime === (el as HTMLVideoElement & { _lastVt?: number })._lastVt) return;
      (el as HTMLVideoElement & { _lastVt?: number })._lastVt = el.currentTime;

      try {
        const result = lm.detectForVideo(el, now);

        let index = 0;

        if (handRef.current !== "both") {
          const wanted = handRef.current === "right" ? "Left" : "Right";
          const foundIdx = result.handedness.findIndex((h) => h[0]?.categoryName === wanted);

          if (foundIdx >= 0) index = foundIdx;
        }

        const points = result.landmarks[index];
        const world = result.worldLandmarks[index];

        if (!points) {
          latestMlRef.current = null;

          publish({
            landmarks: null,
            hands: [],
            curls: null,
            mlPrediction: null,
            time: now,
          });

          return;
        }

        let signerLeft: Point3[] | null = null;
        let signerRight: Point3[] | null = null;

        result.landmarks.forEach((lmPts, idx) => {
          const cat = result.handedness[idx]?.[0]?.categoryName;

          if (cat === "Left") signerRight = lmPts;
          else if (cat === "Right") signerLeft = lmPts;
        });

        void kineSignClassifier
          .pushFrame(
            {
              leftHand: signerLeft,
              rightHand: signerRight,
            },
            {
              stride: 4,
              minConfidence: 0.65,
            },
          )
          .then((pred) => {
            if (pred) latestMlRef.current = pred;
          });

        publish({
          landmarks: points,
          hands: result.landmarks,
          curls: computeCurls(world ?? points),
          mlPrediction: latestMlRef.current,
          time: now,
        });
      } catch {
      }
    };

    raf.current = requestAnimationFrame(loop);
  }, [publish]);

  useEffect(
    () => () => {
      startSeqRef.current++;
      startingRef.current = false;

      cancelAnimationFrame(raf.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;

      landmarker.current?.close();
      landmarker.current = null;
    },
    [],
  );

  const value = useMemo<TrackerCtx>(
    () => ({
      status,
      stream,
      start,
      stop,
      getFrame: () => frameRef.current,
      subscribe: (fn) => {
        listeners.current.add(fn);

        return () => {
          listeners.current.delete(fn);
        };
      },
    }),
    [status, stream, start, stop],
  );

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
}

export function useTracker(): TrackerCtx {
  const ctx = useContext(TrackerContext);

  if (!ctx) {
    throw new Error("useTracker must be used inside TrackerProvider");
  }

  return ctx;
}

/** Live finger curls, refreshed about 12 times a second so the page stays calm. */
export function useLiveCurls(): {
  curls: Curls | null;
  hasHand: boolean;
} {
  const { subscribe } = useTracker();

  const [snap, setSnap] = useState<{
    curls: Curls | null;
    hasHand: boolean;
  }>({
    curls: null,
    hasHand: false,
  });

  useEffect(() => {
    let last = 0;

    return subscribe((frame) => {
      if (frame.time - last < 80 && frame.curls) return;

      last = frame.time;

      setSnap((prev) =>
        prev.curls === null && frame.curls === null
          ? prev
          : {
              curls: frame.curls,
              hasHand: frame.curls !== null,
            },
      );
    });
  }, [subscribe]);

  return snap;
}
