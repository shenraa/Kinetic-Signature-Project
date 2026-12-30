import type { Curls, Sign } from "./types";

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export const MATCH_TOLERANCE = 15;
export const HOLD_MS = 500;
export const FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;

/** Landmark indices per finger: base joint to fingertip. */
export const FINGER_JOINTS: readonly (readonly [number, number, number, number])[] = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

export const HAND_CONNECTIONS: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/** Which finger (0-4) a landmark belongs to, or -1 for the wrist. */
export function fingerOfLandmark(index: number): number {
  return index === 0 ? -1 : Math.floor((index - 1) / 4);
}

function angleBetween(a: Point3, b: Point3, c: Point3, d: Point3): number {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = d.x - c.x;
  const vy = d.y - c.y;
  const vz = d.z - c.z;
  const lu = Math.hypot(ux, uy, uz);
  const lv = Math.hypot(vx, vy, vz);
  if (lu === 0 || lv === 0) return 0;
  const cos = Math.min(1, Math.max(-1, (ux * vx + uy * vy + uz * vz) / (lu * lv)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Curl of each finger in degrees: the angle between the finger's first bone and its
 * last bone. 0 is a straight finger, about 160 is fully folded.
 */
export function computeCurls(landmarks: readonly Point3[]): Curls | null {
  if (landmarks.length < 21) return null;
  const out: number[] = [];
  for (const [a, b, c, d] of FINGER_JOINTS) {
    const pa = landmarks[a];
    const pb = landmarks[b];
    const pc = landmarks[c];
    const pd = landmarks[d];
    if (!pa || !pb || !pc || !pd) return null;
    out.push(Math.round(angleBetween(pa, pb, pc, pd)));
  }
  return out as Curls;
}

export function curlErrors(live: Curls, target: Curls): Curls {
  return live.map((v, i) => Math.abs(v - (target[i] ?? 0))) as Curls;
}

export function isMatch(live: Curls, target: Curls, tolerance = MATCH_TOLERANCE): boolean {
  return curlErrors(live, target).every((e) => e < tolerance);
}

/** The sign whose five targets are all within tolerance; the closest one if several are. */
export function bestMatch(live: Curls, signs: readonly Sign[], tolerance = MATCH_TOLERANCE): Sign | null {
  let best: Sign | null = null;
  let bestTotal = Infinity;
  for (const sign of signs) {
    const errors = curlErrors(live, sign.fingerCurls);
    if (!errors.every((e) => e < tolerance)) continue;
    const total = errors.reduce((a, b) => a + b, 0);
    if (total < bestTotal) {
      best = sign;
      bestTotal = total;
    }
  }
  return best;
}

/**
 * Fires once when the same candidate has been held continuously for HOLD_MS.
 * It will not fire again for that candidate until the hand lets go of it.
 */
export class HoldTracker {
  private candidate: string | null = null;
  private since = 0;
  private fired = false;

  constructor(private readonly holdMs = HOLD_MS) {}

  update(candidate: string | null, now: number): { id: string | null; progress: number; fired: boolean } {
    if (candidate !== this.candidate) {
      this.candidate = candidate;
      this.since = now;
      this.fired = false;
    }
    if (!candidate) return { id: null, progress: 0, fired: false };
    const progress = Math.min(1, (now - this.since) / this.holdMs);
    if (progress >= 1 && !this.fired) {
      this.fired = true;
      return { id: candidate, progress: 1, fired: true };
    }
    return { id: candidate, progress, fired: false };
  }

  reset() {
    this.candidate = null;
    this.fired = false;
  }
}

const GUIDE_FINGERS = [
  { base: [37, 50], dir: -9, len: [17, 11, 9] },
  { base: [48, 46], dir: -2, len: [19, 12, 9] },
  { base: [58, 48], dir: 5, len: [17, 11, 9] },
  { base: [67, 54], dir: 14, len: [13, 9, 8] },
] as const;

/**
 * 21 landmark positions (0-100 box) for a hand guide drawn from five curl angles.
 * Drawn as a right hand, palm to the viewer; `mirrored` flips it for left-handed signers.
 */
export function guideLandmarks(curls: Curls, mirrored: boolean): { x: number; y: number }[] {
  const rad = (d: number) => (d * Math.PI) / 180;
  const pts: { x: number; y: number }[] = [{ x: 50, y: 92 }];
  const t = curls[0];
  let x = 37;
  let y = 80;
  pts.push({ x, y });
  const thumbLen = [12, 11, 10];
  const thumbDirs = [-58, -58 + t * 0.9, -58 + t * 1.9];
  thumbLen.forEach((len, i) => {
    const d = rad(thumbDirs[i] ?? 0);
    x += Math.sin(d) * len;
    y -= Math.cos(d) * len;
    pts.push({ x, y });
  });
  GUIDE_FINGERS.forEach((f, fi) => {
    const c = curls[fi + 1] ?? 0;
    const tilt = [c * 0.3, c * 0.9, c * 1.3];
    let fx: number = f.base[0];
    let fy: number = f.base[1];
    pts.push({ x: fx, y: fy });
    f.len.forEach((len, i) => {
      const reach = len * Math.cos(rad(tilt[i] ?? 0));
      const d = rad(f.dir);
      fx += Math.sin(d) * reach;
      fy -= Math.cos(d) * reach;
      pts.push({ x: fx, y: fy });
    });
  });
  return mirrored ? pts.map((p) => ({ x: 100 - p.x, y: p.y })) : pts;
}
