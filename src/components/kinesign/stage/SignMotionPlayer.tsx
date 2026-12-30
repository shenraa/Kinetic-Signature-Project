import WORD_TRANSLATIONS from "@/data/wordTranslations.json";
import { FINGERSPELL_ALL_22, getNativeLetter } from "@/lib/kinesign/i18n/alphabetAll22.generated";
import { useApp } from "@/lib/kinesign/store";
import { GENERATED_GLOSS_LABELS, GENERATED_PAUSE_CONTROLS, GENERATED_PLAY_CONTROLS } from "@/lib/kinesign/i18n/quickSpeakGlosses.generated";
import { type MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Curls, Sign } from "@/lib/kinesign/types";
import { getCurrentTheme, subscribeTheme } from "@/lib/kinesign/store";
import {
  ASL_LETTER_CURLS,
  isFingerspelledToken,
  normalizeWordRoot,
  SIGN_PROCEDURAL_CURLS,
} from "@/lib/kinesign/engine/textToSignSequence";

export interface SignMotionPlayerProps {
  sign?: Sign | null;
  word?: string;
  /** Optional ordered sequence of sign gloss tokens for full-sentence playback */
  signQueue?: string[];
  /** Called only when the active queued word changes (never per frame) */
  onActiveWordChange?: (word: string, index: number) => void;
  langCode?: string;
  compact?: boolean;
  fill?: boolean;
  /** Live 141-element normalized landmark vector for real-time 60fps mirroring */
  liveFrame?: number[] | null;
  className?: string;
}

const BONES: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];

type HandRig = {
  palm: any;
  bones: any[];
  joints: any[];
};

const poseCache = new Map<string, Record<string, number[][]>>();

const RELAXED_CURLS: Curls = [26, 28, 36, 46, 56];

export type ThumbPlacement =
  | "side"
  | "across"
  | "under1"
  | "under2"
  | "under3"
  | "extended"
  | "opposed"
  | "pinch_index"
  | "pinch_all"
  | "touch_middle"
  | "between_im";

export type FingerJointCurls = readonly [number, number, number];

export type AslMotionPath = "static" | "j_arc" | "z_zigzag";

export type AslLetterPose = {
  letter: string;
  /** Exact [MCP, PIP, DIP] curl degrees for Thumb, Index, Middle, Ring, Pinky */
  fingers: readonly [
    FingerJointCurls,
    FingerJointCurls,
    FingerJointCurls,
    FingerJointCurls,
    FingerJointCurls,
  ];
  /** Per-finger abduction/splay offset in radians (- toward thumb, + toward pinky) */
  spread: readonly [number, number, number, number, number];
  thumb: ThumbPlacement;
  crossedIndexMiddle?: boolean;
  /** Extra wrist orientation offset in radians */
  wristRot: { pitch: number; yaw: number; roll: number };
  /** Explicit palm normal in mannequin root-local space */
  palmNormal: readonly [number, number, number];
  /** Optional explicit wrist-to-knuckles direction in root-local space (used for G, H, P, Q) */
  palmDir?: readonly [number, number, number];
  motionPath?: AslMotionPath;
  cueEn: string;
  cueBm: string;
};

/**
 * Explicit, anatomically accurate ASL A-Z fingerspelling handshape & motion map.
 * Includes distinct MCP/PIP/DIP curls, thumb placements (A, S, T, N, M, F, O, D, K),
 * horizontal wrist rotations (G, H), downward wrist tilts (P, Q), crossed index/middle (R),
 * hooked index (X), and dynamic wrist motion paths (J arc, Z zig-zag).
 */
export const ASL_ALPHABET_POSES: Record<string, AslLetterPose> = {
  A: {
    letter: "A",
    fingers: [
      [8, 10, 6],
      [82, 88, 66],
      [86, 90, 68],
      [86, 90, 68],
      [84, 88, 66],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "side",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.08, 0.04, 0.99],
    cueEn: "Closed fist with thumb resting straight up along side of index.",
    cueBm: "Genggam kemas dengan ibu jari tegak di sisi jari telunjuk.",
  },
  B: {
    letter: "B",
    fingers: [
      [42, 48, 36],
      [2, 2, 2],
      [2, 2, 2],
      [3, 3, 2],
      [4, 4, 3],
    ],
    spread: [0, 0.02, 0.01, -0.01, -0.02],
    thumb: "across",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.05, 0.99],
    cueEn: "Four fingers straight and pressed tight together; thumb folded across palm.",
    cueBm: "Empat jari lurus rapat; ibu jari dilipat merentas tapak tangan.",
  },
  C: {
    letter: "C",
    fingers: [
      [24, 28, 20],
      [30, 36, 26],
      [32, 38, 26],
      [32, 38, 26],
      [30, 36, 24],
    ],
    spread: [0, -0.02, 0, 0.02, 0.03],
    thumb: "opposed",
    wristRot: { pitch: 0.04, yaw: 0, roll: 0 },
    palmNormal: [0.92, 0.04, 0.39],
    cueEn: "Curved open hand turned sideways to show a clear C silhouette.",
    cueBm: "Tangan melengkung terbuka menghala ke sisi membentuk huruf C.",
  },
  D: {
    letter: "D",
    fingers: [
      [38, 36, 26],
      [0, 0, 0],
      [62, 68, 42],
      [66, 72, 44],
      [68, 72, 44],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "touch_middle",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [0.16, 0.04, 0.98],
    cueEn: "Index straight up while thumb meets middle/ring tips in a small loop.",
    cueBm: "Jari telunjuk lurus ke atas; ibu jari bertemu hujung jari tengah dan manis.",
  },
  E: {
    letter: "E",
    fingers: [
      [48, 54, 42],
      [72, 92, 68],
      [74, 94, 70],
      [74, 94, 70],
      [72, 90, 68],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "opposed",
    wristRot: { pitch: 0.04, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.06, 0.99],
    cueEn: "All four fingertips curled down tightly onto the tucked horizontal thumb.",
    cueBm: "Empat hujung jari dibengkokkan ke bawah di atas ibu jari yang dilipat.",
  },
  F: {
    letter: "F",
    fingers: [
      [36, 38, 28],
      [46, 56, 40],
      [2, 2, 2],
      [3, 3, 2],
      [4, 4, 3],
    ],
    spread: [0, 0, -0.06, 0.04, 0.14],
    thumb: "pinch_index",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.08, 0.04, 0.99],
    cueEn: "Thumb and index tips pinch in a ring; middle, ring, and pinky fan upward.",
    cueBm: "Ibu jari dan telunjuk mencubit bulat; tiga jari lain lurus mengembang.",
  },
  G: {
    letter: "G",
    fingers: [
      [10, 12, 8],
      [4, 4, 2],
      [84, 88, 66],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "extended",
    wristRot: { pitch: 0.02, yaw: 0, roll: 0 },
    palmNormal: [0.14, -0.18, -0.97],
    palmDir: [0.97, 0.12, 0.2],
    cueEn: "Horizontal wrist: index points sideways across body with thumb parallel.",
    cueBm: "Pergelangan mendatar: telunjuk menunjuk ke sisi selari dengan ibu jari.",
  },
  H: {
    letter: "H",
    fingers: [
      [44, 48, 34],
      [3, 3, 2],
      [4, 4, 2],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0.01, -0.01, 0, 0],
    thumb: "across",
    wristRot: { pitch: 0.02, yaw: 0, roll: 0 },
    palmNormal: [0.12, -0.14, -0.98],
    palmDir: [0.97, 0.08, 0.22],
    cueEn: "Horizontal wrist: index and middle pressed together pointing sideways.",
    cueBm: "Pergelangan mendatar: telunjuk dan tengah rapat menunjuk ke sisi.",
  },
  I: {
    letter: "I",
    fingers: [
      [44, 48, 32],
      [84, 88, 66],
      [86, 90, 68],
      [86, 90, 68],
      [0, 0, 0],
    ],
    spread: [0, 0, 0, 0, 0.04],
    thumb: "across",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.08, 0.04, 0.99],
    cueEn: "Pinky straight up; other fingers closed with thumb across palm.",
    cueBm: "Jari kelingking tegak; jari lain digenggam dengan ibu jari melintas.",
  },
  J: {
    letter: "J",
    fingers: [
      [44, 48, 32],
      [84, 88, 66],
      [86, 90, 68],
      [86, 90, 68],
      [0, 2, 0],
    ],
    spread: [0, 0, 0, 0, 0.05],
    thumb: "across",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.1, 0.04, 0.99],
    motionPath: "j_arc",
    cueEn: "Pinky up from I-shape, sweeping downward and curving into a J arc.",
    cueBm: "Bentuk I dengan kelingking melakar lengkok huruf J ke bawah dan naik.",
  },
  K: {
    letter: "K",
    fingers: [
      [18, 16, 10],
      [0, 0, 0],
      [18, 10, 6],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, -0.1, 0.06, 0, 0],
    thumb: "between_im",
    wristRot: { pitch: 0.02, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.06, 0.99],
    cueEn: "Index up, middle angled forward, thumb wedged cleanly between them.",
    cueBm: "Telunjuk tegak, jari tengah condong depan, ibu jari di celah keduanya.",
  },
  L: {
    letter: "L",
    fingers: [
      [0, 2, 0],
      [0, 0, 0],
      [86, 90, 68],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, -0.02, 0, 0, 0],
    thumb: "extended",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.04, 0.99],
    cueEn: "Index straight up and thumb extended outward at a crisp 90Â° L angle.",
    cueBm: "Telunjuk tegak dan ibu jari mendatar membentuk sudut 90Â° huruf L.",
  },
  M: {
    letter: "M",
    fingers: [
      [54, 52, 34],
      [78, 84, 52],
      [80, 86, 54],
      [80, 86, 54],
      [86, 90, 66],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "under3",
    wristRot: { pitch: 0.06, yaw: 0, roll: 0 },
    palmNormal: [-0.08, 0.04, 0.99],
    cueEn: "Closed fist with thumb tucked under three fingers (index, middle, ring).",
    cueBm: "Genggam dengan ibu jari diselit di bawah tiga jari (telunjuk, tengah, manis).",
  },
  N: {
    letter: "N",
    fingers: [
      [52, 50, 32],
      [78, 84, 52],
      [80, 86, 54],
      [86, 90, 66],
      [86, 90, 66],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "under2",
    wristRot: { pitch: 0.06, yaw: 0, roll: 0 },
    palmNormal: [-0.08, 0.04, 0.99],
    cueEn: "Closed fist with thumb tucked under two fingers (index and middle).",
    cueBm: "Genggam dengan ibu jari diselit di bawah dua jari (telunjuk dan tengah).",
  },
  O: {
    letter: "O",
    fingers: [
      [34, 36, 26],
      [48, 56, 42],
      [50, 58, 42],
      [50, 58, 42],
      [48, 56, 40],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "pinch_all",
    wristRot: { pitch: 0.02, yaw: 0, roll: 0 },
    palmNormal: [0.84, 0.06, 0.54],
    cueEn: "All four fingertips curve symmetrically to meet thumb tip in an O ring.",
    cueBm: "Keempat-empat hujung jari bertemu ibu jari membentuk bulatan O.",
  },
  P: {
    letter: "P",
    fingers: [
      [18, 16, 10],
      [4, 4, 2],
      [26, 14, 8],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, -0.08, 0.06, 0, 0],
    thumb: "between_im",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [0.06, -0.6, -0.8],
    palmDir: [0.22, -0.78, 0.58],
    cueEn: "Downward wrist tilt: K-handshape aimed forward and down.",
    cueBm: "Pergelangan condong ke bawah: bentuk huruf K menghala ke bawah.",
  },
  Q: {
    letter: "Q",
    fingers: [
      [10, 12, 8],
      [8, 6, 4],
      [86, 90, 68],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "extended",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [0.12, -0.42, -0.9],
    palmDir: [0.14, -0.9, 0.41],
    cueEn: "Downward wrist tilt: index and thumb point parallel toward the floor.",
    cueBm: "Pergelangan condong ke bawah: telunjuk dan ibu jari menghala ke lantai.",
  },
  R: {
    letter: "R",
    fingers: [
      [44, 48, 34],
      [2, 2, 2],
      [4, 4, 2],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0.06, -0.06, 0, 0],
    thumb: "across",
    crossedIndexMiddle: true,
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.04, 0.99],
    cueEn: "Index and middle fingers extended upright and tightly crossed over each other.",
    cueBm: "Jari telunjuk dan tengah lurus bersilang rapat ke atas.",
  },
  S: {
    letter: "S",
    fingers: [
      [46, 54, 38],
      [84, 90, 68],
      [86, 92, 70],
      [86, 92, 70],
      [84, 90, 68],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "across",
    wristRot: { pitch: 0.04, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.04, 0.99],
    cueEn: "Tight closed fist with thumb crossed squarely across the front of fingers.",
    cueBm: "Genggam erat dengan ibu jari melintas penuh di hadapan jari.",
  },
  T: {
    letter: "T",
    fingers: [
      [46, 44, 28],
      [80, 86, 56],
      [84, 90, 66],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "under1",
    wristRot: { pitch: 0.04, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.04, 0.99],
    cueEn: "Closed fist with thumb tucked under one finger (between index and middle).",
    cueBm: "Genggam dengan ibu jari diselit di bawah satu jari (celah telunjuk dan tengah).",
  },
  U: {
    letter: "U",
    fingers: [
      [44, 48, 34],
      [0, 0, 0],
      [0, 0, 0],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0.02, -0.02, 0, 0],
    thumb: "across",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.04, 0.99],
    cueEn: "Index and middle fingers straight up, pressed snugly side by side.",
    cueBm: "Jari telunjuk dan tengah lurus rapat ke atas.",
  },
  V: {
    letter: "V",
    fingers: [
      [44, 48, 34],
      [0, 0, 0],
      [0, 0, 0],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, -0.18, 0.18, 0, 0],
    thumb: "across",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.04, 0.99],
    cueEn: "Index and middle fingers straight up and spread apart into a crisp V.",
    cueBm: "Jari telunjuk dan tengah lurus terbuka membentuk huruf V.",
  },
  W: {
    letter: "W",
    fingers: [
      [46, 48, 32],
      [0, 0, 0],
      [0, 0, 0],
      [2, 2, 0],
      [82, 86, 60],
    ],
    spread: [0, -0.18, 0, 0.18, 0],
    thumb: "across",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.06, 0.04, 0.99],
    cueEn: "Index, middle, and ring spread evenly upward while thumb holds pinky down.",
    cueBm: "Tiga jari (telunjuk, tengah, manis) kembang ke atas membentuk W.",
  },
  X: {
    letter: "X",
    fingers: [
      [42, 46, 30],
      [24, 92, 74],
      [86, 90, 68],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "across",
    wristRot: { pitch: 0.04, yaw: 0, roll: 0 },
    palmNormal: [0.34, 0.08, 0.94],
    cueEn: "Index bent sharply into a hook; other fingers curled into fist.",
    cueBm: "Jari telunjuk dibengkokkan seperti cangkuk; jari lain digenggam.",
  },
  Y: {
    letter: "Y",
    fingers: [
      [0, 2, 0],
      [84, 88, 66],
      [86, 90, 68],
      [86, 90, 68],
      [0, 0, 0],
    ],
    spread: [0, 0, 0, 0, 0.18],
    thumb: "extended",
    wristRot: { pitch: 0, yaw: 0, roll: 0 },
    palmNormal: [-0.08, 0.04, 0.99],
    cueEn: "Thumb and pinky extended wide apart; middle three fingers closed.",
    cueBm: "Ibu jari dan kelingking terentang luas; tiga jari tengah digenggam.",
  },
  Z: {
    letter: "Z",
    fingers: [
      [42, 46, 32],
      [0, 0, 0],
      [86, 90, 68],
      [86, 90, 68],
      [86, 90, 68],
    ],
    spread: [0, 0, 0, 0, 0],
    thumb: "across",
    wristRot: { pitch: 0.14, yaw: 0, roll: 0 },
    palmNormal: [-0.08, 0.08, 0.99],
    motionPath: "z_zigzag",
    cueEn: "Index points forward, drawing a crisp top-diagonal-bottom Z zig-zag.",
    cueBm: "Telunjuk menunjuk ke hadapan sambil melakar zig-zag huruf Z.",
  },
};

export const ASL_LETTERS = Object.keys(ASL_ALPHABET_POSES);

export function getAslAggregateCurls(pose: AslLetterPose): Curls {
  return [
    Math.min(165, Math.round(pose.fingers[0][0] + pose.fingers[0][1] + pose.fingers[0][2] * 0.4)),
    Math.min(
      165,
      Math.round(pose.fingers[1][0] + pose.fingers[1][1] * 0.72 + pose.fingers[1][2] * 0.25),
    ),
    Math.min(
      165,
      Math.round(pose.fingers[2][0] + pose.fingers[2][1] * 0.72 + pose.fingers[2][2] * 0.25),
    ),
    Math.min(
      165,
      Math.round(pose.fingers[3][0] + pose.fingers[3][1] * 0.72 + pose.fingers[3][2] * 0.25),
    ),
    Math.min(
      165,
      Math.round(pose.fingers[4][0] + pose.fingers[4][1] * 0.72 + pose.fingers[4][2] * 0.25),
    ),
  ];
}

const THUMB_PLACEMENT_DELTAS: Record<
  ThumbPlacement,
  readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ]
> = {
  side: [
    [0.018, 0.024, 0.014],
    [0.006, 0.032, 0.008],
    [0.001, 0.028, 0.004],
  ],
  extended: [
    [0.034, 0.018, 0.008],
    [0.035, 0.01, 0.004],
    [0.03, 0.006, 0.002],
  ],
  across: [
    [-0.016, 0.022, 0.036],
    [-0.03, 0.016, 0.028],
    [-0.03, 0.008, 0.012],
  ],
  under1: [
    [-0.006, 0.028, 0.026],
    [-0.012, 0.03, 0.01],
    [-0.002, 0.026, 0.024],
  ],
  under2: [
    [-0.014, 0.024, 0.026],
    [-0.026, 0.026, 0.01],
    [-0.01, 0.028, 0.022],
  ],
  under3: [
    [-0.022, 0.02, 0.024],
    [-0.038, 0.022, 0.008],
    [-0.018, 0.026, 0.02],
  ],
  opposed: [
    [0.014, 0.018, 0.032],
    [0.0, 0.012, 0.028],
    [-0.018, 0.018, 0.014],
  ],
  pinch_index: [
    [0.004, 0.028, 0.03],
    [-0.006, 0.028, 0.024],
    [-0.008, 0.022, 0.014],
  ],
  pinch_all: [
    [0.008, 0.022, 0.034],
    [-0.008, 0.026, 0.028],
    [-0.016, 0.02, 0.014],
  ],
  touch_middle: [
    [-0.002, 0.026, 0.03],
    [-0.018, 0.028, 0.024],
    [-0.016, 0.016, 0.012],
  ],
  between_im: [
    [-0.004, 0.034, 0.018],
    [-0.016, 0.036, 0.008],
    [-0.01, 0.028, 0.018],
  ],
};

function writeAslHandLandmarks(
  f: number[],
  off: number,
  side: 1 | -1,
  wx: number,
  wy: number,
  wz: number,
  pose: AslLetterPose,
  blend = 1,
) {
  f[off] = wx;
  f[off + 1] = wy;
  f[off + 2] = wz;

  const mcpX = [-0.036, -0.026, -0.004, 0.018, 0.038];
  const mcpY = [0.032, 0.106, 0.114, 0.104, 0.09];
  const mcpZ = [0.012, 0, 0, 0, 0];
  const fingerScale = [0.8, 0.96, 1.04, 0.98, 0.8];
  const baseSegLens = [0.048, 0.038, 0.028];
  const thumbSideSign = -side; // +1 on right hand (thumb toward +X midline)

  for (let i = 0; i < 5; i++) {
    let px = wx + side * mcpX[i];
    let py = wy - mcpY[i];
    let pz = wz - mcpZ[i];

    const mcpIdx = off + (i * 4 + 1) * 3;
    f[mcpIdx] = px;
    f[mcpIdx + 1] = py;
    f[mcpIdx + 2] = pz;

    if (i === 0) {
      const deltas = THUMB_PLACEMENT_DELTAS[pose.thumb];
      const relaxedDeltas: readonly [number, number, number][] = [
        [0.018, 0.022, 0.012],
        [0.012, 0.026, 0.01],
        [0.006, 0.022, 0.008],
      ];
      for (let j = 0; j < 3; j++) {
        const td = deltas[j]!;
        const rd = relaxedDeltas[j]!;
        const dx = thumbSideSign * (rd[0] + (td[0] - rd[0]) * blend);
        const dy = rd[1] + (td[1] - rd[1]) * blend;
        const dz = rd[2] + (td[2] - rd[2]) * blend;
        px += dx;
        py -= dy;
        pz -= dz;
        const idx = off + (j + 2) * 3;
        f[idx] = px;
        f[idx + 1] = py;
        f[idx + 2] = pz;
      }
      continue;
    }

    const scale = fingerScale[i]!;
    const jointDegs = pose.fingers[i]!;
    const splay = (pose.spread[i] ?? 0) * blend;
    let cumAngle = 0;

    for (let j = 0; j < 3; j++) {
      const segLen = baseSegLens[j]! * scale;
      const targetRad = (Math.max(0, Math.min(115, jointDegs[j]!)) * Math.PI) / 180;
      const restRad =
        ((Math.max(0, RELAXED_CURLS[i] ?? 22) * Math.PI) / 180) *
        (j === 0 ? 0.35 : j === 1 ? 0.45 : 0.25);
      cumAngle += restRad + (targetRad - restRad) * blend;

      let dx = side * Math.sin(splay) * segLen;
      const dy = Math.cos(cumAngle) * Math.cos(splay) * segLen;
      let dz = Math.sin(cumAngle) * segLen;

      if (pose.crossedIndexMiddle) {
        if (i === 1) {
          dx -= thumbSideSign * 0.011 * blend;
          dz -= 0.005 * blend;
        } else if (i === 2) {
          dx += thumbSideSign * 0.011 * blend;
          dz += 0.008 * blend;
        }
      }

      px += dx;
      py -= dy;
      pz -= dz;

      const idx = off + (i * 4 + j + 2) * 3;
      f[idx] = px;
      f[idx + 1] = py;
      f[idx + 2] = pz;
    }
  }
}

function writeArticulatedHand(
  f: number[],
  off: number,
  side: 1 | -1,
  wx: number,
  wy: number,
  wz: number,
  curls: Curls,
  spreadScale = 1,
) {
  f[off] = wx;
  f[off + 1] = wy;
  f[off + 2] = wz;

  const mcpX = [-0.044, -0.026, -0.004, 0.018, 0.038];
  const mcpY = [0.042, 0.118, 0.126, 0.116, 0.102]; // upward in Three.js (+Y => subtracted from cur.y)
  const splayX = [-0.026, -0.008, 0, 0.007, 0.014];
  const fingerScale = [0.78, 0.96, 1.04, 0.98, 0.8];
  const baseSegLens = [0.058, 0.044, 0.034];

  for (let i = 0; i < 5; i++) {
    const rad = (Math.max(0, Math.min(165, curls[i] ?? 0)) * Math.PI) / 180;
    const isThumb = i === 0;

    let px = wx + side * mcpX[i];
    let py = wy - mcpY[i];
    let pz = wz;

    const mcpIdx = off + (i * 4 + 1) * 3;
    f[mcpIdx] = px;
    f[mcpIdx + 1] = py;
    f[mcpIdx + 2] = pz;

    const scale = fingerScale[i];
    const jointFactors = isThumb ? [0.35, 0.72, 1.05] : [0.42, 0.95, 1.38];

    for (let j = 0; j < 3; j++) {
      const segLen = baseSegLens[j] * scale;
      const theta = rad * jointFactors[j];
      const lat = side * splayX[i] * spreadScale * (isThumb ? 0.95 : j === 0 ? 0.55 : 0.25);

      const dxThree = lat;
      const dyThree = Math.cos(theta) * segLen * (isThumb ? 0.78 : 1);
      const dzThree = Math.sin(theta) * segLen;

      px += dxThree;
      py -= dyThree;
      pz -= dzThree; // +Z in Three.js (toward viewer/palm) = -Z in cur space

      const idx = off + (i * 4 + j + 2) * 3;
      f[idx] = px;
      f[idx + 1] = py;
      f[idx + 2] = pz;
    }
  }
}

function makeRestFrame(): number[] {
  const f = new Array<number>(141).fill(0);

  f[126] = 0;
  f[127] = -0.68;
  f[128] = -0.04;

  f[129] = 0.42;
  f[130] = -0.24;
  f[131] = 0;

  f[132] = -0.42;
  f[133] = -0.24;
  f[134] = 0;

  f[135] = 0.54;
  f[136] = 0.34;
  f[137] = -0.04;

  f[138] = -0.62;
  f[139] = 0.14;
  f[140] = -0.09;

  writeArticulatedHand(f, 0, 1, 0.44, 0.56, -0.06, RELAXED_CURLS, 0.85);
  writeArticulatedHand(f, 63, -1, -0.5, 0.18, -0.26, RELAXED_CURLS, 0.85);

  return f;
}

const REST = makeRestFrame();

/**
 * Signs where both hands actively shape and move together in the signing frame.
 * All other signs (including greetings, single-hand descriptors, and A-Z fingerspelling)
 * relax the non-dominant left arm down beside the hip/waist.
 */
const TWO_HANDED_SIGNS = new Set<string>([
  "HELP",
  "ASSISTANCE",
  "TOLONG",
  "MORE",
  "SIGN",
  "LANGUAGE",
  "COMMUNICATE",
  "BOOK",
  "OPEN",
  "CLOSE",
  "WORK",
  "SCHOOL",
  "FAMILY",
  "FRIEND",
  "SAME",
  "DIFFERENT",
  "CHANGE",
  "MEET",
  "BIG",
  "SMALL",
  "ALL",
  "MANY",
  "HOW",
  "HOW_MUCH",
  "WANT",
  "MAHU",
  "READ",
  "WRITE",
  "TYPE",
  "PLAY",
  "STOP",
  "FINISH",
  "WAIT",
  "TUNGGU",
  "TIME",
  "PAY",
  "MONEY",
  "GIVE",
  "MAKE",
  "CLEARLY",
  "REPEAT",
  "SLOWLY",
  "INSTRUCTIONS",
  "AMOUNT",
  "COUNTER",
  "HAPPY",
  "TIRED",
  "PENAT",
  "COLD",
  "AFRAID",
  "PAIN",
  "SAKIT",
  "LOVE",
]);

function isTwoHandedToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const upper = token.toUpperCase().trim();
  if (!upper || isFingerspelledToken(upper)) return false;
  const root = normalizeWordRoot(upper) || upper;
  return TWO_HANDED_SIGNS.has(upper) || TWO_HANDED_SIGNS.has(root);
}

type SignAnchorKind =
  | "chin_tap"
  | "thank_you"
  | "lips_tap"
  | "eat_pizza"
  | "drink"
  | "hot_mouth"
  | "forehead_tap"
  | "cheek_tap"
  | "hello_wave"
  | "shoulder_drop"
  | "chest_circle"
  | "chest_tap"
  | "chest_pull"
  | "heart_hold"
  | "point_up"
  | "point_down"
  | "point_out"
  | "move_left"
  | "move_right"
  | "come_in"
  | "push_forward"
  | "stop_chop"
  | "side_sweep"
  | "wrist_tap"
  | "sign_circle"
  | "head_nod"
  | "head_shake"
  | "fingerspell_hold"
  | "neutral";

type SignAnchorProfile = {
  kind: SignAnchorKind;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
};

function classifySignAnchor(sign?: Sign | null, word?: string): SignAnchorProfile {
  const tokens = [
    word ?? "",
    sign?.id ?? "",
    sign?.labelEn ?? "",
    sign?.labelBm ?? "",
    ...(sign?.keywords ?? []),
  ]
    .join(" ")
    .toLowerCase();
  const motion = (sign?.motion ?? "").toLowerCase();
  const has = (re: RegExp) => re.test(tokens) || re.test(motion);

  if (has(/\b(spell|fingerspell)\b/)) {
    return {
      kind: "fingerspell_hold",
      headPitch: 0.02,
      headYaw: 0,
      headRoll: 0.01,
      spinePitch: 0.01,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (has(/\b(pizza)\b/)) {
    return {
      kind: "eat_pizza",
      headPitch: 0.07,
      headYaw: 0.02,
      headRoll: 0.04,
      spinePitch: 0.02,
      spineYaw: 0,
      spineRoll: 0.01,
    };
  }
  if (
    has(/\b(terima\s*kasih|thank\s*you|thank_you|thanks|thank|thx|tq|makasih)\b/) ||
    (motion.includes("chin") && motion.includes("forward"))
  ) {
    return {
      kind: "thank_you",
      headPitch: 0.14,
      headYaw: 0,
      headRoll: 0.02,
      spinePitch: 0.06,
      spineYaw: 0,
      spineRoll: 0.01,
    };
  }
  if (has(/\b(air|water|ayer)\b/) || (motion.includes("chin") && motion.includes("tap"))) {
    return {
      kind: "chin_tap",
      headPitch: 0.04,
      headYaw: 0.02,
      headRoll: 0.08,
      spinePitch: 0.015,
      spineYaw: 0,
      spineRoll: 0.02,
    };
  }
  if (has(/\b(minum|drink|drinking|thirsty|haus|dahaga|cup)\b/)) {
    return {
      kind: "drink",
      headPitch: -0.07,
      headYaw: 0.02,
      headRoll: 0.05,
      spinePitch: -0.015,
      spineYaw: 0,
      spineRoll: 0.015,
    };
  }
  if (has(/\b(makan|eat|eating|food|makanan|hungry|lapar|meal)\b/) || motion.includes("lips")) {
    return {
      kind: "lips_tap",
      headPitch: 0.08,
      headYaw: 0,
      headRoll: 0.03,
      spinePitch: 0.03,
      spineYaw: 0,
      spineRoll: 0.01,
    };
  }
  if (
    has(/\b(panas|hot|burning|hangat|warm)\b/) ||
    (motion.includes("mouth") && motion.includes("away"))
  ) {
    return {
      kind: "hot_mouth",
      headPitch: -0.05,
      headYaw: -0.06,
      headRoll: 0.03,
      spinePitch: -0.025,
      spineYaw: -0.02,
      spineRoll: 0.01,
    };
  }
  if (
    has(
      /\b(know|tahu|think|fikir|understand|faham|remember|ingat|forget|lupa|learn|belajar|school|sekolah|why|kenapa|idea|forehead|temple|dahi|sick|hear|dengar)\b/,
    )
  ) {
    return {
      kind: "forehead_tap",
      headPitch: 0.075,
      headYaw: -0.03,
      headRoll: 0.055,
      spinePitch: 0.02,
      spineYaw: 0,
      spineRoll: 0.02,
    };
  }
  if (
    has(
      /\b(hello|hi|hai|welcome|selamat|bye|goodbye|wave|good_morning|good_afternoon|good_night|excuse_me)\b/,
    )
  ) {
    return {
      kind: "hello_wave",
      headPitch: 0.035,
      headYaw: -0.05,
      headRoll: -0.07,
      spinePitch: 0.015,
      spineYaw: -0.02,
      spineRoll: -0.02,
    };
  }
  if (
    has(
      /\b(home|rumah|house|cheek|pipi|sleep|tidur|shy|malu|cute|tomorrow|yesterday|esok|semalam|phone|call)\b/,
    )
  ) {
    return {
      kind: "cheek_tap",
      headPitch: 0.05,
      headYaw: -0.02,
      headRoll: 0.09,
      spinePitch: 0.02,
      spineYaw: 0,
      spineRoll: 0.025,
    };
  }
  if (has(/\b(love|sayang|cinta|care|healthy|sihat|feel|rasa|happy|gembira)\b/)) {
    return {
      kind: "heart_hold",
      headPitch: 0.07,
      headYaw: 0,
      headRoll: 0.045,
      spinePitch: 0.03,
      spineYaw: 0,
      spineRoll: 0.015,
    };
  }
  if (has(/\b(maaf|sorry|please|sila|family|keluarga|apologi[sz]e)\b/)) {
    return {
      kind: "chest_circle",
      headPitch: 0.1,
      headYaw: 0,
      headRoll: 0.055,
      spinePitch: 0.04,
      spineYaw: 0,
      spineRoll: 0.015,
    };
  }
  if (has(/\b(i|my|me|saya|aku|mine|like|suka)\b/)) {
    return {
      kind: "chest_tap",
      headPitch: 0.04,
      headYaw: 0,
      headRoll: 0.02,
      spinePitch: 0.02,
      spineYaw: 0,
      spineRoll: 0.01,
    };
  }
  if (
    has(
      /\b(penat|tired|letih|exhausted|sleepy|lesu|sad|sedih|cold|sejuk|afraid|takut|angry|marah)\b/,
    )
  ) {
    return {
      kind: "shoulder_drop",
      headPitch: 0.12,
      headYaw: 0,
      headRoll: 0.045,
      spinePitch: 0.065,
      spineYaw: 0,
      spineRoll: 0.015,
    };
  }
  if (has(/\b(mahu|want|wants|need|needs|perlu|nak|take|ambil|have|buy|beli|pull)\b/)) {
    return {
      kind: "chest_pull",
      headPitch: 0.05,
      headYaw: 0,
      headRoll: 0.02,
      spinePitch: 0.03,
      spineYaw: 0,
      spineRoll: 0.008,
    };
  }
  if (has(/\b(up|atas|high|morning|pagi|start|mula|early|awal|stand|berdiri)\b/)) {
    return {
      kind: "point_up",
      headPitch: -0.08,
      headYaw: 0,
      headRoll: 0.02,
      spinePitch: -0.02,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (
    has(
      /\b(down|bawah|low|drop|sit|duduk|here|sini|now|sekarang|today|hari|night|malam|bad|teruk|buruk)\b/,
    )
  ) {
    return {
      kind: "point_down",
      headPitch: 0.12,
      headYaw: 0,
      headRoll: 0.02,
      spinePitch: 0.04,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (has(/\b(left|kiri)\b/)) {
    return {
      kind: "move_left",
      headPitch: 0.02,
      headYaw: -0.1,
      headRoll: -0.03,
      spinePitch: 0.01,
      spineYaw: -0.04,
      spineRoll: 0,
    };
  }
  if (has(/\b(right|kanan)\b/)) {
    return {
      kind: "move_right",
      headPitch: 0.02,
      headYaw: 0.1,
      headRoll: 0.03,
      spinePitch: 0.01,
      spineYaw: 0.04,
      spineRoll: 0,
    };
  }
  if (has(/\b(come|datang|bring|join|enter)\b/)) {
    return {
      kind: "come_in",
      headPitch: 0.03,
      headYaw: 0,
      headRoll: 0.02,
      spinePitch: 0.01,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (has(/\b(stop|berhenti|finish|selesai|tamat|done|close|tutup)\b/)) {
    return {
      kind: "stop_chop",
      headPitch: 0.05,
      headYaw: 0,
      headRoll: 0.01,
      spinePitch: 0.02,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (
    has(
      /\b(go|pergi|help|tolong|give|beri|bagi|pay|bayar|use|guna|pakai|send|push|open|buka|can|boleh|ready|sedia)\b/,
    )
  ) {
    return {
      kind: "push_forward",
      headPitch: 0.03,
      headYaw: 0,
      headRoll: 0.01,
      spinePitch: 0.02,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (
    has(
      /\b(you|your|anda|awak|they|mereka|there|sana|who|siapa|what|apa|show|tunjuk|see|lihat|tengok|ask|tanya|answer|jawab|speak|bercakap|talk)\b/,
    )
  ) {
    return {
      kind: "point_out",
      headPitch: 0.03,
      headYaw: 0.02,
      headRoll: 0.01,
      spinePitch: 0.02,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (has(/\b(time|masa|waktu|wait|tunggu|hour|jam|minute|minit|late|lewat|week|minggu|day)\b/)) {
    return {
      kind: "wrist_tap",
      headPitch: 0.06,
      headYaw: 0.04,
      headRoll: 0.02,
      spinePitch: 0.025,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (
    has(
      /\b(sign|isyarat|language|bahasa|communicate|berkomunikasi|repeat|ulang|same|sama|meet|jumpa|change|tukar|play|main|work|kerja|make|buat|try|cuba|friend|kawan)\b/,
    )
  ) {
    return {
      kind: "sign_circle",
      headPitch: 0.04,
      headYaw: 0,
      headRoll: 0.025,
      spinePitch: 0.015,
      spineYaw: 0,
      spineRoll: 0.01,
    };
  }
  if (
    has(
      /\b(book|buku|read|baca|write|tulis|type|taip|where|mana|how|bagaimana|how_much|more|lagi|all|semua|many|banyak|some|sedikit|big|besar|small|kecil|fast|cepat|slowly|perlahan|new|baru|old|lama|easy|mudah|hard|susah|different|lain|important|penting|we|kami|kita|money|wang|duit|name|nama|age|umur|number|nombor|queue|giliran|counter|kaunter|toilet|tandas|hospital|doctor|doktor|medical|medicine|ubat|car|kereta|run|walk|live|check|instructions|amount|registration|assistance|pain|sakit|clearly|reply|screen|none)\b/,
    )
  ) {
    return {
      kind: "side_sweep",
      headPitch: 0.04,
      headYaw: 0.02,
      headRoll: 0.02,
      spinePitch: 0.015,
      spineYaw: 0,
      spineRoll: 0.008,
    };
  }
  if (has(/\b(yes|ya|good|baik|bagus|ok|fine|correct|sure|agree)\b/)) {
    return {
      kind: "head_nod",
      headPitch: 0.14,
      headYaw: 0,
      headRoll: 0.02,
      spinePitch: 0.04,
      spineYaw: 0,
      spineRoll: 0,
    };
  }
  if (has(/\b(tidak|no|not|bukan|jangan|nope|wrong|salah|never)\b/)) {
    return {
      kind: "head_shake",
      headPitch: 0.03,
      headYaw: 0.13,
      headRoll: 0.02,
      spinePitch: 0.01,
      spineYaw: 0.025,
      spineRoll: 0,
    };
  }

  return {
    kind: "neutral",
    headPitch: 0.035,
    headYaw: 0,
    headRoll: 0.025,
    spinePitch: 0.018,
    spineYaw: 0,
    spineRoll: 0.008,
  };
}

function makeFallbackFrames(sign?: Sign | null, aslPose?: AslLetterPose | null): number[][] {
  if (aslPose) {
    return makeQueuedWordFrames(
      getAslAggregateCurls(aslPose),
      aslPose.motionPath && aslPose.motionPath !== "static" ? 48 : 36,
      true,
      0,
      aslPose,
    );
  }
  const targetCurls: Curls = sign?.fingerCurls ?? RELAXED_CURLS;
  const hint = (sign?.motion ?? "").toLowerCase();

  return Array.from({ length: 48 }, (_, i) => {
    const p = i / 47;
    const smoothBell = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
    const wave = Math.sin(p * Math.PI * 2);
    const f = [...REST];

    const sway = hint.includes("wave") || hint.includes("side") ? 0.11 * wave : 0.045 * wave;

    const leftBreath = Math.sin(p * Math.PI * 2) * 0.025;
    f[135] = 0.62 + leftBreath * 0.5;
    f[136] = 0.14 - leftBreath;
    const leftCurls: Curls = [
      RELAXED_CURLS[0] + Math.sin(p * Math.PI * 2) * 8,
      RELAXED_CURLS[1] + Math.sin(p * Math.PI * 2 - 0.35) * 10,
      RELAXED_CURLS[2] + Math.sin(p * Math.PI * 2 - 0.7) * 10,
      RELAXED_CURLS[3] + Math.sin(p * Math.PI * 2 - 1.05) * 10,
      RELAXED_CURLS[4] + Math.sin(p * Math.PI * 2 - 1.4) * 10,
    ];
    writeArticulatedHand(
      f,
      0,
      1,
      0.5 + leftBreath * 0.4,
      0.18 - leftBreath,
      -0.26 - leftBreath * 0.6,
      leftCurls,
      0.8,
    );

    f[138] = -0.58 - 0.06 * smoothBell;
    f[139] = 0.1 - 0.1 * smoothBell;
    f[140] = -0.11 - 0.07 * smoothBell;

    const wx = -0.44 + sway;
    const wy = 0.18 - 0.38 * smoothBell + Math.sin(p * Math.PI * 4) * 0.02;
    const wz = -0.26 - 0.16 * smoothBell;

    const blendedCurls: Curls = [
      RELAXED_CURLS[0] + ((targetCurls[0] ?? 20) - RELAXED_CURLS[0]) * smoothBell,
      RELAXED_CURLS[1] + ((targetCurls[1] ?? 22) - RELAXED_CURLS[1]) * smoothBell,
      RELAXED_CURLS[2] + ((targetCurls[2] ?? 26) - RELAXED_CURLS[2]) * smoothBell,
      RELAXED_CURLS[3] + ((targetCurls[3] ?? 30) - RELAXED_CURLS[3]) * smoothBell,
      RELAXED_CURLS[4] + ((targetCurls[4] ?? 34) - RELAXED_CURLS[4]) * smoothBell,
    ];

    writeArticulatedHand(f, 63, -1, wx, wy, wz, blendedCurls, 0.9);

    return f;
  });
}

const BASE_SIGN_FPS = 24 / 1.45; // ~16.55 fps: ~1.5s per whole sign, ~0.65s per fingerspelled letter

const SPEED_PRESETS = [
  { rate: 1.0, label: "1.0x", desc: "Natural" },
  { rate: 0.5, label: "0.5x", desc: "Slow Study" },
  { rate: 1.25, label: "1.25x", desc: "Fluent" },
] as const;

function makeQueuedWordFrames(
  curls: Curls,
  frameCount: number,
  isLetter: boolean,
  phaseSeed = 0,
  aslPose?: AslLetterPose | null,
): number[][] {
  const count = Math.max(8, frameCount);
  const denom = Math.max(1, count - 1);

  return Array.from({ length: count }, (_, i) => {
    const p = i / denom;
    const smoothBell = isLetter ? p < 0.14 ? ease(p / 0.14)
        : p > 0.86 ? ease((1 - p) / 0.14)
          : 1
      : p < 0.26 ? ease(p / 0.26)
        : p > 0.74 ? ease((1 - p) / 0.26)
          : 1;
    const f = [...REST];
    const wave = Math.sin(p * Math.PI * 2 + phaseSeed);

    const leftBreath = Math.sin(p * Math.PI * 2 + phaseSeed) * 0.02;
    f[135] = 0.62 + leftBreath * 0.4;
    f[136] = 0.14 - leftBreath * 0.8;
    writeArticulatedHand(
      f,
      0,
      1,
      0.5 + leftBreath * 0.35,
      0.18 - leftBreath,
      -0.26 - leftBreath * 0.5,
      RELAXED_CURLS,
      0.8,
    );

    f[138] = -0.56 - (isLetter ? 0.08 : 0.06 * smoothBell);
    f[139] = isLetter ? 0.0 : 0.1 - 0.11 * smoothBell;
    f[140] = -0.12 - (isLetter ? 0.12 : 0.07 * smoothBell);

    const wx = isLetter ? -0.3 + wave * 0.008 : -0.42 + wave * 0.065;
    const wy = isLetter ? -0.24 + Math.sin(p * Math.PI * 2) * 0.006
      : 0.14 - 0.36 * smoothBell + Math.sin(p * Math.PI * 4) * 0.018;
    const wz = isLetter ? -0.42 : -0.26 - 0.16 * smoothBell;

    if (isLetter && aslPose) {
      const holdBlend = Math.max(0.88, smoothBell);
      writeAslHandLandmarks(f, 63, -1, wx, wy, wz, aslPose, holdBlend);
    } else {
      const blend = isLetter ? Math.max(0.85, smoothBell) : Math.max(0.25, smoothBell);
      const blendedCurls: Curls = [
        RELAXED_CURLS[0] + ((curls[0] ?? 20) - RELAXED_CURLS[0]) * blend,
        RELAXED_CURLS[1] + ((curls[1] ?? 22) - RELAXED_CURLS[1]) * blend,
        RELAXED_CURLS[2] + ((curls[2] ?? 26) - RELAXED_CURLS[2]) * blend,
        RELAXED_CURLS[3] + ((curls[3] ?? 30) - RELAXED_CURLS[3]) * blend,
        RELAXED_CURLS[4] + ((curls[4] ?? 34) - RELAXED_CURLS[4]) * blend,
      ];
      writeArticulatedHand(f, 63, -1, wx, wy, wz, blendedCurls, 0.9);
    }
    return f;
  });
}

type SegmentMeta = {
  token: string;
  sourceWord: string;
  label: string;
  stepText: string;
  queueIndex: number;
  startFrame: number;
  endFrame: number;
  anchor: SignAnchorProfile;
  curls: Curls;
  aslPose: AslLetterPose | null;
  isMlPose: boolean;
  isFingerspelled: boolean;
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const lerp = (a: number[], b: number[], t: number) => a.map((v, i) => v + ((b[i] ?? 0) - v) * t);

const easeInOutCubic = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

const THREE_VERSION = "0.170.0";
const THREE_URL = `https://esm.sh/three@${THREE_VERSION}`;
const GLTF_LOADER_URL = `https://esm.sh/three@${THREE_VERSION}/examples/jsm/loaders/GLTFLoader.js`;
const ROOM_ENV_URL = `https://esm.sh/three@${THREE_VERSION}/examples/jsm/environments/RoomEnvironment.js`;
const XBOT_CDN = "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/Xbot.glb";

type ThreeBundle = {
  THREE: any;
  GLTFLoader: any;
  RoomEnvironment: any | null;
};

let threeBundlePromise: Promise<ThreeBundle> | null = null;
let xbotTemplatePromise: Promise<any | null> | null = null;
let cachedXbotTemplate: any | null = null;
const sharedTemplateGeometries = new Set<any>();

function loadThreeBundle(): Promise<ThreeBundle> {
  if (!threeBundlePromise) {
    threeBundlePromise = (async () => {
      const [THREE, gltfMod, envMod] = await Promise.all([
        import(/* @vite-ignore */ THREE_URL),
        import(/* @vite-ignore */ GLTF_LOADER_URL),
        import(/* @vite-ignore */ ROOM_ENV_URL).catch((err) => {
          console.warn("RoomEnvironment import failed; using procedural studio env:", err);
          return null;
        }),
      ]);
      return {
        THREE,
        GLTFLoader: gltfMod.GLTFLoader,
        RoomEnvironment: envMod?.RoomEnvironment ?? null,
      };
    })().catch((err) => {
      threeBundlePromise = null;
      throw err;
    });
  }
  return threeBundlePromise;
}

function loadXbotTemplate(GLTFLoader: any): Promise<any | null> {
  if (cachedXbotTemplate) return Promise.resolve(cachedXbotTemplate);
  if (!xbotTemplatePromise) {
    xbotTemplatePromise = new Promise<any | null>((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        XBOT_CDN,
        (gltf: any) => {
          cachedXbotTemplate = gltf.scene;
          gltf.scene.traverse((obj: any) => {
            if (obj.geometry) sharedTemplateGeometries.add(obj.geometry);
          });
          resolve(gltf.scene);
        },
        undefined,
        (error: any) => {
          console.warn("Xbot GLB load failed:", error);
          xbotTemplatePromise = null;
          resolve(null);
        },
      );
    });
  }
  return xbotTemplatePromise;
}

type StudioTimeState = {
  frames: number[][];
  segments: SegmentMeta[];
  activeSegIdx: number;
  f: number;
  last: number;
};

type StudioStageBinding = {
  mountEl: HTMLDivElement;
  timeRef: MutableRefObject<StudioTimeState>;
  pauseRef: MutableRefObject<boolean>;
  speedRef: MutableRefObject<number>;
  liveFrameRef: MutableRefObject<number[] | null>;
  signVersionRef: MutableRefObject<number>;
  targetCurlsRef: MutableRefObject<Curls>;
  hasMlPoseRef: MutableRefObject<boolean>;
  activeAslPoseRef: MutableRefObject<AslLetterPose | null>;
  activeTokenRef: MutableRefObject<string>;
  yawRef: MutableRefObject<number>;
  activeAnchorRef: MutableRefObject<SignAnchorProfile>;
  progressBarRef: MutableRefObject<HTMLDivElement | null>;
  badgeTitleRef: MutableRefObject<HTMLHeadingElement | null>;
  badgeStepRef: MutableRefObject<HTMLSpanElement | null>; locBadgeRef: MutableRefObject<(lbl: string) => string>;
  onActiveWordChangeRef: MutableRefObject<((word: string, index: number) => void) | undefined>;
  defaultTitleRef: MutableRefObject<string>;
  queueCountRef: MutableRefObject<number>;
  setIsSceneReady: (ready: boolean) => void;
  setWebglUnavailable: (unavailable: boolean) => void;
};

type StudioStage = {
  renderer: any;
  scene: any;
  camera: any;
  attach: (binding: StudioStageBinding) => void;
  detach: (binding: StudioStageBinding) => void;
  resize: () => void;
  isReady: () => boolean;
  isUnavailable: () => boolean;
  disposeRenderer: () => void;
};

let studioStage: StudioStage | null = null;
let studioStagePromise: Promise<StudioStage | null> | null = null;
let pendingStageBinding: StudioStageBinding | null = null;
let sharedWebGLRenderer: any = null;
let webglContextBlocked = false;
let isSoftwareGlRenderer = false;

function isWebGLContextLost(r: any): boolean {
  if (!r) return true;
  try {
    const gl = r.getContext?.();
    if (!gl) return true;
    return typeof gl.isContextLost === "function" ? Boolean(gl.isContextLost()) : false;
  } catch {
    return true;
  }
}

function disposeWebGLRenderer(r: any): void {
  if (!r) return;
  try {
    if (r.domElement?.parentElement) {
      r.domElement.remove();
    }
  } catch {
  }
  try {
    r.dispose?.();
  } catch {
  }
  if (sharedWebGLRenderer === r) {
    sharedWebGLRenderer = null;
  }
}

function createLightweightRenderer(THREE: any): any | null {
  if (sharedWebGLRenderer && !isWebGLContextLost(sharedWebGLRenderer)) {
    return sharedWebGLRenderer;
  }
  if (sharedWebGLRenderer) {
    disposeWebGLRenderer(sharedWebGLRenderer);
  }
  if (webglContextBlocked || typeof document === "undefined") {
    return null;
  }

  const canvas = document.createElement("canvas");
  let creationError = "";
  const onCreationError = (e: Event) => {
    const detail = (e as { statusMessage?: string }).statusMessage;
    creationError = detail || "WebGL context creation failed";
  };
  canvas.addEventListener("webglcontextcreationerror", onCreationError, false);

  const ctxAttrs: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  };

  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try {
    gl =
      (canvas.getContext("webgl2", ctxAttrs) as WebGL2RenderingContext | null) ||
      (canvas.getContext("webgl", ctxAttrs) as WebGLRenderingContext | null);
  } catch {
    gl = null;
  }
  canvas.removeEventListener("webglcontextcreationerror", onCreationError, false);

  if (!gl || (typeof gl.isContextLost === "function" && gl.isContextLost())) {
    if (/blocked|lost/i.test(creationError)) {
      webglContextBlocked = true;
    }
    return null;
  }

  let nextRenderer: any;
  try {
    nextRenderer = new THREE.WebGLRenderer({
      canvas,
      context: gl,
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
  } catch {
    webglContextBlocked = true;
    return null;
  }

  let rendererName = "";
  try {
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    rendererName = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    );
  } catch {
    rendererName = "";
  }
  isSoftwareGlRenderer = /swiftshader|llvmpipe|software/i.test(rendererName);
  webglContextBlocked = false;

  nextRenderer.setPixelRatio(
    isSoftwareGlRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 1.25),
  );
  nextRenderer.outputColorSpace = THREE.SRGBColorSpace;
  nextRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  nextRenderer.toneMappingExposure = 1.24;
  nextRenderer.domElement.style.display = "block";
  nextRenderer.domElement.style.width = "100%";
  nextRenderer.domElement.style.height = "100%";

  sharedWebGLRenderer = nextRenderer;
  return nextRenderer;
}

if (typeof import.meta !== "undefined" && (import.meta as any).hot) {
  (import.meta as any).hot.dispose(() => {
    studioStage?.disposeRenderer();
    studioStage = null;
    studioStagePromise = null;
    pendingStageBinding = null;
    if (sharedWebGLRenderer) {
      disposeWebGLRenderer(sharedWebGLRenderer);
    }
  });
}

function getOrCreateStudioStage(): Promise<StudioStage | null> {
  if (studioStage) return Promise.resolve(studioStage);
  if (!studioStagePromise) {
    studioStagePromise = createStudioStage()
      .then((stage) => {
        studioStage = stage;
        if (!stage) {
          studioStagePromise = null;
        } else if (pendingStageBinding) {
          stage.attach(pendingStageBinding);
        }
        return stage;
      })
      .catch((error) => {
        console.error("Persistent Three.js stage failed to initialize:", error);
        studioStagePromise = null;
        return null;
      });
  }
  return studioStagePromise;
}

export function preloadXbotScene(): void {
  if (typeof window === "undefined") return;
  void getOrCreateStudioStage();
}

const FINGER_CHAINS: ReadonlyArray<{
  prefix: string;
  pairs: ReadonlyArray<readonly [number, number]>;
  /** Slight natural splay relative to middle finger (max ~0.06 rad so fingers stay loose, never rigidly spread) */
  splayRad: number;
}> = [
  {
    prefix: "Thumb",
    pairs: [
      [1, 2],
      [2, 3],
      [3, 4],
    ],
    splayRad: -0.14,
  },
  {
    prefix: "Index",
    pairs: [
      [5, 6],
      [6, 7],
      [7, 8],
    ],
    splayRad: -0.06,
  },
  {
    prefix: "Middle",
    pairs: [
      [9, 10],
      [10, 11],
      [11, 12],
    ],
    splayRad: 0,
  },
  {
    prefix: "Ring",
    pairs: [
      [13, 14],
      [14, 15],
      [15, 16],
    ],
    splayRad: 0.05,
  },
  {
    prefix: "Pinky",
    pairs: [
      [17, 18],
      [18, 19],
      [19, 20],
    ],
    splayRad: 0.1,
  },
];

type RetargetBone = {
  bone: any;
  restQuat: any;
  restDirInParent: any;
};

type RetargetWrist = RetargetBone & {
  restWorldBasisInv: any;
  restWorldQuat: any;
  isLeft: boolean;
};

type WebXrFkJoint = {
  bone: any;
  restPos: any;
  restQuat: any;
  restOffsetFromPrev: any;
};

type FingerRetargetChain = {
  bones: Array<RetargetBone | null>;
  xrFk?: {
    joints: [WebXrFkJoint, WebXrFkJoint, WebXrFkJoint, WebXrFkJoint];
    flexAxis: any;
    splayAxis: any;
    oppAxis: any;
  };
  pairs: ReadonlyArray<readonly [number, number]>;
  splayRad: number;
};

type WristTether = {
  foreAnchor: any;
  handAnchor: any;
  beamCore: any;
  beamAura: any;
  particles: any;
  particleCount: number;
  shaderUniforms: { uTime: { value: number } };
  phase: number;
};

type RetargetPoseBone = {
  bone: any;
  restInRootQuat: any;
};

type GlbRig = {
  model: any;
  spine1: RetargetPoseBone | null;
  spine2: RetargetPoseBone | null;
  neck: RetargetPoseBone | null;
  head: RetargetPoseBone | null;
  lArm: RetargetBone | null;
  lForeArm: RetargetBone | null;
  lHand: RetargetWrist | null;
  rArm: RetargetBone | null;
  rForeArm: RetargetBone | null;
  rHand: RetargetWrist | null;
  rArmUpperLen: number;
  rArmForeLen: number;
  lFingers: FingerRetargetChain[];
  rFingers: FingerRetargetChain[];
  rIndexTip: any | null;
  rIndexTipPrev: any | null;
  tethers: WristTether[];
};

const REVERSE_GLOSS_MAP: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const [k, langs] of Object.entries(WORD_TRANSLATIONS as Record<string, Record<string, string>>)) {
    m.set(k.toUpperCase(), k.toUpperCase());
    for (const v of Object.values(langs)) { if (v) m.set(v.trim().toUpperCase(), k.toUpperCase()); }
  }
  for (const dict of Object.values(GENERATED_GLOSS_LABELS)) {
    for (const [k, v] of Object.entries(dict)) { if (v) m.set(v.trim().toUpperCase(), k.toUpperCase()); }
  }
  return m;
})();
function toCanonicalGloss(raw: string): string {
  const u = raw.trim().toUpperCase();
  return REVERSE_GLOSS_MAP.get(u) ?? REVERSE_GLOSS_MAP.get(u.replace(/_/g, " ")) ?? u.replace(/\s+/g, "_");
}
const wordPoseCache = new Map<string, number[][] | null>();
async function fetchCountryWordFrames(lc: string, candidates: string[]): Promise<number[][] | undefined> {
  for (const raw of candidates) {
    const key = raw.trim().toUpperCase().replace(/\s+/g, "_");
    if (!key) continue;
    const ck = `${lc}:${key}`;
    if (wordPoseCache.has(ck)) { const hit = wordPoseCache.get(ck); if (hit && hit.length > 0) return hit; continue; }
    try {
      const res = await fetch(`/ml/poses/${lc}/${encodeURIComponent(key)}.json`);
      if (res.ok) { const j = await res.json(); const fr = Array.isArray(j) ? j : Array.isArray(j?.frames) ? j.frames : null; wordPoseCache.set(ck, fr); if (fr && fr.length > 0) return fr; }
      else { wordPoseCache.set(ck, null); }
    } catch { wordPoseCache.set(ck, null); }
  }
  return undefined;
}
export function SignMotionPlayer({
  sign,
  word,
  signQueue,
  onActiveWordChange,
  langCode = "ASL_US",
  compact = false,
  fill = false,
  liveFrame = null,
  className,
}: SignMotionPlayerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const { lang: uiLang } = useApp(); const [paused, setPaused] = useState(false); const locBadge = useCallback((lbl: string) => { if (lbl.startsWith("FINGERSPELL")) return lbl.replace("FINGERSPELL", FINGERSPELL_ALL_22[uiLang] ?? "FINGERSPELL"); return GENERATED_GLOSS_LABELS[uiLang]?.[lbl.trim().toUpperCase().replace(/\s+/g, "_")] ?? lbl; }, [uiLang]);
  const [speedIdx, setSpeedIdx] = useState(0);
  const activeSpeed = SPEED_PRESETS[speedIdx] ?? SPEED_PRESETS[0];
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const badgeTitleRef = useRef<HTMLHeadingElement | null>(null);
  const badgeStepRef = useRef<HTMLSpanElement | null>(null); const locBadgeRef = useRef<(lbl: string) => string>(locBadge); locBadgeRef.current = locBadge;
  const onActiveWordChangeRef = useRef(onActiveWordChange);
  onActiveWordChangeRef.current = onActiveWordChange;
  const [isSceneReady, setIsSceneReady] = useState(() => Boolean(studioStage?.isReady()));
  const [webglUnavailable, setWebglUnavailable] = useState(() =>
    Boolean(studioStage?.isUnavailable()),
  );

  const isLiveTracking = Boolean(liveFrame && liveFrame.length >= 141);

  const pauseRef = useRef(paused);
  pauseRef.current = paused;

  const speedRef = useRef<number>(activeSpeed.rate);
  speedRef.current = activeSpeed.rate;

  const hasMlPoseRef = useRef(false);

  const targetCurlsRef = useRef<Curls>(sign?.fingerCurls ?? RELAXED_CURLS);
  targetCurlsRef.current = sign?.fingerCurls ?? RELAXED_CURLS;

  const liveFrameRef = useRef<number[] | null>(liveFrame);
  liveFrameRef.current = liveFrame;

  const yawRef = useRef(0.16);
  const dragRef = useRef<{ x: number; yaw: number } | null>(null);

  const queueKey = signQueue?.length ? signQueue.join("|") : "";
  const activeWord = (signQueue?.[0] ?? word ?? sign?.id ?? "HELLO").toUpperCase();
  const normalizedSingleWord = normalizeWordRoot(activeWord) || activeWord;
  const singleAslPose =
    !queueKey && langCode.toUpperCase() === "ASL_US" && isFingerspelledToken(activeWord) ? (ASL_ALPHABET_POSES[activeWord] ?? null) : null;

  const activeAslPoseRef = useRef<AslLetterPose | null>(singleAslPose);
  activeAslPoseRef.current = singleAslPose;

  const activeTokenRef = useRef<string>(singleAslPose ? activeWord : normalizedSingleWord);
  activeTokenRef.current = singleAslPose ? activeWord : normalizedSingleWord;

  const timeRef = useRef<StudioTimeState>({
    frames: makeFallbackFrames(sign, singleAslPose),
    segments: [],
    activeSegIdx: -1,
    f: 0,
    last: 0,
  });
  const signVersionRef = useRef(0);

  const firstQueueToken = signQueue?.[0]?.toUpperCase().trim() ?? "";
  const firstQueueIsLetter = firstQueueToken.length > 0 && isFingerspelledToken(firstQueueToken);
  const title =
    signQueue && signQueue.length > 0 ? firstQueueIsLetter ? `${FINGERSPELL_ALL_22[uiLang] ?? "FINGERSPELL"} · ${getNativeLetter(uiLang, firstQueueToken)}`
        : locBadge(firstQueueToken)
      : singleAslPose ? `${FINGERSPELL_ALL_22[uiLang] ?? "FINGERSPELL"} · ${getNativeLetter(uiLang, singleAslPose.letter)}`
        : (sign?.labelEn ?? activeWord.replace(/_/g, " "));
  const subtitle =
    signQueue && signQueue.length > 0 ? "" : singleAslPose ? "" : (sign?.labelBm ?? "");

  const defaultTitleRef = useRef(title);
  defaultTitleRef.current = title;
  const queueCountRef = useRef(signQueue?.length ?? 0);
  queueCountRef.current = signQueue?.length ?? 0;

  const activeAnchorRef = useRef<SignAnchorProfile>(
    classifySignAnchor(sign, singleAslPose ? "FINGERSPELL" : normalizedSingleWord),
  );
  activeAnchorRef.current = classifySignAnchor(
    sign,
    singleAslPose ? "FINGERSPELL" : normalizedSingleWord,
  );

  useEffect(() => {
    let dead = false;

    (async () => {
      const lc = langCode.toUpperCase();

      let dict: Record<string, number[][]> | undefined;
      try {
        dict = poseCache.get(lc);
        if (!dict) {
          const res = await fetch(`/ml/poses/${lc}.json`);
          if (res.ok) {
            dict = (await res.json()) as Record<string, number[][]>;
            poseCache.set(lc, dict);
          }
        }
      } catch {
        dict = undefined;
      }

      if (dead) return;

      if (queueKey) {
        const rawTokens = queueKey.split("|").filter(Boolean);
        const allFrames: number[][] = [];
        const segments: SegmentMeta[] = [];
        const CROSSFADE = 5;

        for (let queueIndex = 0; queueIndex < rawTokens.length; queueIndex++) { const rawToken = rawTokens[queueIndex]!;
          const rawUpper = rawToken.toUpperCase().trim();
          if (!rawUpper) return;
          const token = normalizeWordRoot(rawUpper) || rawUpper;

          const canon = toCanonicalGloss(rawUpper); const dictKeyCandidates = Array.from(new Set([canon, rawUpper, token, token.replace(/\s+/g, "_")]));
          const mlSeq = dictKeyCandidates
            .map((k) => dict?.[k])
            .find((s) => Array.isArray(s) && s.length > 0);
          const procCurls = SIGN_PROCEDURAL_CURLS[canon] ?? SIGN_PROCEDURAL_CURLS[token];

          const appendSegment = (
            segFrames: number[][],
            segToken: string,
            label: string,
            stepText: string,
            curls: Curls,
            aslPose: AslLetterPose | null,
            isMlPose: boolean,
            isFingerspelled: boolean,
          ) => {
            if (segFrames.length === 0) return;
            if (allFrames.length > 0) {
              const prev = allFrames[allFrames.length - 1] ?? REST;
              const next = segFrames[0] ?? REST;
              for (let c = 1; c <= CROSSFADE; c++) {
                allFrames.push(lerp(prev, next, ease(c / (CROSSFADE + 1))));
              }
            }
            const startFrame = allFrames.length;
            for (let k = 0; k < segFrames.length; k++) {
              allFrames.push(segFrames[k]!);
            }
            const endFrame = allFrames.length;
            segments.push({
              token: segToken,
              sourceWord: rawUpper,
              label,
              stepText,
              queueIndex,
              startFrame,
              endFrame,
              anchor: classifySignAnchor(undefined, isFingerspelled ? "FINGERSPELL" : segToken),
              curls,
              aslPose,
              isMlPose,
              isFingerspelled,
            });
          };

          const queueStep = rawTokens.length > 1 ? `${queueIndex + 1} / ${rawTokens.length}` : "";

          if (mlSeq && mlSeq.length > 0) { appendSegment(mlSeq, token, token.replace(/_/g, " "), queueStep, RELAXED_CURLS, null, true, false); } else if (procCurls && !(isFingerspelledToken(rawUpper) && rawTokens.length === 1)) {
            appendSegment(
              makeQueuedWordFrames(procCurls, 22, false, queueIndex * 0.9, null),
              token,
              token.replace(/_/g, " "),
              queueStep,
              procCurls,
              null,
              false,
              false,
            );
          } else if (lc === "ASL_US" && isFingerspelledToken(rawUpper)) {
            const pose = ASL_ALPHABET_POSES[rawUpper] ?? null;
            const letterCurls = pose ? getAslAggregateCurls(pose)
              : (ASL_LETTER_CURLS[rawUpper] ?? RELAXED_CURLS);
            const letterFrames = pose?.motionPath && pose.motionPath !== "static" ? 16 : 10;
            appendSegment(
              makeQueuedWordFrames(letterCurls, letterFrames, true, queueIndex * 0.4, pose),
              rawUpper,
              `FINGERSPELL · ${rawUpper}`,
              queueStep,
              letterCurls,
              pose,
              false,
              true,
            );
          } else {
            if (lc !== "ASL_US") { appendSegment(makeQueuedWordFrames(RELAXED_CURLS, 18, false, queueIndex * 0.5, null), token, token.replace(/_/g, " "), queueStep, RELAXED_CURLS, null, false, false); continue; } const letters = rawUpper.replace(/[^A-Z]/g, "").split("");
            const wordDisplay = rawUpper.replace(/_/g, " ");
            letters.forEach((letter, li) => {
              const pose = ASL_ALPHABET_POSES[letter] ?? null;
              const letterCurls = pose ? getAslAggregateCurls(pose)
                : (ASL_LETTER_CURLS[letter] ?? RELAXED_CURLS);
              const letterFrames = pose?.motionPath && pose.motionPath !== "static" ? 16 : 10;
              appendSegment(
                makeQueuedWordFrames(
                  letterCurls,
                  letterFrames,
                  true,
                  (queueIndex + li) * 0.4,
                  pose,
                ),
                letter,
                `FINGERSPELL · ${letter}`,
                `${wordDisplay} · ${li + 1}/${letters.length}`,
                letterCurls,
                pose,
                false,
                true,
              );
            });
          }
        }

        if (allFrames.length > 0 && segments.length > 0) {
          const firstSeg = segments[0]!;
          timeRef.current.frames = allFrames;
          timeRef.current.segments = segments;
          timeRef.current.activeSegIdx = 0;
          timeRef.current.f = 0;
          timeRef.current.last = 0;
          signVersionRef.current += 1;
          hasMlPoseRef.current = false;
          targetCurlsRef.current = firstSeg.curls;
          activeAslPoseRef.current = firstSeg.aslPose;
          activeAnchorRef.current = firstSeg.anchor;
          if (progressBarRef.current) {
            progressBarRef.current.style.transform = "scaleX(0)";
          }
          if (badgeTitleRef.current) {
            badgeTitleRef.current.textContent = locBadge(firstSeg.label);
          }
          if (badgeStepRef.current) {
            badgeStepRef.current.textContent = firstSeg.stepText;
          }
          onActiveWordChangeRef.current?.(firstSeg.sourceWord, firstSeg.queueIndex);
          return;
        }
      }

      if (singleAslPose) {
        const curls = getAslAggregateCurls(singleAslPose);
        timeRef.current.frames = makeFallbackFrames(sign, singleAslPose);
        timeRef.current.segments = [];
        timeRef.current.activeSegIdx = -1;
        timeRef.current.f = 0;
        signVersionRef.current += 1;
        hasMlPoseRef.current = false;
        targetCurlsRef.current = curls;
        activeAslPoseRef.current = singleAslPose;
        activeAnchorRef.current = classifySignAnchor(undefined, "FINGERSPELL");
        if (badgeStepRef.current) {
          badgeStepRef.current.textContent = "";
        }
        if (badgeTitleRef.current) {
          badgeTitleRef.current.textContent = `${FINGERSPELL_ALL_22[uiLang] ?? "FINGERSPELL"} · ${getNativeLetter(uiLang, singleAslPose.letter)}`;
        }
        return;
      }

      const canonSingle = toCanonicalGloss(activeWord); const keys = Array.from(new Set([canonSingle,
        activeWord,
        normalizedSingleWord,
        activeWord.replace(/\s+/g, "_"),
        sign?.labelEn?.toUpperCase().replace(/\s+/g, "_") ?? "",
        ...(sign?.keywords ?? []).map((k) => k.toUpperCase().replace(/\s+/g, "_")),])); const _unused = [
      ].filter(Boolean);

      const seq = await fetchCountryWordFrames(lc, keys); if (seq && seq.length > 0) { timeRef.current.frames = seq; timeRef.current.segments = []; timeRef.current.activeSegIdx = -1; timeRef.current.f = 0; signVersionRef.current += 1; hasMlPoseRef.current = true; activeAslPoseRef.current = null; if (badgeTitleRef.current) badgeTitleRef.current.textContent = defaultTitleRef.current; return; }

      const fallbackSign =
        sign ?? (SIGN_PROCEDURAL_CURLS[canonSingle] ?? SIGN_PROCEDURAL_CURLS[normalizedSingleWord] ? ({
              id: normalizedSingleWord,
              labelEn: normalizedSingleWord,
              labelBm: normalizedSingleWord,
              fingerCurls: (SIGN_PROCEDURAL_CURLS[canonSingle] ?? SIGN_PROCEDURAL_CURLS[normalizedSingleWord])!,
              keywords: [normalizedSingleWord.toLowerCase()],
              motion: "",
              tipEn: "",
              tipBm: "",
              verifiedBy: "",
              pinned: false,
            } as Sign)
          : null);

      timeRef.current.frames = makeFallbackFrames(fallbackSign, null);
      timeRef.current.segments = [];
      timeRef.current.activeSegIdx = -1;
      timeRef.current.f = 0;
      signVersionRef.current += 1;
      hasMlPoseRef.current = false;
      activeAslPoseRef.current = null;
      if (fallbackSign) {
        targetCurlsRef.current = fallbackSign.fingerCurls;
      }
      if (badgeStepRef.current) {
        badgeStepRef.current.textContent = "";
      }
      if (badgeTitleRef.current) {
        badgeTitleRef.current.textContent = defaultTitleRef.current;
      }
    })();

    return () => {
      dead = true;
    };
  }, [activeWord, normalizedSingleWord, singleAslPose, langCode, sign, queueKey]);

  const replay = useCallback(() => {
    timeRef.current.f = 0;
    timeRef.current.last = 0;
    timeRef.current.activeSegIdx = -1;
    signVersionRef.current += 1;
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = "scaleX(0)";
    }
    setPaused(false);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let cancelled = false;
    let ro: ResizeObserver | null = null;
    const binding: StudioStageBinding = {
      mountEl: el,
      timeRef,
      pauseRef,
      speedRef,
      liveFrameRef,
      signVersionRef,
      targetCurlsRef,
      hasMlPoseRef,
      activeAslPoseRef,
      activeTokenRef,
      yawRef,
      activeAnchorRef,
      progressBarRef,
      badgeTitleRef,
      badgeStepRef, locBadgeRef,
      onActiveWordChangeRef,
      defaultTitleRef,
      queueCountRef,
      setIsSceneReady,
      setWebglUnavailable,
    };

    const mountStage = (stage: StudioStage) => {
      if (cancelled) return;
      stage.attach(binding);
      ro = new ResizeObserver(() => stage.resize());
      ro.observe(el);
    };

    if (studioStage) {
      mountStage(studioStage);
    } else {
      pendingStageBinding = binding;
      void getOrCreateStudioStage().then((stage) => {
        if (cancelled) return;
        if (!stage) {
          setWebglUnavailable(true);
          setIsSceneReady(true);
          return;
        }
        mountStage(stage);
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
      if (pendingStageBinding === binding) {
        pendingStageBinding = null;
      }
      studioStage?.detach(binding);
    };
  }, []);

  return (
    <div
      className={cn(
        "relative flex flex-col overflow-hidden rounded-[8px] border border-[#253037] bg-[#0E1316] shadow-2xl",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <h3
              ref={badgeTitleRef}
              className="truncate text-sm font-semibold tracking-tight text-[#F7F5F0]"
            >
              {isLiveTracking ? "Live Mirror" : title}
            </h3>
            {!isLiveTracking && (
              <span
                ref={badgeStepRef}
                className="shrink-0 font-sans text-xs font-medium tabular-nums text-[#E5C07B]/85 empty:hidden"
              />
            )}
            {!isLiveTracking && subtitle && (
              <span className="truncate text-xs text-[#8FA8B8]">/ {subtitle}</span>
            )}
            {isLiveTracking && (
              <span
                data-testid="live-tracking-badge"
                className="ml-1 inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#E5C07B]/60 bg-[#E5C07B]/10 px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#E5C07B]"
              >
                <span
                  className="size-1.5 animate-pulse rounded-full bg-[#E5C07B]"
                  aria-hidden="true"
                />
                Live Tracking
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        className={cn(
          "stage-viewport relative w-full overflow-hidden bg-[#0E1316]",
          fill ? "min-h-0 flex-1" : compact ? "h-56 sm:h-64" : "h-72 sm:h-96",
        )}
      >
        <div
          ref={mountRef}
          onPointerDown={(e) => {
            dragRef.current = {
              x: e.clientX,
              yaw: yawRef.current,
            };

            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragRef.current) return;

            yawRef.current = Math.max(
              -1.15,
              Math.min(1.15, dragRef.current.yaw + (e.clientX - dragRef.current.x) * 0.009),
            );
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
          aria-label={`3D signing guide for ${title}`}
        />

        <div
          aria-hidden={isSceneReady}
          data-testid="studio-loading-overlay"
          className={cn(
            "stage-viewport absolute inset-0 z-20 flex flex-col items-center justify-center gap-3.5 bg-[#0E1316] transition-opacity duration-300",
            isSceneReady ? "pointer-events-none opacity-0" : "opacity-100",
          )}
        >
          <div className="relative flex size-10 items-center justify-center">
            <span
              className="absolute inset-0 animate-ping rounded-full border border-[#E5C07B]/35"
              aria-hidden="true"
            />
            <span
              className="size-8 animate-spin rounded-full border-2 border-[#E5C07B]/20 border-t-[#E5C07B]"
              aria-hidden="true"
            />
          </div>
          <span className="font-sans text-xs font-medium tracking-normal text-[#E5C07B]/90">
            Calibrating 3D studio rig...
          </span>
        </div>

        {webglUnavailable && (
          <div className="stage-viewport absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-[#0E1316] px-6 text-center">
            <p className="font-sans text-xs font-medium text-[#F7F5F0]">3D preview paused</p>
            <p className="max-w-[240px] font-sans text-xs text-[#8FA8B8]">
              WebGL context was temporarily lost and will restore automatically when available.
            </p>
          </div>
        )}
      </div>

      <div className="h-1 w-full overflow-hidden bg-[#253037]">
        <div
          ref={progressBarRef}
          className="h-full w-full origin-left rounded-full bg-[#E5C07B] will-change-transform"
          style={{
            transform: "scaleX(0)",
          }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={replay}
            className="inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#161E23] hover:text-[#F7F5F0]"
          >
            <RotateCcw size={13} /> {GENERATED_PLAY_CONTROLS[uiLang]?.replay ?? "Replay"}
          </button>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#161E23] hover:text-[#F7F5F0]"
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            {paused ? (GENERATED_PLAY_CONTROLS[uiLang]?.play ?? "Play") : (GENERATED_PAUSE_CONTROLS[uiLang] ?? "Pause")}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSpeedIdx((i) => (i + 1) % SPEED_PRESETS.length)}
          title={`${activeSpeed.label} (${activeSpeed.desc})`}
          aria-label={`Speed ${activeSpeed.label} ${activeSpeed.desc}`}
          className={cn(
            "rounded-[3px] px-2.5 py-1.5 font-sans text-xs font-medium tabular-nums transition-colors",
            activeSpeed.rate !== 1.0 ? "bg-[#E5C07B]/12 text-[#E5C07B] hover:bg-[#E5C07B]/20"
              : "text-[#94A3B8] hover:bg-[#161E23] hover:text-[#F7F5F0]",
          )}
        >
          {activeSpeed.label}
        </button>
      </div>
    </div>
  );
}

async function createStudioStage(): Promise<StudioStage | null> {
  if (typeof window === "undefined") return null;

  let activeBinding: StudioStageBinding | null = null;
  let stageReady = false;
  let stageUnavailable = false;
  let raf = 0;
  let loopRunning = false;
  let isContextLost = false;

  const fallbackTimeState: StudioTimeState = {
    frames: [REST],
    segments: [],
    activeSegIdx: -1,
    f: 0,
    last: 0,
  };
  const defaultAnchor: SignAnchorProfile = classifySignAnchor(undefined, "HELLO");

  const getTime = () => activeBinding?.timeRef.current ?? fallbackTimeState;
  const getPause = () => activeBinding?.pauseRef.current ?? false;
  const getSpeed = () => activeBinding?.speedRef.current ?? 1.0;
  const getLiveFrame = () => activeBinding?.liveFrameRef.current ?? null;
  const getSignVersion = () => activeBinding?.signVersionRef.current ?? 0;
  const getTargetCurls = () => {
    const st = activeBinding?.timeRef.current;
    if (st && st.segments.length > 0 && st.activeSegIdx >= 0 && st.segments[st.activeSegIdx]) {
      return st.segments[st.activeSegIdx]!.curls;
    }
    return activeBinding?.targetCurlsRef.current ?? RELAXED_CURLS;
  };
  const getHasMlPose = () => {
    const st = activeBinding?.timeRef.current;
    if (st && st.segments.length > 0 && st.activeSegIdx >= 0 && st.segments[st.activeSegIdx]) {
      return st.segments[st.activeSegIdx]!.isMlPose;
    }
    return activeBinding?.hasMlPoseRef.current ?? false;
  };
  const getYaw = () => activeBinding?.yawRef.current ?? 0.16;
  const getActiveAnchor = () => {
    const st = activeBinding?.timeRef.current;
    if (st && st.segments.length > 0 && st.activeSegIdx >= 0 && st.segments[st.activeSegIdx]) {
      return st.segments[st.activeSegIdx]!.anchor;
    }
    return activeBinding?.activeAnchorRef.current ?? defaultAnchor;
  };
  const getActiveAslPose = () => {
    const st = activeBinding?.timeRef.current;
    if (st && st.segments.length > 0 && st.activeSegIdx >= 0 && st.segments[st.activeSegIdx]) {
      return st.segments[st.activeSegIdx]!.aslPose;
    }
    return activeBinding?.activeAslPoseRef.current ?? null;
  };
  const getActiveToken = () => {
    const st = activeBinding?.timeRef.current;
    if (st && st.segments.length > 0 && st.activeSegIdx >= 0 && st.segments[st.activeSegIdx]) {
      return st.segments[st.activeSegIdx]!.token;
    }
    return activeBinding?.activeTokenRef.current ?? "";
  };

  let THREE: any;
  let GLTFLoader: any;
  let RoomEnvironment: any = null;

  try {
    ({ THREE, GLTFLoader, RoomEnvironment } = await loadThreeBundle());
  } catch (error) {
    console.error("Three.js failed to load:", error);
    return null;
  }

  const UP = new THREE.Vector3(0, 1, 0);
  const tmpAlignDir = new THREE.Vector3();

  const alignMesh = (mesh: any, a: any, b: any, baseLen = 1) => {
    tmpAlignDir.subVectors(b, a);
    const len = tmpAlignDir.length();

    if (len < 1e-4) return;

    mesh.position.copy(a).addScaledVector(tmpAlignDir, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, tmpAlignDir.normalize());
    mesh.scale.set(1, len / baseLen, 1);
  };

  const scene = new THREE.Scene();
  const darkBgColor = new THREE.Color("#0E1316");
  const lightBgColor = new THREE.Color("#F5F2EB");
  const initialLight = getCurrentTheme() === "light";
  let targetLightMix = initialLight ? 1 : 0;
  let lightMix = targetLightMix;
  const unsubscribeTheme = subscribeTheme((mode) => {
    targetLightMix = mode === "light" ? 1 : 0;
  });
  scene.background = darkBgColor.clone();
  const studioFog = new THREE.FogExp2(0x0e1316, initialLight ? 0.3 : 0.35);
  scene.fog = studioFog;

  const framing = {
    bodyCamY: 0.35,
    bodyCamZ: 1.95,
    bodyTargetY: 0.33,
    headTopY: 0.86,
    waistY: -0.34,
    minWidth: 1.08,
  };
  let currentTargetY = framing.bodyTargetY;

  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 30);

  const updateCameraFraming = () => {
    const paddedTop = framing.headTopY + 0.09;
    const paddedBottom = framing.waistY + 0.06;
    const upperHeight = Math.max(1.12, paddedTop - paddedBottom);
    const upperCenterY = (paddedTop + paddedBottom) * 0.5;
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const halfTanV = Math.tan(fovRad / 2);
    const distV = (upperHeight * 1.01) / (2 * halfTanV);
    const aspect = Math.max(0.55, camera.aspect || 1);
    const distH = framing.minWidth / (2 * halfTanV * aspect);

    framing.bodyTargetY = upperCenterY;
    framing.bodyCamY = upperCenterY + 0.02;
    framing.bodyCamZ = Math.max(distV, distH);
  };

  updateCameraFraming();
  currentTargetY = framing.bodyTargetY;
  camera.position.set(0, framing.bodyCamY, framing.bodyCamZ);
  camera.lookAt(0, currentTargetY, 0);

  let renderer: any = createLightweightRenderer(THREE);
  if (!renderer) {
    stageUnavailable = true;
    stageReady = true;
    return null;
  }

  stageUnavailable = false;
  let isDisposed = false;
  let contextRecoveryTimer: number | null = null;
  let contextRecoveryAttempts = 0;
  const MAX_CONTEXT_RECOVERY_ATTEMPTS = 3;
  let stageRef: StudioStage | null = null;
  let pmremGenerator: any = null;
  let envRT: any = null;

  const clearRecoveryTimer = () => {
    if (contextRecoveryTimer !== null) {
      window.clearTimeout(contextRecoveryTimer);
      contextRecoveryTimer = null;
    }
  };

  const disposeEnvironment = () => {
    scene.environment = null;
    try {
      envRT?.dispose?.();
    } catch {
    }
    envRT = null;
    try {
      pmremGenerator?.dispose?.();
    } catch {
    }
    pmremGenerator = null;
  };

  const createFallbackStudioEnvScene = () => {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color("#141B20");

    const panelGeo = new THREE.PlaneGeometry(1, 1);
    const addPanel = (
      hex: string,
      intensity: number,
      pos: [number, number, number],
      rot: [number, number, number],
      scale: [number, number],
    ) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(hex).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(panelGeo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      mesh.scale.set(scale[0], scale[1], 1);
      envScene.add(mesh);
    };

    addPanel("#FFF4DC", 4.5, [0, 5, 1.5], [Math.PI / 2, 0, 0], [8, 6]);
    addPanel("#F7E2B0", 3.4, [5, 2.5, 2], [0, -Math.PI / 2, 0], [6, 5]);
    addPanel("#DDEAF7", 2.8, [-5, 2.2, 1.5], [0, Math.PI / 2, 0], [6, 5]);
    addPanel("#E5C07B", 2.2, [0, 1.8, -5.5], [0, 0, 0], [9, 4]);
    addPanel("#FFFFFF", 2.0, [0, 0.8, 5.5], [0, Math.PI, 0], [5, 3]);
    return envScene;
  };

  const buildEnvironment = (targetRenderer: any) => {
    const hadEnv = Boolean(scene.environment);
    disposeEnvironment();
    if (isSoftwareGlRenderer || !targetRenderer || isWebGLContextLost(targetRenderer)) {
      return;
    }
    try {
      pmremGenerator = new THREE.PMREMGenerator(targetRenderer);
      const envScene = RoomEnvironment ? new RoomEnvironment() : createFallbackStudioEnvScene();
      envRT = pmremGenerator.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.85;
      envScene.dispose?.();
      if (!hadEnv) {
        scene.traverse((obj: any) => {
          if (obj?.isMesh && obj.material) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m: any) => {
                if (m) m.needsUpdate = true;
              });
            } else {
              obj.material.needsUpdate = true;
            }
          }
        });
      }
    } catch {
      disposeEnvironment();
    }
  };

  const stopLoop = () => {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    loopRunning = false;
  };

  const startLoop = () => {
    if (loopRunning || isContextLost || isDisposed || !activeBinding) return;
    loopRunning = true;
    raf = requestAnimationFrame(tick);
  };

  const safeRender = () => {
    if (isDisposed || isContextLost || !renderer || isWebGLContextLost(renderer)) {
      return false;
    }
    try {
      renderer.render(scene, camera);
      return true;
    } catch (err) {
      console.warn("WebGL render aborted due to context issue:", err);
      return false;
    }
  };

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    if (isDisposed) return;
    isContextLost = true;
    stageUnavailable = true;
    stopLoop();
    activeBinding?.setWebglUnavailable(true);
    activeBinding?.setIsSceneReady(true);

    if (contextRecoveryTimer === null && contextRecoveryAttempts < MAX_CONTEXT_RECOVERY_ATTEMPTS) {
      contextRecoveryTimer = window.setTimeout(() => {
        contextRecoveryTimer = null;
        if (isContextLost && !isDisposed) {
          reinitializeRenderer();
        }
      }, 500);
    }
  };

  const handleContextRestored = () => {
    if (isDisposed) return;
    clearRecoveryTimer();
    contextRecoveryAttempts = 0;
    isContextLost = false;
    stageUnavailable = false;
    buildEnvironment(renderer);
    activeBinding?.setWebglUnavailable(false);
    if (stageReady && activeBinding) {
      activeBinding.setIsSceneReady(true);
      resize();
      safeRender();
    }
    startLoop();
  };

  const detachRendererListeners = (targetRenderer: any) => {
    const el = targetRenderer?.domElement;
    if (!el) return;
    el.removeEventListener("webglcontextlost", handleContextLost, false);
    el.removeEventListener("webglcontextrestored", handleContextRestored, false);
  };

  const attachRendererListeners = (targetRenderer: any) => {
    const el = targetRenderer?.domElement;
    if (!el) return;
    el.addEventListener("webglcontextlost", handleContextLost, false);
    el.addEventListener("webglcontextrestored", handleContextRestored, false);
  };

  const reinitializeRenderer = (): boolean => {
    clearRecoveryTimer();
    if (
      isDisposed ||
      webglContextBlocked ||
      contextRecoveryAttempts >= MAX_CONTEXT_RECOVERY_ATTEMPTS
    ) {
      return false;
    }
    contextRecoveryAttempts += 1;

    stopLoop();
    disposeEnvironment();
    if (renderer) {
      detachRendererListeners(renderer);
      disposeWebGLRenderer(renderer);
      renderer = null;
    }

    const nextRenderer = createLightweightRenderer(THREE);
    if (!nextRenderer) {
      isContextLost = true;
      stageUnavailable = true;
      activeBinding?.setWebglUnavailable(true);
      activeBinding?.setIsSceneReady(true);
      return false;
    }

    renderer = nextRenderer;
    if (stageRef) {
      stageRef.renderer = renderer;
    }
    attachRendererListeners(renderer);
    buildEnvironment(renderer);

    if (activeBinding && renderer.domElement.parentElement !== activeBinding.mountEl) {
      activeBinding.mountEl.appendChild(renderer.domElement);
    }

    isContextLost = false;
    stageUnavailable = false;
    activeBinding?.setWebglUnavailable(false);
    if (activeBinding) {
      activeBinding.setIsSceneReady(stageReady);
      resize();
      safeRender();
      startLoop();
    }
    return true;
  };

  attachRendererListeners(renderer);
  buildEnvironment(renderer);

  const hemiDarkSky = new THREE.Color("#8FA8B8");
  const hemiLightSky = new THREE.Color("#FFFFFF");
  const hemiDarkGround = new THREE.Color("#0E1316");
  const hemiLightGround = new THREE.Color("#D8D3C9");
  const hemiLight = new THREE.HemisphereLight(
    initialLight ? "#FFFFFF" : "#8FA8B8",
    initialLight ? "#D8D3C9" : "#0E1316",
    initialLight ? 1.25 : 0.95,
  );
  scene.add(hemiLight);

  const key = new THREE.DirectionalLight("#EEF4F8", initialLight ? 2.3 : 2.6);
  key.position.set(2.4, 3.0, 2.2);
  scene.add(key);

  const rim = new THREE.DirectionalLight("#E5C07B", 2.5);
  rim.position.set(-2.5, 1.9, -2.0);
  scene.add(rim);

  const coolRim = new THREE.DirectionalLight("#F4F9FF", 2.2);
  coolRim.position.set(1.9, 1.8, -2.4);
  scene.add(coolRim);

  const leftCoolRim = new THREE.DirectionalLight("#E2EEFA", 1.15);
  leftCoolRim.position.set(-1.6, 1.2, -2.3);
  scene.add(leftCoolRim);

  const frontFill = new THREE.DirectionalLight("#7F97A8", initialLight ? 0.85 : 0.62);
  frontFill.position.set(0, 0.35, 2.6);
  scene.add(frontFill);

  const signingKey = new THREE.DirectionalLight("#FFF2D6", 1.8);
  signingKey.position.set(0.35, 0.78, 2.55);
  signingKey.target.position.set(0, 0.22, 0.26);
  scene.add(signingKey);
  scene.add(signingKey.target);

  const makeStudioBokehTex = (
    baseHex: string,
    orbs: Array<{ x: number; y: number; r: number; color: string }>,
  ) => {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, size, size);

      ctx.save();
      if (typeof ctx.filter === "string") {
        ctx.filter = "blur(48px)";
      }
      for (const orb of orbs) {
        const g = ctx.createRadialGradient(
          orb.x * size,
          orb.y * size,
          0,
          orb.x * size,
          orb.y * size,
          orb.r * size,
        );
        g.addColorStop(0, orb.color);
        g.addColorStop(0.65, orb.color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(orb.x * size, orb.y * size, orb.r * size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const bokehTexDark = makeStudioBokehTex("#0E1316", [
    { x: 0.24, y: 0.34, r: 0.42, color: "#1E2D36" },
    { x: 0.76, y: 0.62, r: 0.44, color: "#1E2D36" },
    { x: 0.52, y: 0.44, r: 0.38, color: "#26313A" },
    { x: 0.32, y: 0.72, r: 0.3, color: "#26313A" },
    { x: 0.64, y: 0.28, r: 0.28, color: "rgba(229, 192, 123, 0.10)" },
    { x: 0.38, y: 0.5, r: 0.24, color: "rgba(229, 192, 123, 0.10)" },
    { x: 0.54, y: 0.68, r: 0.2, color: "rgba(229, 192, 123, 0.08)" },
  ]);

  const bokehTexLight = makeStudioBokehTex("#F5F2EB", [
    { x: 0.24, y: 0.32, r: 0.44, color: "#E6E1D6" },
    { x: 0.78, y: 0.66, r: 0.42, color: "#E6E1D6" },
    { x: 0.5, y: 0.44, r: 0.36, color: "#FAF8F4" },
    { x: 0.34, y: 0.7, r: 0.28, color: "#EDE9DF" },
    { x: 0.66, y: 0.28, r: 0.3, color: "rgba(166, 118, 30, 0.10)" },
    { x: 0.38, y: 0.52, r: 0.24, color: "rgba(166, 118, 30, 0.10)" },
    { x: 0.54, y: 0.72, r: 0.22, color: "rgba(166, 118, 30, 0.08)" },
  ]);

  const bokehGeo = new THREE.PlaneGeometry(6.8, 4.6);
  const bokehGroup = new THREE.Group();
  bokehGroup.position.set(0, 0.34, -1.4);

  const bokehDarkPlane = new THREE.Mesh(
    bokehGeo,
    new THREE.MeshBasicMaterial({
      map: bokehTexDark,
      depthWrite: false,
      fog: false,
    }),
  );
  bokehDarkPlane.renderOrder = -3;
  bokehGroup.add(bokehDarkPlane);

  const bokehLightMat = new THREE.MeshBasicMaterial({
    map: bokehTexLight,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const bokehLightPlane = new THREE.Mesh(bokehGeo, bokehLightMat);
  bokehLightPlane.position.z = 0.002;
  bokehLightPlane.renderOrder = -2;
  bokehGroup.add(bokehLightPlane);

  scene.add(bokehGroup);

  const clayDarkColor = new THREE.Color("#252D34");
  const clayLightColor = new THREE.Color("#DDE2E7");
  const jointDarkColor = new THREE.Color("#14191D");
  const jointLightColor = new THREE.Color("#36404A");
  const goldDarkColor = new THREE.Color("#E5B85C");
  const goldLightColor = new THREE.Color("#D69E2E");
  const goldDarkEmissive = new THREE.Color("#B8862D");
  const goldLightEmissive = new THREE.Color("#8F6418");
  const knuckleDarkColor = new THREE.Color("#1E252B");
  const knuckleLightColor = new THREE.Color("#2B2418");
  const trailDarkColor = new THREE.Color("#E5C07B");
  const trailLightColor = new THREE.Color("#B8862D");

  // Procedural matte tactile micro-grain texture (eliminates wet/plastic gloss on hands & armor)
    const grainCanvas = document.createElement("canvas");
    grainCanvas.width = 256;
    grainCanvas.height = 256;
    const gCtx = grainCanvas.getContext("2d");
    if (gCtx) {
      const imgData = gCtx.createImageData(256, 256);
      const d = imgData.data;
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < d.length; i += 4) {
        // Fine tactile ceramic/polymer grain + subtle micro-speckle
        const n = 118 + Math.floor((rand() - 0.5) * 44) + Math.floor((rand() - 0.5) * 22);
        const v = Math.max(70, Math.min(185, n));
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 255;
      }
      gCtx.putImageData(imgData, 0, 0);
    }
    const matteGrainTex = new THREE.CanvasTexture(grainCanvas);
    matteGrainTex.wrapS = THREE.RepeatWrapping;
    matteGrainTex.wrapT = THREE.RepeatWrapping;
    matteGrainTex.repeat.set(14, 14);

    const clay = new THREE.MeshPhysicalMaterial({
    color: initialLight ? "#DDE2E7" : "#252D34",
    metalness: initialLight ? 0.25 : 0.55,
    roughness: initialLight ? 0.45 : 0.44,
    clearcoat: 0.15,
    clearcoatRoughness: 0.78, bumpMap: matteGrainTex, bumpScale: 0.0018, roughnessMap: matteGrainTex, clearcoat: 0.0, envMapIntensity: 0.55,
  });

  const joint = new THREE.MeshStandardMaterial({
    color: initialLight ? "#36404A" : "#14191D",
    metalness: 0.65,
    roughness: 0.38,
  });

  const gold = new THREE.MeshStandardMaterial({
    color: initialLight ? "#D69E2E" : "#E5B85C",
    metalness: initialLight ? 0.72 : 0.78,
    roughness: initialLight ? 0.28 : 0.26,
    emissive: initialLight ? "#8F6418" : "#B8862D",
    emissiveIntensity: initialLight ? 0.06 : 0.08,
  });

  const createTrainerHandMaterial = (isLeftHand: boolean) => {
    const boneCodes = new Float32Array(32);
    const mat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      metalness: 0.08,
      roughness: 0.34,
    });
    mat.onBeforeCompile = (shader: any) => {
      shader.uniforms.uBoneCodes = { value: boneCodes };
      shader.uniforms.uIsLeft = { value: isLeftHand ? 1.0 : -1.0 };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform float uBoneCodes[32];\nvarying vec3 vHandBindPos;\nvarying vec3 vHandBindNorm;\nvarying float vBoneCode;",
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vHandBindPos = position;
          vHandBindNorm = normal;
          #ifdef USE_SKINNING
            int domIdx = int(skinIndex.x);
            float bestW = skinWeight.x;
            if (skinWeight.y > bestW) { bestW = skinWeight.y; domIdx = int(skinIndex.y); }
            if (skinWeight.z > bestW) { bestW = skinWeight.z; domIdx = int(skinIndex.z); }
            if (skinWeight.w > bestW) { domIdx = int(skinIndex.w); }
            vBoneCode = (domIdx >= 0 && domIdx < 32) ? uBoneCodes[domIdx] : 0.0;
          #else
            vBoneCode = 0.0;
          #endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uIsLeft;
          varying vec3 vHandBindPos;
          varying vec3 vHandBindNorm;
          varying float vBoneCode;
          float palmGlowVal = 0.0;
          vec3 getFingerPalette(int fId) {
            if (fId == 1) return vec3(1.00, 0.62, 0.04);
            if (fId == 2) return vec3(0.02, 0.52, 0.98);
            if (fId == 3) return vec3(0.02, 0.78, 0.44);
            if (fId == 4) return vec3(0.56, 0.22, 0.98);
            if (fId == 5) return vec3(0.98, 0.18, 0.38);
            return vec3(0.95, 0.97, 0.99);
          }`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          int codeInt = int(floor(vBoneCode + 0.5));
          int fingerId = codeInt / 10;
          int tier = codeInt - fingerId * 10;

          float palmFacing = vHandBindNorm.x * uIsLeft;
          bool isRightInnerPalm = (uIsLeft < 0.0 && fingerId == 0 && palmFacing > 0.15 && length(vec2(vHandBindPos.z - 0.014, vHandBindPos.y - 0.004)) < 0.0185);
          bool isCamoZone = (fingerId == 0 && !isRightInnerPalm);

          vec3 srgbCol = getFingerPalette(fingerId);

          if (isCamoZone) {
            vec2 p = vec2(vHandBindPos.z * 95.0 + uIsLeft * 1.7, vHandBindPos.y * 95.0 - uIsLeft * 1.1);
            vec2 warp = vec2(
              sin(p.y * 0.85 + cos(p.x * 0.65)) * 1.35,
              cos(p.x * 0.80 - sin(p.y * 0.70)) * 1.35
            );
            vec2 q = p + warp;
            float n1 = sin(q.x * 0.72 + cos(q.y * 0.68));
            float n2 = cos(q.y * 0.95 - sin(q.x * 0.55));
            float field = (n1 * 0.58 + n2 * 0.42) * 0.5 + 0.5;

            int patchId = 0;
            if (field > 0.82) patchId = 5;
            else if (field > 0.66) patchId = 4;
            else if (field > 0.49) patchId = 3;
            else if (field > 0.32) patchId = 2;
            else if (field > 0.16) patchId = 1;

            srgbCol = getFingerPalette(patchId);
          }

          vec3 baseCol = pow(srgbCol, vec3(2.2));
          if (fingerId > 0) {
            if (tier == 1) baseCol *= 0.88;
            else if (tier == 2) baseCol *= 1.05;
            else if (tier == 3) baseCol *= 1.28;
          }

          vec2 palmUv = vec2(vHandBindPos.z - 0.014, vHandBindPos.y - 0.004);
          float palmDist = length(palmUv);
          float aa = max(fwidth(palmDist) * 1.2, 0.0003);

          float outerRing = 1.0 - smoothstep(0.0014 - aa, 0.0014 + aa, abs(palmDist - 0.0145));
          float innerRing = 1.0 - smoothstep(0.0010 - aa, 0.0010 + aa, abs(palmDist - 0.0088));
          float crossAxis = min(abs(palmUv.x), abs(palmUv.y));
          float tickBand = (1.0 - smoothstep(0.0008 - aa, 0.0008 + aa, crossAxis))
            * smoothstep(0.010, 0.011, palmDist) * (1.0 - smoothstep(0.0175, 0.0185, palmDist));
          float blackSymbolMask = isRightInnerPalm ? max(max(outerRing, innerRing), tickBand) : 0.0;

          float corePulse = isRightInnerPalm ? (1.0 - smoothstep(0.0038 - aa, 0.0038 + aa, palmDist)) : 0.0;
          palmGlowVal = corePulse;

          vec3 trueBlackLinear = vec3(0.004, 0.005, 0.007);
          vec3 goldCoreLinear = pow(vec3(1.00, 0.72, 0.14), vec3(2.2));
          diffuseColor.rgb = mix(baseCol, trueBlackLinear, blackSymbolMask);
          diffuseColor.rgb = mix(diffuseColor.rgb, goldCoreLinear, corePulse);`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.00, 0.68, 0.12) * palmGlowVal * 0.85;`,
        );
    };
    return { mat, boneCodes };
  };
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: initialLight ? "#D69E2E" : "#E5C07B",
    roughness: 0.16,
    metalness: 0.94,
    emissive: initialLight ? "#B8862D" : "#E5C07B",
    emissiveIntensity: 0.38,
  });

  const magneticCuffGoldMat = new THREE.MeshStandardMaterial({
    color: initialLight ? "#D69E2E" : "#F2D590",
    roughness: 0.18,
    metalness: 0.9,
    emissive: initialLight ? "#B8862D" : "#E5C07B",
    emissiveIntensity: initialLight ? 0.95 : 1.4,
  });

  const handJointMat = new THREE.MeshStandardMaterial({
    color: initialLight ? "#2B2418" : "#1E252B",
    metalness: 0.7,
    roughness: 0.35,
  });

  const pin = new THREE.MeshStandardMaterial({
    color: initialLight ? "#2B2418" : "#1E252B",
    metalness: 0.7,
    roughness: 0.35,
  });

  const root = new THREE.Group();
  scene.add(root);

  const body = new THREE.Group();
  root.add(body);

  const primitiveHands = new THREE.Group();
  root.add(primitiveHands);

  const rawPts: [number, number][] = [
    [0, -0.56],
    [0.23, -0.54],
    [0.26, -0.4],
    [0.21, -0.32],
    [0.23, -0.22],
    [0.2, -0.19],
    [0.25, -0.08],
    [0.22, -0.05],
    [0.33, 0.14],
    [0.35, 0.27],
    [0.14, 0.34],
    [0.09, 0.36],
    [0, 0.36],
  ];
  const pts: any[] = rawPts.map(([x, y]) => new THREE.Vector2(x, y));

  const torsoGeo = new THREE.LatheGeometry(pts, 40);
  torsoGeo.scale(1.06, 1, 0.62);
  body.add(new THREE.Mesh(torsoGeo, clay));

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.086, 0.18, 28), joint);
  neck.position.set(0, 0.42, 0.01);
  body.add(neck);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.012, 10, 36), gold);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.37, 0.01);
  body.add(collar);

  const head = new THREE.Group();
  head.position.set(0, 0.61, 0.03);

  const cran = new THREE.SphereGeometry(0.148, 36, 36);
  cran.scale(0.86, 1.16, 0.96);
  head.add(new THREE.Mesh(cran, clay));
  body.add(head);

  const makeArm = () => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.076, 24, 24), joint);
    const u = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 1, 12, 20), clay);
    const eb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 20), joint);
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.043, 1, 12, 20), clay);
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.036, 20, 20), joint);

    body.add(s, u, eb, f, w);

    return { s, u, eb, f, w };
  };

  const lArm = makeArm();
  const rArm = makeArm();

  const makeHand = (): HandRig => {
    const palmShape = new THREE.Shape();

    palmShape.moveTo(-0.042, -0.065);
    palmShape.lineTo(0.042, -0.065);
    palmShape.lineTo(0.062, 0.055);
    palmShape.lineTo(0.02, 0.068);
    palmShape.lineTo(-0.025, 0.068);
    palmShape.lineTo(-0.062, 0.048);
    palmShape.closePath();

    const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
    });

    palmGeo.center();

    const palm = new THREE.Mesh(palmGeo, gold);

    const bones = BONES.map(([, b]) => {
      const isDistal = b % 4 === 0;

      const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(isDistal ? 0.011 : 0.0135, 1, 8, 12),
        gold,
      );

      primitiveHands.add(mesh);
      return mesh;
    });

    const joints = Array.from({ length: 21 }, (_, idx) => {
      const tip = idx > 0 && idx % 4 === 0;

      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(tip ? 0.012 : 0.015, 14, 14),
        tip ? gold : pin,
      );

      primitiveHands.add(mesh);
      return mesh;
    });

    primitiveHands.add(palm);

    return { palm, bones, joints };
  };

  const lHand = makeHand();
  const rHand = makeHand();

  const TRAIL = 26;
  const trailPoints = Array.from({ length: TRAIL }, () => new THREE.Vector3());
  const trailCurvePoint = new THREE.Vector3();
  const trailVert = new THREE.Vector3();
  const tipWorldPos = new THREE.Vector3();
  const tipPrevWorldPos = new THREE.Vector3();
  const tipOffsetDir = new THREE.Vector3();
  let trailCount = 0;
  let trailOffsetX: number | null = null;
  let prevFrameF = 0;
  let lastSignVersion = getSignVersion();
  let trailTickCounter = 0;
  let wasLiveMode = false;

  const buildTaperedTube = (
    curve: any,
    tubularSegments: number,
    radialSegments: number,
    minRadius: number,
    maxRadius: number,
  ) => {
    const geo = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
    const pos = geo.attributes.position;
    const ringStride = radialSegments + 1;

    for (let i = 0; i <= tubularSegments; i++) {
      const t = i / tubularSegments;
      const tipTaper = 1 - 0.28 * Math.pow(t, 12);
      const radius = (minRadius + (maxRadius - minRadius) * Math.pow(t, 1.45)) * tipTaper;
      curve.getPointAt(t, trailCurvePoint);

      for (let j = 0; j < ringStride; j++) {
        const idx = i * ringStride + j;
        trailVert.fromBufferAttribute(pos, idx);
        trailVert.sub(trailCurvePoint).multiplyScalar(radius).add(trailCurvePoint);
        pos.setXYZ(idx, trailVert.x, trailVert.y, trailVert.z);
      }
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  };

  const createTrailMaterial = (hexColor: string, maxOpacity: number, fadePower: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uOpacity: { value: maxOpacity },
        uFadePower: { value: fadePower },
      },
      vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
      fragmentShader: `
            uniform vec3 uColor;
            uniform float uOpacity;
            uniform float uFadePower;
            varying vec2 vUv;
            void main() {
              float tail = clamp(vUv.x, 0.0, 1.0);
              float fade = pow(tail, uFadePower);
              float tipSoft = 1.0 - 0.14 * pow(tail, 14.0);
              float alpha = uOpacity * fade * tipSoft;
              if (alpha < 0.004) discard;
              gl_FragColor = vec4(uColor, alpha);
            }
          `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  const trailCoreMat = createTrailMaterial(initialLight ? "#B8862D" : "#E5C07B", 0.88, 1.85);
  const trailGlowMat = createTrailMaterial(
    initialLight ? "#B8862D" : "#E5C07B",
    initialLight ? 0.26 : 0.34,
    2.2,
  );
  if (initialLight) {
    trailCoreMat.blending = THREE.NormalBlending;
    trailGlowMat.blending = THREE.NormalBlending;
  }

  const emptyGeo = new THREE.BufferGeometry();
  const trailCoreMesh = new THREE.Mesh(emptyGeo, trailCoreMat);
  const trailGlowMesh = new THREE.Mesh(emptyGeo.clone(), trailGlowMat);
  trailCoreMesh.visible = false;
  trailGlowMesh.visible = false;
  trailCoreMesh.frustumCulled = false;
  trailGlowMesh.frustumCulled = false;
  root.add(trailGlowMesh, trailCoreMesh);

  const resetTrail = () => {
    trailCount = 0;
    trailOffsetX = null;
    trailCoreMesh.visible = false;
    trailGlowMesh.visible = false;
  };

  const findBone = (model: any, name: string) =>
    model.getObjectByName(name) || model.getObjectByName(name.replace("mixamorig", "mixamorig:"));

  const createRetargetBone = (bone: any, preferredChild?: any): RetargetBone | null => {
    if (!bone) return null;

    const child = preferredChild || (bone.children ?? []).find((c: any) => c.isBone);

    const localAxis = new THREE.Vector3(0, 1, 0);
    if (child && child.position.lengthSq() > 1e-6) {
      localAxis.copy(child.position).normalize();
    }

    const restQuat = bone.quaternion.clone();
    const restDirInParent = localAxis.applyQuaternion(restQuat).normalize();

    return { bone, restQuat, restDirInParent };
  };

  const createRetargetWrist = (
    bone: any,
    indexBone: any,
    middleBone: any,
    pinkyBone: any,
    isLeft: boolean,
  ): RetargetWrist | null => {
    const base = createRetargetBone(bone, middleBone);
    if (!base) return null;

    const pWrist = new THREE.Vector3();
    const pIndex = new THREE.Vector3();
    const pMiddle = new THREE.Vector3();
    const pPinky = new THREE.Vector3();

    bone.getWorldPosition(pWrist);
    if (middleBone) middleBone.getWorldPosition(pMiddle);
    if (indexBone) indexBone.getWorldPosition(pIndex);
    if (pinkyBone) pinkyBone.getWorldPosition(pPinky);

    const yRest = pMiddle.sub(pWrist);
    if (yRest.lengthSq() < 1e-6) yRest.set(isLeft ? 1 : -1, 0, 0);
    yRest.normalize();

    const acrossRest = pPinky.sub(pIndex);
    if (acrossRest.lengthSq() < 1e-6) acrossRest.set(0, 0, -1);
    acrossRest.normalize();

    const zRest = new THREE.Vector3();
    if (isLeft) {
      zRest.crossVectors(acrossRest, yRest);
    } else {
      zRest.crossVectors(yRest, acrossRest);
    }
    if (zRest.lengthSq() < 1e-6) zRest.set(0, -1, 0);
    zRest.normalize();

    const xRest = new THREE.Vector3().crossVectors(yRest, zRest).normalize();
    zRest.crossVectors(xRest, yRest).normalize();

    const restBasis = new THREE.Matrix4().makeBasis(xRest, yRest, zRest);
    const restWorldBasisInv = new THREE.Quaternion().setFromRotationMatrix(restBasis).invert();
    const restWorldQuat = bone.getWorldQuaternion(new THREE.Quaternion());

    return {
      ...base,
      restWorldBasisInv,
      restWorldQuat,
      isLeft,
    };
  };

  const addArmorGoldAccents = (model: any, sourceMeshes: any[]): WristTether[] => {
    const tmpScale = new THREE.Vector3();
    const tmpOrigin = new THREE.Vector3();
    const tmpAxisWorld = new THREE.Vector3();
    const tmpVert = new THREE.Vector3();
    const tmpRel = new THREE.Vector3();
    const Z_AXIS = new THREE.Vector3(0, 0, 1);

    const getUnitScale = (bone: any) => {
      bone.getWorldScale(tmpScale);
      return 1 / Math.max(1e-5, Math.abs(tmpScale.x));
    };

    const measureBoneSliceRadius = (
      bone: any,
      axisLocal: any,
      offsetWorld: number,
      boneNameMatch: string,
    ): number | null => {
      bone.updateWorldMatrix(true, false);
      bone.getWorldPosition(tmpOrigin);
      const boneQuat = bone.getWorldQuaternion(new THREE.Quaternion());
      tmpAxisWorld.copy(axisLocal).applyQuaternion(boneQuat).normalize();
      const sliceCenter = tmpOrigin.clone().addScaledVector(tmpAxisWorld, offsetWorld);

      const radii: number[] = [];
      const match = boneNameMatch.toLowerCase();

      sourceMeshes.forEach((m) => {
        if (!m.isSkinnedMesh || !m.geometry?.attributes?.position) return;
        const skeleton = m.skeleton;
        const posAttr = m.geometry.attributes.position;
        const si = m.geometry.attributes.skinIndex;
        const sw = m.geometry.attributes.skinWeight;
        if (!skeleton || !si || !sw) return;

        const boneIndices = new Set<number>();
        skeleton.bones.forEach((b: any, idx: number) => {
          if (String(b?.name ?? "").toLowerCase() === match) {
            boneIndices.add(idx);
          }
        });
        if (boneIndices.size === 0) return;

        m.updateWorldMatrix(true, false);
        const stride = Math.max(1, Math.floor(posAttr.count / 2400));
        for (let i = 0; i < posAttr.count; i += stride) {
          let w = 0;
          for (let k = 0; k < 4; k++) {
            if (boneIndices.has(Math.round(si.getComponent(i, k)))) {
              w += sw.getComponent(i, k);
            }
          }
          if (w < 0.35) continue;

          tmpVert.fromBufferAttribute(posAttr, i).applyMatrix4(m.matrixWorld);
          tmpRel.subVectors(tmpVert, sliceCenter);
          const along = tmpRel.dot(tmpAxisWorld);
          if (Math.abs(along) > 0.04) continue;

          tmpRel.addScaledVector(tmpAxisWorld, -along);
          const r = tmpRel.length();
          if (r > 0.015 && r < 0.28) radii.push(r);
        }
      });

      if (radii.length < 6) return null;
      radii.sort((a, b) => a - b);
      return radii[Math.floor(radii.length * 0.45)];
    };

    const addFlushBoneRing = (
      bone: any,
      childBone: any,
      boneExactName: string,
      offsetWorld: number,
      tubeRadiusWorld: number,
    ) => {
      if (!bone) return;
      const axisLocal = new THREE.Vector3(0, 1, 0);
      if (childBone && childBone.position.lengthSq() > 1e-6) {
        axisLocal.copy(childBone.position).normalize();
      }

      const radiusWorld = measureBoneSliceRadius(bone, axisLocal, offsetWorld, boneExactName);
      if (!radiusWorld) return;

      const u = getUnitScale(bone);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radiusWorld * u, tubeRadiusWorld * u, 10, 40),
        goldTrimMat,
      );
      ring.name = `GoldTrim_${boneExactName}`;
      ring.quaternion.setFromUnitVectors(Z_AXIS, axisLocal);
      ring.position.copy(axisLocal).multiplyScalar(offsetWorld * u);
      bone.add(ring);
    };

    const spine1Bone = findBone(model, "mixamorigSpine1");
    const spine2Bone = findBone(model, "mixamorigSpine2");
    const neckBone = findBone(model, "mixamorigNeck");
    const headBone = findBone(model, "mixamorigHead");

    addFlushBoneRing(spine1Bone, spine2Bone, "mixamorigSpine1", 0.02, 0.0024);
    addFlushBoneRing(neckBone, headBone, "mixamorigNeck", 0.015, 0.0022);

    if (spine2Bone) {
      const tattooCanvas = document.createElement("canvas");
      tattooCanvas.width = 1024;
      tattooCanvas.height = 1024;
      const tCtx = tattooCanvas.getContext("2d");
      if (tCtx) {
        tCtx.clearRect(0, 0, 1024, 1024);
        const cx = 512;
        const cy = 512;

        // Subtle arc-reactor core & rim bloom (keeps dark ring channels visible while glowing softly)
        const coreGlow = tCtx.createRadialGradient(cx, cy, 35, cx, cy, 390);
        coreGlow.addColorStop(0.0, "rgba(255, 248, 225, 0.52)");
        coreGlow.addColorStop(0.28, "rgba(247, 217, 150, 0.24)");
        coreGlow.addColorStop(0.62, "rgba(229, 192, 123, 0.12)");
        coreGlow.addColorStop(0.88, "rgba(229, 192, 123, 0.03)");
        coreGlow.addColorStop(1.0, "rgba(229, 192, 123, 0.0)");
        tCtx.fillStyle = coreGlow;
        tCtx.beginPath();
        tCtx.arc(cx, cy, 390, 0, Math.PI * 2);
        tCtx.fill();

        tCtx.save();
        tCtx.shadowColor = "rgba(255, 236, 178, 0.95)";
        tCtx.shadowBlur = 22;

        // Outer ring
        tCtx.strokeStyle = "#FFF0C4";
        tCtx.lineWidth = 26;
        tCtx.beginPath();
        tCtx.arc(cx, cy, 316, 0, Math.PI * 2);
        tCtx.stroke();

        // Inner ring
        tCtx.strokeStyle = "#FFF4D2";
        tCtx.lineWidth = 20;
        tCtx.beginPath();
        tCtx.arc(cx, cy, 198, 0, Math.PI * 2);
        tCtx.stroke();

        // Luminous arc-reactor center core
        tCtx.shadowColor = "#FFFDF5";
        tCtx.shadowBlur = 30;
        tCtx.fillStyle = "#FFFDF7";
        tCtx.beginPath();
        tCtx.arc(cx, cy, 88, 0, Math.PI * 2);
        tCtx.fill();
        tCtx.restore();
      }

      const tattooTex = new THREE.CanvasTexture(tattooCanvas);
      tattooTex.colorSpace = THREE.SRGBColorSpace;
      tattooTex.wrapS = THREE.ClampToEdgeWrapping;
      tattooTex.wrapT = THREE.ClampToEdgeWrapping;
      tattooTex.anisotropy = 8;

      const uSpine2WorldPos = { value: new THREE.Vector3() };
      const uSpine2WorldQuat = { value: new THREE.Quaternion() };
      const uReactorPulse = { value: 1.0 };
      const chestClay = clay.clone();
      chestClay.onBeforeCompile = (shader: any) => {
        shader.uniforms.uChestTattoo = { value: tattooTex };
        shader.uniforms.uSpine2WorldPos = uSpine2WorldPos;
        shader.uniforms.uSpine2WorldQuat = uSpine2WorldQuat;
        shader.uniforms.uReactorPulse = uReactorPulse;
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
            uniform vec3 uSpine2WorldPos;
            uniform vec4 uSpine2WorldQuat;
            varying vec3 vChestRelPos;
            varying vec3 vChestRelNorm;
            vec3 rotateByInvQuat(vec3 v, vec4 q) {
              vec3 u = -q.xyz;
              float s = q.w;
              return 2.0 * dot(u, v) * u + (s * s - dot(u, u)) * v + 2.0 * s * cross(u, v);
            }`,
          )
          .replace(
            "#include <project_vertex>",
            `vec4 wpTat = modelMatrix * vec4(transformed, 1.0);
            vChestRelPos = rotateByInvQuat(wpTat.xyz - uSpine2WorldPos, uSpine2WorldQuat);
            vec3 wnTat = normalize(mat3(modelMatrix) * objectNormal);
            vChestRelNorm = rotateByInvQuat(wnTat, uSpine2WorldQuat);
            #include <project_vertex>`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            "#include <common>\nuniform sampler2D uChestTattoo;\nuniform float uReactorPulse;\nvarying vec3 vChestRelPos;\nvarying vec3 vChestRelNorm;",
          )
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            vec4 chestGlowInk = vec4(0.0);
            if (vChestRelNorm.z > -0.35 && vChestRelPos.z > 0.01) {
              vec2 uvCircle = vec2(
                (vChestRelPos.x + 0.044) / 0.088,
                (vChestRelPos.y - 0.028) / 0.088
              );
              float radialDist = length(uvCircle - vec2(0.5));
              if (radialDist < 0.48) {
                float edgeFade = 1.0 - smoothstep(0.38, 0.48, radialDist);
                chestGlowInk = texture2D(uChestTattoo, uvCircle);
                chestGlowInk.a *= edgeFade;
                diffuseColor.rgb = mix(diffuseColor.rgb, chestGlowInk.rgb, chestGlowInk.a);
              }
            }`,
          )
          .replace(
            "#include <emissivemap_fragment>",
            `#include <emissivemap_fragment>
            totalEmissiveRadiance += chestGlowInk.rgb * chestGlowInk.a * (1.65 * uReactorPulse);`,
          );
      };
      chestClay.customProgramCacheKey = () => "karin-chest-arc-reactor-v1";

      const tmpScale = new THREE.Vector3();
      sourceMeshes.forEach((m) => {
        if (!String(m.name ?? "").toLowerCase().includes("joint")) {
          m.material = chestClay;
          m.material.needsUpdate = true;
          const prevRender = m.onBeforeRender;
          m.onBeforeRender = function (...args: any[]) {
            spine2Bone.updateWorldMatrix(true, false);
            spine2Bone.matrixWorld.decompose(uSpine2WorldPos.value, uSpine2WorldQuat.value, tmpScale);
            uReactorPulse.value = 0.92 + 0.14 * Math.sin(performance.now() * 0.0024);
            if (typeof prevRender === "function") prevRender.apply(this, args);
          };
        }
      });
    }

    // Continuous C2 Catmull-Rom sculpted mannequin abdomen & hourglass waist (zero horizontal wave rings)
    if (spine1Bone) {
      const u1 = getUnitScale(spine1Bone);

      // Single continuous spline from deep pelvis socket -> snatched waist -> ribcage core
      const torsoSpline = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0.112, 0.084, -0.255), // Pelvis socket anchor
          new THREE.Vector3(0.146, 0.104, -0.180), // Hip / iliac crest
          new THREE.Vector3(0.122, 0.088, -0.095), // Lower abdomen taper
          new THREE.Vector3(0.110, 0.080,  0.005), // Snatched hourglass waist center
          new THREE.Vector3(0.128, 0.092,  0.072), // Lower ribcage flare
          new THREE.Vector3(0.144, 0.104,  0.125), // Upper ribcage tucked inside chest shell
        ],
        false,
        "centripetal",
        0.5,
      );

      const radialSegs = 80;
      const heightSegs = 64;
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      for (let iy = 0; iy <= heightSegs; iy++) {
        const v = iy / heightSegs; // 0 = pelvis, 1 = upper ribcage
        const pt = torsoSpline.getPoint(v);
        const rx = pt.x;
        const rz = pt.y;
        const y = pt.z;

        const upperBridge = Math.pow(Math.max(0, (v - 0.55) / 0.45), 1.35);

        for (let ix = 0; ix <= radialSegs; ix++) {
          const u = ix / radialSegs;
          const theta = -Math.PI * 0.5 + u * Math.PI * 2;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);

          const frontFocus = Math.max(0, sinT);
          const frontArchBridge = 0.022 * upperBridge * Math.pow(frontFocus, 1.3);

          const x = cosT * rx;
          const z = sinT * rz + frontArchBridge;

          positions.push(x, y, z);
          uvs.push(u, v);
        }
      }

      const stride = radialSegs + 1;
      for (let iy = 0; iy < heightSegs; iy++) {
        for (let ix = 0; ix < radialSegs; ix++) {
          const a = iy * stride + ix;
          const b = a + 1;
          const c = (iy + 1) * stride + ix;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      const waistGeo = new THREE.BufferGeometry();
      waistGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      waistGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      waistGeo.setIndex(indices);
      waistGeo.computeVertexNormals();

      // Weld back-center seam normals so studio lighting glides seamlessly around the torso
      const wNorm = waistGeo.attributes.normal;
      for (let iy = 0; iy <= heightSegs; iy++) {
        const i0 = iy * stride;
        const iLast = iy * stride + radialSegs;
        const nx = (wNorm.getX(i0) + wNorm.getX(iLast)) * 0.5;
        const ny = (wNorm.getY(i0) + wNorm.getY(iLast)) * 0.5;
        const nz = (wNorm.getZ(i0) + wNorm.getZ(iLast)) * 0.5;
        const len = Math.hypot(nx, ny, nz) || 1;
        wNorm.setXYZ(i0, nx / len, ny / len, nz / len);
        wNorm.setXYZ(iLast, nx / len, ny / len, nz / len);
      }
      wNorm.needsUpdate = true;

      const waistMesh = new THREE.Mesh(waistGeo, clay);
      waistMesh.name = "KarinHourglassWaistSolid";
      waistMesh.scale.setScalar(u1);
      waistMesh.position.set(0, -0.015 * u1, 0.014 * u1);
      spine1Bone.add(waistMesh);
    }

    const cuffGlowMat = new THREE.MeshBasicMaterial({
      color: "#FFE296",
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const foreCapMat = new THREE.MeshStandardMaterial({
      color: "#1B2328",
      roughness: 0.35,
      metalness: 0.85,
      side: THREE.DoubleSide,
    });

    const createTetherBeamMaterial = (
      hexColor: string,
      opacity: number,
      phase: number,
      intensity = 1.4,
    ) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(hexColor) },
          uOpacity: { value: opacity },
          uIntensity: { value: intensity },
          uTime: { value: 0 },
          uPhase: { value: phase },
        },
        vertexShader: `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
        fragmentShader: `
              uniform vec3 uColor;
              uniform float uOpacity;
              uniform float uIntensity;
              uniform float uTime;
              uniform float uPhase;
              varying vec2 vUv;
              void main() {
                float y = clamp(vUv.y, 0.0, 1.0);
                float ends = 0.58 + 0.42 * pow(abs(y - 0.5) * 2.0, 1.35);
                float wave = 0.65 + 0.35 * sin(y * 10.0 - uTime * 4.2 + uPhase);
                float alpha = clamp(uOpacity * ends * wave, 0.0, 1.0);
                gl_FragColor = vec4(uColor * uIntensity, alpha);
              }
            `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

    const createTetherParticleMaterial = (phase: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color("#FFE49E") },
          uIntensity: { value: 1.4 },
          uTime: { value: 0 },
          uPhase: { value: phase },
        },
        vertexShader: `
              attribute float aScale;
              uniform float uTime;
              uniform float uPhase;
              varying float vAlpha;
              void main() {
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                float twinkle = 0.6 + 0.4 * sin(uTime * 5.0 + aScale * 18.0 + uPhase);
                vAlpha = twinkle;
                gl_PointSize = clamp((20.0 * aScale) / max(0.35, -mvPosition.z), 1.8, 10.0);
                gl_Position = projectionMatrix * mvPosition;
              }
            `,
        fragmentShader: `
              uniform vec3 uColor;
              uniform float uIntensity;
              varying float vAlpha;
              void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                if (d > 0.5) discard;
                float soft = pow(1.0 - d * 2.0, 2.0);
                gl_FragColor = vec4(uColor * uIntensity, clamp(soft * vAlpha * 0.95, 0.0, 1.0));
              }
            `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

    const MAGNETIC_GAP_WORLD = 0.055;
    const tethers: WristTether[] = [];

    (["Left", "Right"] as const).forEach((side, sideIdx) => {
      const foreArm = findBone(model, `mixamorig${side}ForeArm`);
      const hand = findBone(model, `mixamorig${side}Hand`);
      const mid1 = findBone(model, `mixamorig${side}HandMiddle1`);
      if (!foreArm || !hand) return;

      addFlushBoneRing(foreArm, hand, `mixamorig${side}ForeArm`, 0.09, 0.002);

      const foreAxisLocal = hand.position.clone();
      const foreLenLocal = foreAxisLocal.length();
      if (foreLenLocal < 1e-6) return;
      foreAxisLocal.divideScalar(foreLenLocal);

      const foreU = getUnitScale(foreArm);
      const foreLenWorld = foreLenLocal / foreU;

      const measuredCuffR =
        measureBoneSliceRadius(
          foreArm,
          foreAxisLocal,
          Math.max(0.02, foreLenWorld - 0.012),
          `mixamorig${side}ForeArm`,
        ) ?? 0.036;

      const cuffRadiusWorld = Math.max(0.026, Math.min(0.052, measuredCuffR));
      const cuffPosLocal = foreAxisLocal
        .clone()
        .multiplyScalar(Math.max(0, foreLenLocal - 0.003 * foreU));

      const cuffRing = new THREE.Mesh(
        new THREE.TorusGeometry(cuffRadiusWorld * foreU, 0.0036 * foreU, 12, 40),
        magneticCuffGoldMat,
      );
      cuffRing.name = `GoldMagneticCuff_${side}`;
      cuffRing.quaternion.setFromUnitVectors(Z_AXIS, foreAxisLocal);
      cuffRing.position.copy(cuffPosLocal);
      foreArm.add(cuffRing);

      const cuffHalo = new THREE.Mesh(
        new THREE.TorusGeometry(cuffRadiusWorld * 0.72 * foreU, 0.0018 * foreU, 8, 32),
        cuffGlowMat,
      );
      cuffHalo.quaternion.setFromUnitVectors(Z_AXIS, foreAxisLocal);
      cuffHalo.position.copy(cuffPosLocal).addScaledVector(foreAxisLocal, 0.002 * foreU);
      foreArm.add(cuffHalo);

      const foreCap = new THREE.Mesh(
        new THREE.CircleGeometry(cuffRadiusWorld * 0.96 * foreU, 32),
        foreCapMat,
      );
      foreCap.quaternion.setFromUnitVectors(Z_AXIS, foreAxisLocal);
      foreCap.position.copy(cuffPosLocal).addScaledVector(foreAxisLocal, -0.001 * foreU);
      foreArm.add(foreCap);

      const foreCore = new THREE.Mesh(
        new THREE.CircleGeometry(cuffRadiusWorld * 0.32 * foreU, 24),
        cuffGlowMat,
      );
      foreCore.quaternion.setFromUnitVectors(Z_AXIS, foreAxisLocal);
      foreCore.position.copy(cuffPosLocal).addScaledVector(foreAxisLocal, 0.0025 * foreU);
      foreArm.add(foreCore);

      const foreAnchor = new THREE.Object3D();
      foreAnchor.name = `TetherForeAnchor_${side}`;
      foreAnchor.position.copy(cuffPosLocal).addScaledVector(foreAxisLocal, 0.0025 * foreU);
      foreArm.add(foreAnchor);

      hand.position.addScaledVector(foreAxisLocal, MAGNETIC_GAP_WORLD * foreU);

      const handAxisLocal = new THREE.Vector3(0, 1, 0);
      if (mid1 && mid1.position.lengthSq() > 1e-6) {
        handAxisLocal.copy(mid1.position).normalize();
      }
      const handU = getUnitScale(hand);
      const collarRadiusWorld = cuffRadiusWorld * 0.8;
      const collarPosLocal = handAxisLocal.clone().multiplyScalar(-0.002 * handU);

      const collarRing = new THREE.Mesh(
        new THREE.TorusGeometry(collarRadiusWorld * handU, 0.003 * handU, 12, 40),
        magneticCuffGoldMat,
      );
      collarRing.name = `GoldMagneticCollar_${side}`;
      collarRing.quaternion.setFromUnitVectors(Z_AXIS, handAxisLocal);
      collarRing.position.copy(collarPosLocal);
      hand.add(collarRing);

      const collarHalo = new THREE.Mesh(
        new THREE.TorusGeometry(collarRadiusWorld * 0.68 * handU, 0.0015 * handU, 8, 32),
        cuffGlowMat,
      );
      collarHalo.quaternion.setFromUnitVectors(Z_AXIS, handAxisLocal);
      collarHalo.position.copy(collarPosLocal).addScaledVector(handAxisLocal, -0.002 * handU);
      hand.add(collarHalo);

      const handCap = new THREE.Mesh(
        new THREE.CircleGeometry(collarRadiusWorld * 0.94 * handU, 32),
        foreCap.material,
      );
      handCap.quaternion.setFromUnitVectors(Z_AXIS, handAxisLocal);
      handCap.position.copy(collarPosLocal).addScaledVector(handAxisLocal, 0.001 * handU);
      hand.add(handCap);

      const handCore = new THREE.Mesh(
        new THREE.CircleGeometry(collarRadiusWorld * 0.3 * handU, 24),
        cuffGlowMat,
      );
      handCore.quaternion.setFromUnitVectors(Z_AXIS, handAxisLocal);
      handCore.position.copy(collarPosLocal).addScaledVector(handAxisLocal, -0.0022 * handU);
      hand.add(handCore);

      const handAnchor = new THREE.Object3D();
      handAnchor.name = `TetherHandAnchor_${side}`;
      handAnchor.position.copy(collarPosLocal).addScaledVector(handAxisLocal, -0.0022 * handU);
      hand.add(handAnchor);

      const phase = sideIdx * 1.9;
      const beamCoreMat = createTetherBeamMaterial("#FFE49E", 0.86, phase, 1.4);
      const beamAuraMat = createTetherBeamMaterial("#E5C07B", 0.44, phase + 0.5, 1.4);

      const beamCore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0028, 0.0036, 1, 12, 1, true),
        beamCoreMat,
      );
      beamCore.frustumCulled = false;
      beamCore.renderOrder = 4;

      const beamAura = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.014, 1, 14, 1, true),
        beamAuraMat,
      );
      beamAura.frustumCulled = false;
      beamAura.renderOrder = 3;

      const particleCount = 12;
      const pPositions = new Float32Array(particleCount * 3);
      const pScales = new Float32Array(particleCount);
      for (let i = 0; i < particleCount; i++) {
        pScales[i] = 0.55 + ((i * 37) % 10) * 0.09;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
      pGeo.setAttribute("aScale", new THREE.BufferAttribute(pScales, 1));
      const pMat = createTetherParticleMaterial(phase);
      const particles = new THREE.Points(pGeo, pMat);
      particles.frustumCulled = false;
      particles.renderOrder = 5;

      root.add(beamAura, beamCore, particles);

      const sharedTime = { value: 0 };
      beamCoreMat.uniforms.uTime = sharedTime;
      beamAuraMat.uniforms.uTime = sharedTime;
      pMat.uniforms.uTime = sharedTime;

      tethers.push({
        foreAnchor,
        handAnchor,
        beamCore,
        beamAura,
        particles,
        particleCount,
        shaderUniforms: { uTime: sharedTime },
        phase,
      });

      const handAxisForCrease = new THREE.Vector3(0, 1, 0);
      if (mid1 && mid1.position.lengthSq() > 1e-6) {
        handAxisForCrease.copy(mid1.position).normalize();
      }

      const idx1 = findBone(model, `mixamorig${side}HandIndex1`);
      const pnk1 = findBone(model, `mixamorig${side}HandPinky1`);
      const thm1 = findBone(model, `mixamorig${side}HandThumb1`);
      if (idx1 && pnk1) {
        const pIdx = idx1.position.clone();
        const pPnk = pnk1.position.clone();
        const knuckleSpan = pIdx.distanceTo(pPnk);
        if (knuckleSpan > 1e-4) {
          const creaseMid = pIdx.clone().add(pPnk).multiplyScalar(0.5);
          const creasePos = creaseMid.multiplyScalar(0.72);
          const acrossDir = pPnk.clone().sub(pIdx).normalize();
          const creaseLen = knuckleSpan * 0.96;
          const creaseRadius = 0.0028 * handU;

          const creaseBar = new THREE.Mesh(
            new THREE.CapsuleGeometry(creaseRadius, creaseLen, 6, 12),
            handJointMat,
          );
          creaseBar.name = `PalmCrease_${side}`;
          creaseBar.position.copy(creasePos);
          creaseBar.quaternion.setFromUnitVectors(UP, acrossDir);
        }
      }

      if (thm1 && idx1) {
        const tMid = thm1.position
          .clone()
          .multiplyScalar(0.55)
          .add(idx1.position.clone().multiplyScalar(0.45));
        const tDir = idx1.position.clone().sub(thm1.position);
        const tLen = tDir.length();
        if (tLen > 1e-4) {
          const thumbCrease = new THREE.Mesh(
            new THREE.CapsuleGeometry(0.0022 * handU, tLen * 0.52, 6, 10),
            handJointMat,
          );
          thumbCrease.name = `ThumbCrease_${side}`;
          thumbCrease.position.copy(tMid).multiplyScalar(0.84);
          thumbCrease.quaternion.setFromUnitVectors(UP, tDir.normalize());
        }
      }

      const knuckleWorldRadii: Record<string, readonly [number, number, number]> = {
        Thumb: [0.0098, 0.0086, 0.0072],
        Index: [0.0094, 0.008, 0.0066],
        Middle: [0.0098, 0.0082, 0.0068],
        Ring: [0.0092, 0.0078, 0.0064],
        Pinky: [0.0082, 0.0068, 0.0056],
      };

      FINGER_CHAINS.forEach(({ prefix }) => {
        const radii = knuckleWorldRadii[prefix] ?? [0.009, 0.0076, 0.0062];
        [1, 2, 3].forEach((segIdx, arrIdx) => {
          const b = findBone(model, `mixamorig${side}Hand${prefix}${segIdx}`);
          const nextB = findBone(model, `mixamorig${side}Hand${prefix}${segIdx + 1}`);
          if (!b) return;

          const bU = getUnitScale(b);
          const rWorld = radii[arrIdx];
          const boneAxis = new THREE.Vector3(0, 1, 0);
          if (nextB && nextB.position.lengthSq() > 1e-6) {
            boneAxis.copy(nextB.position).normalize();
          }

          const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(rWorld * 0.58 * bU, 12, 10),
            handJointMat,
          );
          sphere.name = `KnuckleJoint_${side}_${prefix}${segIdx}`;

          const band = new THREE.Mesh(
            new THREE.TorusGeometry(rWorld * 1.02 * bU, 0.0018 * bU, 8, 22),
            handJointMat,
          );
          band.name = `KnuckleBand_${side}_${prefix}${segIdx}`;
          band.quaternion.setFromUnitVectors(Z_AXIS, boneAxis);
        });
      });
    });

    return tethers;
  };

  const splitXbotHandMesh = (skinnedMesh: any, isJointMesh = false) => {
    const geometry = skinnedMesh.geometry;
    const skeleton = skinnedMesh.skeleton;
    const indexAttr = geometry?.index;
    const skinIndexAttr = geometry?.attributes?.skinIndex;
    const skinWeightAttr = geometry?.attributes?.skinWeight;

    if (!skeleton || !indexAttr || !skinIndexAttr || !skinWeightAttr) {
      return false;
    }

    const leftHandBoneIndices = new Set<number>();
    const rightHandBoneIndices = new Set<number>();
    const handBoneIndices = new Set<number>();
    let leftForeArmIdx = -1;
    let rightForeArmIdx = -1;
    let leftHandIdx = -1;
    let rightHandIdx = -1;

    skeleton.bones.forEach((b: any, idx: number) => {
      const n = String(b?.name ?? "").toLowerCase();
      if (n.includes("leftforearm")) leftForeArmIdx = idx;
      if (n.includes("rightforearm")) rightForeArmIdx = idx;
      if (n.endsWith("lefthand") || n.endsWith(":lefthand")) {
        leftHandIdx = idx;
      }
      if (n.endsWith("righthand") || n.endsWith(":righthand")) {
        rightHandIdx = idx;
      }
      if (n.includes("lefthand")) {
        leftHandBoneIndices.add(idx);
        handBoneIndices.add(idx);
      } else if (n.includes("righthand")) {
        rightHandBoneIndices.add(idx);
        handBoneIndices.add(idx);
      }
    });

    if (handBoneIndices.size === 0) return false;

    const vertexWeights = (vertexIndex: number) => {
      let lw = 0;
      let rw = 0;
      for (let k = 0; k < 4; k++) {
        const bIdx = Math.round(skinIndexAttr.getComponent(vertexIndex, k));
        const w = skinWeightAttr.getComponent(vertexIndex, k);
        if (leftHandBoneIndices.has(bIdx)) lw += w;
        else if (rightHandBoneIndices.has(bIdx)) rw += w;
      }
      return { lw, rw, total: lw + rw };
    };

    const bodyIndices: number[] = [];
    const handIndices: number[] = [];
    const bodyVerts = new Set<number>();
    const leftHandVerts = new Set<number>();
    const rightHandVerts = new Set<number>();

    for (let i = 0; i < indexAttr.count; i += 3) {
      const a = indexAttr.getX(i);
      const b = indexAttr.getX(i + 1);
      const c = indexAttr.getX(i + 2);
      const wa = vertexWeights(a);
      const wb = vertexWeights(b);
      const wc = vertexWeights(c);
      const avgWeight = (wa.total + wb.total + wc.total) / 3;

      if (isJointMesh && avgWeight > 0.12 && avgWeight < 0.88) {
        continue;
      }

      if (avgWeight >= 0.5) {
        handIndices.push(a, b, c);
      } else {
        bodyIndices.push(a, b, c);
        bodyVerts.add(a);
        bodyVerts.add(b);
        bodyVerts.add(c);
      }
    }

    if (handIndices.length === 0 || bodyIndices.length === 0) {
      return false;
    }

    const bodyGeo = geometry.clone();
    const bodySI = bodyGeo.attributes.skinIndex.clone();
    const bodySW = bodyGeo.attributes.skinWeight.clone();
    bodyVerts.forEach((v) => {
      const idxArr = [
        Math.round(bodySI.getX(v)),
        Math.round(bodySI.getY(v)),
        Math.round(bodySI.getZ(v)),
        Math.round(bodySI.getW(v)),
      ];
      const wArr = [bodySW.getX(v), bodySW.getY(v), bodySW.getZ(v), bodySW.getW(v)];
      let changed = false;
      for (let k = 0; k < 4; k++) {
        if (wArr[k] <= 0) continue;
        if (leftHandBoneIndices.has(idxArr[k]) && leftForeArmIdx >= 0) {
          idxArr[k] = leftForeArmIdx;
          changed = true;
        } else if (rightHandBoneIndices.has(idxArr[k]) && rightForeArmIdx >= 0) {
          idxArr[k] = rightForeArmIdx;
          changed = true;
        }
      }
      if (changed) {
        const sum = wArr[0] + wArr[1] + wArr[2] + wArr[3] || 1;
        bodySI.setXYZW(v, idxArr[0], idxArr[1], idxArr[2], idxArr[3]);
        bodySW.setXYZW(v, wArr[0] / sum, wArr[1] / sum, wArr[2] / sum, wArr[3] / sum);
      }
    });
    bodyGeo.setAttribute("skinIndex", bodySI);
    bodyGeo.setAttribute("skinWeight", bodySW);
    bodyGeo.setIndex(bodyIndices);

    const handGeo = geometry.clone();
    const handSI = handGeo.attributes.skinIndex.clone();
    const handSW = handGeo.attributes.skinWeight.clone();
    const remapHandBucket = (verts: Set<number>, targetHandIdx: number) => {
      if (targetHandIdx < 0) return;
      verts.forEach((v) => {
        const idxArr = [
          Math.round(handSI.getX(v)),
          Math.round(handSI.getY(v)),
          Math.round(handSI.getZ(v)),
          Math.round(handSI.getW(v)),
        ];
        const wArr = [handSW.getX(v), handSW.getY(v), handSW.getZ(v), handSW.getW(v)];
        let changed = false;
        for (let k = 0; k < 4; k++) {
          if (wArr[k] <= 0) continue;
          if (!handBoneIndices.has(idxArr[k])) {
            idxArr[k] = targetHandIdx;
            changed = true;
          }
        }
        if (changed) {
          const sum = wArr[0] + wArr[1] + wArr[2] + wArr[3] || 1;
          handSI.setXYZW(v, idxArr[0], idxArr[1], idxArr[2], idxArr[3]);
          handSW.setXYZW(v, wArr[0] / sum, wArr[1] / sum, wArr[2] / sum, wArr[3] / sum);
        }
      });
    };
    remapHandBucket(leftHandVerts, leftHandIdx);
    remapHandBucket(rightHandVerts, rightHandIdx);
    handGeo.setAttribute("skinIndex", handSI);
    handGeo.setAttribute("skinWeight", handSW);
    handGeo.setIndex(handIndices);

    skinnedMesh.geometry = bodyGeo;
    skinnedMesh.material = isJointMesh ? joint : clay;
    skinnedMesh.frustumCulled = false;

    const handMesh = new THREE.SkinnedMesh(handGeo, gold);
    handMesh.name = `${skinnedMesh.name || "Xbot"}_HandsGold`;
    handMesh.frustumCulled = false;
    handMesh.bind(skeleton, skinnedMesh.bindMatrix);

    if (!sharedTemplateGeometries.has(geometry)) {
      geometry.dispose();
    }
    return true;
  };

  let glbRig: GlbRig | null = null;

  const reshapeXbotHourglass = (model: any, sourceMeshes: any[]) => {
    sourceMeshes.forEach((m) => {
      if (!m.isSkinnedMesh || !m.geometry?.attributes?.position) return;
      const mName = String(m.name ?? "").toLowerCase();
      const si = m.geometry.attributes.skinIndex;
      const sw = m.geometry.attributes.skinWeight;
      const bones = m.skeleton?.bones ?? [];

      if (mName.includes("joint") && m.geometry.index && si && sw) {
        const spineJointIndices = new Set<number>();
        bones.forEach((b: any, idx: number) => {
          const bn = String(b?.name ?? "").toLowerCase();
          if (bn.endsWith("spine") || bn.endsWith("spine1") || bn.endsWith("hips")) {
            spineJointIndices.add(idx);
          }
        });

        const idx = m.geometry.index;
        const kept: number[] = [];
        for (let i = 0; i < idx.count; i += 3) {
          const a = idx.getX(i);
          const b = idx.getX(i + 1);
          const c = idx.getX(i + 2);

          let spineW = 0;
          for (const v of [a, b, c]) {
            for (let k = 0; k < 4; k++) {
              if (spineJointIndices.has(Math.round(si.getComponent(v, k)))) {
                spineW += sw.getComponent(v, k);
              }
            }
          }
          if (spineW < 1.2) {
            kept.push(a, b, c);
          }
        }
        m.geometry.setIndex(kept);
      }
    });
  };

  const onGlbLoaded = async (model: any) => {
    model.scale.setScalar(1.38);
    model.position.set(0, -1.62, 0.02);
    model.updateMatrixWorld(true);

    const meshes: any[] = [];
    model.traverse((o: any) => {
      if (o.isMesh) meshes.push(o);
    });

    const hasNamedHandMesh = meshes.some((m) => {
      const n = String(m.name ?? "").toLowerCase();
      return (
        n.includes("hand") || n.includes("finger") || n.includes("thumb") || n.includes("palm")
      );
    });

    meshes.forEach((o: any) => {
      const name = String(o.name ?? "").toLowerCase();
      o.frustumCulled = false;

      const isJoint = name.includes("joint");
      const isHand =
        name.includes("hand") ||
        name.includes("finger") ||
        name.includes("thumb") ||
        name.includes("palm");

      const baseMat = isJoint ? joint : isHand ? gold : clay;
      o.material = baseMat;
      o.material.needsUpdate = true;

      if (!hasNamedHandMesh && o.isSkinnedMesh && !isHand) {
        try {
          const didSplit = splitXbotHandMesh(o, isJoint);
          if (!didSplit) {
            o.material = baseMat;
            o.material.needsUpdate = true;
          }
        } catch (err) {
          console.warn("Hand mesh split fallback:", err);
          o.material = baseMat;
          o.material.needsUpdate = true;
        }
      }
    });

    reshapeXbotHourglass(model, meshes);

    const loadGlbFile = (url: string): Promise<any | null> =>
      new Promise((resolve) => {
        const loader = new GLTFLoader();
        loader.load(
          url,
          (gltf: any) => { gltf.scene.traverse((child: any) => { if (child.isMesh) { child.material = gold; child.material.needsUpdate = true; } }); resolve(gltf.scene); },
          undefined,
          (err: any) => {
            console.warn(`Failed to load ${url}:`, err);
            resolve(null);
          },
        );
      });

    const [xrLeftHandScene, xrRightHandScene] = await Promise.all([
      loadGlbFile("/models/hand-left.glb"),
      loadGlbFile("/models/hand-right.glb"),
    ]);

    const mountSmoothHumanHand = (
      side: "Left" | "Right",
      handScene: any,
      mixamoHandBone: any,
    ): { chains: FingerRetargetChain[]; indexTip: any | null } | null => {
      if (!handScene || !mixamoHandBone) return null;

      const { mat: handMat, boneCodes } = createTrainerHandMaterial(side === "Left");
      handScene.traverse((obj: any) => {
        if (obj.isMesh) {
          if (obj.skeleton?.bones) {
            obj.skeleton.bones.forEach((b: any, idx: number) => {
              if (idx >= 32) return;
              const n = String(b?.name || "").toLowerCase();
              let fId = 0;
              if (n.includes("thumb")) fId = 1;
              else if (n.includes("index")) fId = 2;
              else if (n.includes("middle")) fId = 3;
              else if (n.includes("ring")) fId = 4;
              else if (n.includes("pinky")) fId = 5;

              let tId = 0;
              if (n.includes("distal") || n.includes("tip")) tId = 3;
              else if (n.includes("intermediate")) tId = 2;
              else if (n.includes("proximal")) tId = 1;
              else fId = 0;

              boneCodes[idx] = fId * 10 + tId;
            });
          }
          obj.material = handMat;
          obj.material.needsUpdate = true;
          obj.frustumCulled = false;
        }
      });

      const xrWrist = handScene.getObjectByName("wrist");
      const xrMidProx = handScene.getObjectByName("middle-finger-phalanx-proximal");
      const xrIdxProx = handScene.getObjectByName("index-finger-phalanx-proximal");
      const xrPnkProx = handScene.getObjectByName("pinky-finger-phalanx-proximal");
      if (!xrWrist || !xrMidProx || !xrIdxProx || !xrPnkProx) return null;

      const wPos = xrWrist.position.clone();
      const mPos = xrMidProx.position.clone();
      const iPos = xrIdxProx.position.clone();
      const pPos = xrPnkProx.position.clone();

      const srcY = mPos.clone().sub(wPos);
      const xrPalmLen = Math.max(0.05, srcY.length());
      srcY.normalize();

      const srcAcross = pPos.clone().sub(iPos).normalize();
      const srcZ = new THREE.Vector3();
      if (side === "Left") srcZ.crossVectors(srcAcross, srcY);
      else srcZ.crossVectors(srcY, srcAcross);
      srcZ.normalize();
      const srcX = new THREE.Vector3().crossVectors(srcY, srcZ).normalize();
      srcZ.crossVectors(srcX, srcY).normalize();
      const srcBasis = new THREE.Matrix4().makeBasis(srcX, srcY, srcZ);
      const qSrcInv = new THREE.Quaternion().setFromRotationMatrix(srcBasis).invert();

      const mixMid1 = findBone(model, `mixamorig${side}HandMiddle1`);
      const mixIdx1 = findBone(model, `mixamorig${side}HandIndex1`);
      const mixPnk1 = findBone(model, `mixamorig${side}HandPinky1`);

      const dstY = new THREE.Vector3(0, 1, 0);
      let mixPalmLenLocal = 0.08;
      if (mixMid1 && mixMid1.position.lengthSq() > 1e-6) {
        mixPalmLenLocal = mixMid1.position.length();
        dstY.copy(mixMid1.position).normalize();
      }
      const dstAcross = new THREE.Vector3(0, 0, -1);
      if (mixIdx1 && mixPnk1) {
        dstAcross.copy(mixPnk1.position).sub(mixIdx1.position);
        if (dstAcross.lengthSq() > 1e-6) dstAcross.normalize();
      }
      const dstZ = new THREE.Vector3();
      if (side === "Left") dstZ.crossVectors(dstAcross, dstY);
      else dstZ.crossVectors(dstY, dstAcross);
      if (dstZ.lengthSq() < 1e-6) dstZ.set(0, -1, 0);
      dstZ.normalize();
      const dstX = new THREE.Vector3().crossVectors(dstY, dstZ).normalize();
      dstZ.crossVectors(dstX, dstY).normalize();
      const dstBasis = new THREE.Matrix4().makeBasis(dstX, dstY, dstZ);
      const qDst = new THREE.Quaternion().setFromRotationMatrix(dstBasis);

      handScene.position.copy(wPos).negate().addScaledVector(srcY, 0.012);

      const mountPivot = new THREE.Group();
      mountPivot.name = `SmoothHumanHand_${side}`;
      mountPivot.quaternion.copy(qDst).multiply(qSrcInv);
      const scaleFactor = (mixPalmLenLocal / xrPalmLen) * 1.06;
      mountPivot.scale.setScalar(scaleFactor);
      mountPivot.position.set(0, 0, 0);
      mountPivot.add(handScene);

      const handMagRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.027 / scaleFactor, 0.0032 / scaleFactor, 12, 28),
        gold,
      );
      handMagRing.name = `HandMaglevRing_${side}`;
      handMagRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dstY);
      handMagRing.position.copy(dstY).multiplyScalar(0.008 / scaleFactor);
      mountPivot.add(handMagRing);

      const handMagCore = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.024 / scaleFactor,
          0.024 / scaleFactor,
          0.003 / scaleFactor,
          24,
        ),
        new THREE.MeshStandardMaterial({ color: "#11161d", metalness: 0.7, roughness: 0.25 }),
      );
      handMagCore.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dstY);
      handMagCore.position.copy(dstY).multiplyScalar(0.007 / scaleFactor);
      mountPivot.add(handMagCore);

      mixamoHandBone.add(mountPivot);
      mixamoHandBone.updateMatrixWorld(true);

      const flexAxis = new THREE.Vector3().crossVectors(srcY, srcZ).normalize();
      const splayAxis = srcZ.clone();
      const oppAxis = srcY.clone();

      const xrBoneNames: Record<string, readonly [string, string, string, string]> = {
        Thumb: ["thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"],
        Index: [
          "index-finger-phalanx-proximal",
          "index-finger-phalanx-intermediate",
          "index-finger-phalanx-distal",
          "index-finger-tip",
        ],
        Middle: [
          "middle-finger-phalanx-proximal",
          "middle-finger-phalanx-intermediate",
          "middle-finger-phalanx-distal",
          "middle-finger-tip",
        ],
        Ring: [
          "ring-finger-phalanx-proximal",
          "ring-finger-phalanx-intermediate",
          "ring-finger-phalanx-distal",
          "ring-finger-tip",
        ],
        Pinky: [
          "pinky-finger-phalanx-proximal",
          "pinky-finger-phalanx-intermediate",
          "pinky-finger-phalanx-distal",
          "pinky-finger-tip",
        ],
      };

      const chains: FingerRetargetChain[] = FINGER_CHAINS.map(({ prefix, pairs, splayRad }) => {
        const names = xrBoneNames[prefix]!;
        const b0 = handScene.getObjectByName(names[0]);
        const b1 = handScene.getObjectByName(names[1]);
        const b2 = handScene.getObjectByName(names[2]);
        const b3 = handScene.getObjectByName(names[3]);

        const makeJoint = (b: any, prev: any): WebXrFkJoint => ({
          bone: b,
          restPos: b.position.clone(),
          restQuat: b.quaternion.clone(),
          restOffsetFromPrev: prev ? b.position.clone().sub(prev.position) : new THREE.Vector3(),
        });

        return {
          bones: [null, null, null],
          xrFk:
            b0 && b1 && b2 && b3 ? {
                  joints: [
                    makeJoint(b0, null),
                    makeJoint(b1, b0),
                    makeJoint(b2, b1),
                    makeJoint(b3, b2),
                  ],
                  flexAxis: flexAxis.clone(),
                  splayAxis: splayAxis.clone(),
                  oppAxis: oppAxis.clone(),
                }
              : undefined,
          pairs,
          splayRad,
        };
      });

      return {
        chains,
        indexTip: handScene.getObjectByName("index-finger-tip") || null,
      };
    };
    const buildFingerChains = (side: "Left" | "Right") =>
      FINGER_CHAINS.map(({ prefix, pairs, splayRad }) => {
        const b1 = findBone(model, `mixamorig${side}Hand${prefix}1`);
        const b2 = findBone(model, `mixamorig${side}Hand${prefix}2`);
        const b3 = findBone(model, `mixamorig${side}Hand${prefix}3`);
        const b4 = findBone(model, `mixamorig${side}Hand${prefix}4`);

        return {
          bones: [
            createRetargetBone(b1, b2),
            createRetargetBone(b2, b3),
            createRetargetBone(b3, b4),
          ],
          pairs,
          splayRad,
        };
      });

    const spine1Bone = findBone(model, "mixamorigSpine1");
    const spine2Bone = findBone(model, "mixamorigSpine2");
    const neckBone = findBone(model, "mixamorigNeck");
    const headBone = findBone(model, "mixamorigHead");

    const lArmBone = findBone(model, "mixamorigLeftArm");
    const lForeArmBone = findBone(model, "mixamorigLeftForeArm");
    const lHandBone = findBone(model, "mixamorigLeftHand");
    const lIndex1 = findBone(model, "mixamorigLeftHandIndex1");
    const lMiddle1 = findBone(model, "mixamorigLeftHandMiddle1");
    const lPinky1 = findBone(model, "mixamorigLeftHandPinky1");

    const rArmBone = findBone(model, "mixamorigRightArm");
    const rForeArmBone = findBone(model, "mixamorigRightForeArm");
    const rHandBone = findBone(model, "mixamorigRightHand");
    const rIndex1 = findBone(model, "mixamorigRightHandIndex1");
    const rIndex2 = findBone(model, "mixamorigRightHandIndex2");
    const rIndex3 = findBone(model, "mixamorigRightHandIndex3");
    const rIndex4 = findBone(model, "mixamorigRightHandIndex4");
    const rMiddle1 = findBone(model, "mixamorigRightHandMiddle1");
    const rPinky1 = findBone(model, "mixamorigRightHandPinky1");

    const mountedLeft = mountSmoothHumanHand("Left", xrLeftHandScene, lHandBone);
    const mountedRight = mountSmoothHumanHand("Right", xrRightHandScene, rHandBone);

    glbRig = {
      model,
      spine1: null,
      spine2: null,
      neck: null,
      head: null,
      lArm: createRetargetBone(lArmBone, lForeArmBone),
      lForeArm: createRetargetBone(lForeArmBone, lHandBone),
      lHand: createRetargetWrist(lHandBone, lIndex1, lMiddle1, lPinky1, true),
      rArm: createRetargetBone(rArmBone, rForeArmBone),
      rForeArm: createRetargetBone(rForeArmBone, rHandBone),
      rHand: createRetargetWrist(rHandBone, rIndex1, rMiddle1, rPinky1, false),
      rArmUpperLen: 0.38,
      rArmForeLen: 0.43,
      lFingers: mountedLeft?.chains ?? buildFingerChains("Left"),
      rFingers: mountedRight?.chains ?? buildFingerChains("Right"),
      rIndexTip: mountedRight?.indexTip || rIndex4 || rIndex3 || null,
      rIndexTipPrev: mountedRight?.indexTip ? null : !rIndex4 && rIndex3 ? rIndex2 || null : null,
      tethers: [],
    };

    try {
      glbRig.tethers = addArmorGoldAccents(model, meshes);
    } catch (err) {
      console.warn("Armor accent attachment warning:", err);
      glbRig.tethers = [];
    }

    body.visible = false;
    primitiveHands.visible = false;
    root.add(model);

    root.updateWorldMatrix(true, true);
    const qRootInitInv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const createRetargetPoseBone = (bone: any): RetargetPoseBone | null => {
      if (!bone) return null;
      const restInRootQuat = bone
        .getWorldQuaternion(new THREE.Quaternion())
        .premultiply(qRootInitInv);
      return { bone, restInRootQuat };
    };

    glbRig.spine1 = createRetargetPoseBone(spine1Bone);
    glbRig.spine2 = createRetargetPoseBone(spine2Bone);
    glbRig.neck = createRetargetPoseBone(neckBone);
    glbRig.head = createRetargetPoseBone(headBone);

    if (rArmBone && rForeArmBone && rHandBone) {
      const pS = new THREE.Vector3();
      const pE = new THREE.Vector3();
      const pW = new THREE.Vector3();
      rArmBone.getWorldPosition(pS);
      rForeArmBone.getWorldPosition(pE);
      rHandBone.getWorldPosition(pW);
      glbRig.rArmUpperLen = Math.max(0.24, pS.distanceTo(pE));
      glbRig.rArmForeLen = Math.max(0.24, pE.distanceTo(pW));
    }

    const box = new THREE.Box3().setFromObject(model);
    const hipsBone = findBone(model, "mixamorigHips");
    const hipsPos = new THREE.Vector3();

    framing.headTopY = box.max.y || 0.86;
    framing.waistY = box.min.y + (box.max.y - box.min.y) * 0.49;
    if (hipsBone) {
      hipsBone.getWorldPosition(hipsPos);
      framing.waistY = hipsPos.y - 0.1;
    }
    framing.minWidth = 1.08;
    updateCameraFraming();

    if (renderer && !isContextLost && !isWebGLContextLost(renderer)) {
      try {
        if (typeof renderer.compileAsync === "function") {
          await renderer.compileAsync(scene, camera);
        } else {
          renderer.compile(scene, camera);
        }
      } catch (err) {
        console.warn("Three.js compileAsync fallback:", err);
      }
    }

    stageReady = true;
    if (activeBinding && !isContextLost) {
      activeBinding.setIsSceneReady(true);
      safeRender();
      startLoop();
    }
  };

  loadXbotTemplate(GLTFLoader).then((template) => {
    if (!template) {
      stageReady = true;
      if (activeBinding && !isContextLost) {
        activeBinding.setIsSceneReady(true);
        safeRender();
        startLoop();
      }
      return;
    }
    void onGlbLoaded(template);
  });

  const resize = () => {
    if (!renderer || isDisposed) return;
    const w = activeBinding?.mountEl.clientWidth || 640;
    const h = activeBinding?.mountEl.clientHeight || 400;

    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    updateCameraFraming();
    renderer.setSize(w, h, false);
  };

  resize();

  const vN = new THREE.Vector3();
  const vLS = new THREE.Vector3();
  const vRS = new THREE.Vector3();
  const vLE = new THREE.Vector3();
  const vRE = new THREE.Vector3();
  const vLW = new THREE.Vector3();
  const vRW = new THREE.Vector3();
  const vFrom = new THREE.Vector3();
  const vTo = new THREE.Vector3();
  const vDir = new THREE.Vector3();
  const vLm0 = new THREE.Vector3();
  const vLm5 = new THREE.Vector3();
  const vLm9 = new THREE.Vector3();
  const vLm17 = new THREE.Vector3();
  const vPalmDir = new THREE.Vector3();
  const vPalmAcross = new THREE.Vector3();
  const vPalmNormal = new THREE.Vector3();
  const vPalmX = new THREE.Vector3();
  const vViewerBias = new THREE.Vector3();
  const vWorldX = new THREE.Vector3();
  const vWorldY = new THREE.Vector3();
  const vWorldZ = new THREE.Vector3();
  const qRootWorld = new THREE.Quaternion();
  const qParentWorld = new THREE.Quaternion();
  const qParentInv = new THREE.Quaternion();
  const qDelta = new THREE.Quaternion();
  const qTarget = new THREE.Quaternion();
  const qWorldBasis = new THREE.Quaternion();
  const qWorldTarget = new THREE.Quaternion();
  const qSplay = new THREE.Quaternion();
  const qFlex = new THREE.Quaternion();
  const mBasis = new THREE.Matrix4();

  const vShoulderMid = new THREE.Vector3();
  const vNoseRel = new THREE.Vector3();
  const vHeadLocal = new THREE.Vector3();
  const vSpine2Local = new THREE.Vector3();
  const vArmRoot = new THREE.Vector3();
  const vAnchorOffset = new THREE.Vector3();
  const vWristOffset = new THREE.Vector3();
  const vAnchorTarget = new THREE.Vector3();
  const vIkTarget = new THREE.Vector3();
  const vIkElbow = new THREE.Vector3();
  const vIkWrist = new THREE.Vector3();
  const vLeftArmRoot = new THREE.Vector3();
  const vLeftIkTarget = new THREE.Vector3();
  const vLeftIkPole = new THREE.Vector3();
  const vLeftIkElbow = new THREE.Vector3();
  const vLeftIkWrist = new THREE.Vector3();
  const vLeftPalmOverride = new THREE.Vector3();
  const vIkDir = new THREE.Vector3();
  const vIkPole = new THREE.Vector3();
  const vIkPoleHint = new THREE.Vector3(-0.82, -0.58, -0.24);
  const vPalmOverride = new THREE.Vector3();
  const vPalmTargetA = new THREE.Vector3();
  const vPalmTargetB = new THREE.Vector3();
  const qSpine1Offset = new THREE.Quaternion();
  const qSpine2Offset = new THREE.Quaternion();
  const qNeckOffset = new THREE.Quaternion();
  const qHeadOffset = new THREE.Quaternion();
  const qCumSpine = new THREE.Quaternion();
  const qCumNeck = new THREE.Quaternion();
  const qCumHead = new THREE.Quaternion();
  const qPoseDesiredWorld = new THREE.Quaternion();
  const AXIS_X = new THREE.Vector3(1, 0, 0);
  const AXIS_Y = new THREE.Vector3(0, 1, 0);
  const AXIS_Z = new THREE.Vector3(0, 0, 1);
  const qAxisPitch = new THREE.Quaternion();
  const qAxisYaw = new THREE.Quaternion();
  const qAxisRoll = new THREE.Quaternion();
  const vPrevPhalanx = new THREE.Vector3();
  const vClampFwd = new THREE.Vector3();
  const vClampCross = new THREE.Vector3();
  const vClampNorm = new THREE.Vector3();
  const vOrthoFallback = new THREE.Vector3();

  const MCP_MAX_FLEX_RAD = (75 * Math.PI) / 180;
  const PIP_MAX_FLEX_RAD = (80 * Math.PI) / 180;
  const DIP_MAX_FLEX_RAD = (55 * Math.PI) / 180;
  const FINGER_MAX_SPLAY_RAD = (10 * Math.PI) / 180;

  const THUMB_CMC_MAX_ABD_RAD = (35 * Math.PI) / 180;
  const THUMB_MCP_MAX_FLEX_RAD = (45 * Math.PI) / 180;
  const THUMB_IP_MAX_FLEX_RAD = (55 * Math.PI) / 180;

  const WRIST_MAX_PITCH_RAD = (45 * Math.PI) / 180;
  const WRIST_MAX_YAW_RAD = (25 * Math.PI) / 180;
  const WRIST_MAX_ROLL_RAD = (65 * Math.PI) / 180;

  const slerpShortestArc = (current: any, target: any, alpha: number) => {
    if (current.dot(target) < 0) {
      target.set(-target.x, -target.y, -target.z, -target.w);
    }
    current.slerp(target, alpha);
  };

  const composeAxisAngleQuat = (out: any, pitch: number, yaw: number, roll: number) => {
    qAxisYaw.setFromAxisAngle(AXIS_Y, yaw);
    qAxisPitch.setFromAxisAngle(AXIS_X, pitch);
    qAxisRoll.setFromAxisAngle(AXIS_Z, roll);
    return out.copy(qAxisYaw).multiply(qAxisPitch).multiply(qAxisRoll);
  };

  const clampFingerPhalanxDir = (
    dir: any,
    parentDir: any,
    palmX: any,
    palmNormal: any,
    isThumb: boolean,
    jointIdx: number,
    coupledPipFlexRad = 0,
  ): number => {
    vClampFwd.copy(parentDir);
    if (vClampFwd.lengthSq() < 1e-6) vClampFwd.set(0, 1, 0);
    vClampFwd.normalize();

    vClampCross.copy(palmX).addScaledVector(vClampFwd, -palmX.dot(vClampFwd));
    if (vClampCross.lengthSq() < 1e-6) {
      vOrthoFallback.copy(palmNormal).cross(vClampFwd);
      if (vOrthoFallback.lengthSq() < 1e-6) vOrthoFallback.set(1, 0, 0);
      vClampCross.copy(vOrthoFallback);
    }
    vClampCross.normalize();
    vClampNorm.crossVectors(vClampCross, vClampFwd).normalize();
    if (vClampNorm.dot(palmNormal) < 0) {
      vClampNorm.negate();
      vClampCross.negate();
    }

    const fwd = dir.dot(vClampFwd);
    const inward = dir.dot(vClampNorm); // positive curls inward toward palm
    const lat = dir.dot(vClampCross);

    const rawFlex = Math.atan2(inward, Math.max(0.01, fwd));
    let flexAngle = 0;
    let splayAngle = 0;

    if (isThumb) {
      if (jointIdx === 0) {
        flexAngle = THREE.MathUtils.clamp(rawFlex, 0, THUMB_CMC_MAX_ABD_RAD);
        const splayDenom = Math.max(0.04, Math.hypot(Math.max(0, fwd), Math.max(0, inward)));
        splayAngle = THREE.MathUtils.clamp(
          Math.atan2(lat, splayDenom),
          -THUMB_CMC_MAX_ABD_RAD,
          THUMB_CMC_MAX_ABD_RAD,
        );
      } else {
        const maxThumbFlex = jointIdx === 1 ? THUMB_MCP_MAX_FLEX_RAD : THUMB_IP_MAX_FLEX_RAD;
        flexAngle = THREE.MathUtils.clamp(rawFlex, 0, maxThumbFlex);
        splayAngle = 0;
      }
    } else if (jointIdx === 0) {
      flexAngle = THREE.MathUtils.clamp(rawFlex, 0, MCP_MAX_FLEX_RAD);
      const curlTaper = Math.max(0, 1 - flexAngle / MCP_MAX_FLEX_RAD);
      const maxSplay = FINGER_MAX_SPLAY_RAD * curlTaper;
      const splayDenom = Math.max(0.04, Math.hypot(Math.max(0, fwd), Math.max(0, inward)));
      splayAngle = THREE.MathUtils.clamp(Math.atan2(lat, splayDenom), -maxSplay, maxSplay);
    } else if (jointIdx === 1) {
      flexAngle = THREE.MathUtils.clamp(rawFlex, 0, PIP_MAX_FLEX_RAD);
      splayAngle = 0;
    } else {
      flexAngle = THREE.MathUtils.clamp(coupledPipFlexRad * 0.67, 0, DIP_MAX_FLEX_RAD);
      splayAngle = 0;
    }

    const cosF = Math.cos(flexAngle);
    const sinF = Math.sin(flexAngle);
    const cosS = Math.cos(splayAngle);
    const sinS = Math.sin(splayAngle);

    dir
      .set(0, 0, 0)
      .addScaledVector(vClampFwd, cosF * cosS)
      .addScaledVector(vClampNorm, sinF * cosS)
      .addScaledVector(vClampCross, sinS)
      .normalize();

    return flexAngle;
  };

  const headBaseline = { initialized: false, ny: 0.72, nz: 0.05 };
  const poseState = {
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
  };
  const MAX_FOREARM_TWIST_RAD = (10 * Math.PI) / 180;
  const TRANSITION_DURATION_SEC = 0.28;
  let lastTransToken = "";
  let lastTransSegIdx = -999;
  let transitionElapsed = TRANSITION_DURATION_SEC;
  let smoothForearmTwistR = 0;
  let smoothForearmTwistL = 0;
  const vForeAxisTmp = new THREE.Vector3();
  const qForeTwist = new THREE.Quaternion();
  const vGazeDir = new THREE.Vector3();
  const vLastActiveHandPos = new THREE.Vector3(-0.18, 0.2, 0.34);

  const applyPoseBoneOffset = (entry: RetargetPoseBone | null, qCumOffset: any, alpha: number) => {
    if (!entry || !entry.bone?.parent) return;
    qPoseDesiredWorld.copy(qRootWorld).multiply(qCumOffset).multiply(entry.restInRootQuat);
    entry.bone.parent.updateWorldMatrix(true, false);
    entry.bone.parent.getWorldQuaternion(qParentWorld);
    qParentInv.copy(qParentWorld).invert();
    qTarget.copy(qParentInv).multiply(qPoseDesiredWorld);
    slerpShortestArc(entry.bone.quaternion, qTarget, alpha);
  };

  const solveTwoBoneIK = (
    shoulder: any,
    target: any,
    poleHint: any,
    len1: number,
    len2: number,
    outElbow: any,
    outWrist: any,
  ) => {
    vIkDir.subVectors(target, shoulder);
    const rawDist = vIkDir.length();
    const minDist = Math.abs(len1 - len2) + 0.035;
    const maxDist = len1 + len2 - 0.015;
    const d = Math.max(minDist, Math.min(maxDist, rawDist));

    if (rawDist < 1e-5) {
      vIkDir.set(0, -1, 0);
    } else {
      vIkDir.divideScalar(rawDist);
    }

    outWrist.copy(shoulder).addScaledVector(vIkDir, d);

    const a = (len1 * len1 - len2 * len2 + d * d) / (2 * d);
    const hSq = Math.max(0, len1 * len1 - a * a);
    const h = Math.sqrt(hSq);

    vIkPole.copy(poleHint);
    const dot = vIkPole.dot(vIkDir);
    vIkPole.addScaledVector(vIkDir, -dot);
    if (vIkPole.lengthSq() < 1e-6) {
      vIkPole.set(-1, -0.45, -0.1);
      vIkPole.addScaledVector(vIkDir, -vIkPole.dot(vIkDir));
    }
    vIkPole.normalize();

    outElbow.copy(shoulder).addScaledVector(vIkDir, a).addScaledVector(vIkPole, h);
  };

  const vMidForearm = new THREE.Vector3();

  const pushOutsideTorso = (pt: any) => {
    const y = pt.y;
    if (y < -0.58 || y > 0.36) return;
    const rx = 0.22 + ((y + 0.35) * (0.27 - 0.22)) / (0.34 - -0.35);
    const rz = 0.165;
    const x = pt.x;
    const z = pt.z - 0.02;
    const ratio = Math.sqrt((x / rx) ** 2 + (z / rz) ** 2);
    if (ratio > 1e-5 && ratio < 1.0) {
      const scale = 1.03 / ratio;
      pt.x = x * scale;
      pt.z = z * scale + 0.02;
    }
  };

  const ensureArmClearance = (
    shoulder: any,
    elbow: any,
    wrist: any,
    side: 1 | -1,
    preserveWrist = false,
  ) => {
    const minElbowX = side * shoulder.x + 0.08;
    if (side * elbow.x < minElbowX) {
      elbow.x = side * (side * elbow.x + (minElbowX - side * elbow.x) * 0.85);
    }
    if (elbow.z < shoulder.z - 0.05) {
      elbow.z = shoulder.z - 0.05;
    }

    pushOutsideTorso(elbow);
    if (!preserveWrist) {
      if (Math.abs(wrist.x) < 0.28 && wrist.z < 0.2) {
        wrist.z += (0.22 - wrist.z) * 0.8;
      }
      pushOutsideTorso(wrist);
    }

    vMidForearm.lerpVectors(elbow, wrist, 0.5);
    const origMidX = vMidForearm.x;
    const origMidZ = vMidForearm.z;
    pushOutsideTorso(vMidForearm);
    const dx = vMidForearm.x - origMidX;
    const dz = vMidForearm.z - origMidZ;
    elbow.x += dx;
    elbow.z += dz;
    if (!preserveWrist) {
      wrist.x += dx;
      wrist.z += dz;
    }

    if (glbRig) {
      vIkDir.subVectors(elbow, shoulder);
      if (vIkDir.lengthSq() > 1e-6) {
        elbow.copy(shoulder).addScaledVector(vIkDir.normalize(), glbRig.rArmUpperLen);
      }

      vFrom.subVectors(shoulder, elbow).normalize();
      vTo.subVectors(wrist, elbow);
      const foreDist = vTo.length();
      if (foreDist > 1e-5) {
        vTo.divideScalar(foreDist);
        const cosA = THREE.MathUtils.clamp(vFrom.dot(vTo), -1, 1);
        const innerAngle = Math.acos(cosA);
        const minInner = (32 * Math.PI) / 180;
        const maxInner = (162 * Math.PI) / 180;
        if (innerAngle < minInner || innerAngle > maxInner) {
          const clamped = THREE.MathUtils.clamp(innerAngle, minInner, maxInner);
          vDir.copy(vTo).addScaledVector(vFrom, -cosA);
          if (vDir.lengthSq() < 1e-6) {
            vDir.set(side * 0.4, 0, 0.9);
            vDir.addScaledVector(vFrom, -vDir.dot(vFrom));
          }
          vDir.normalize();
          vTo
            .copy(vFrom)
            .multiplyScalar(Math.cos(clamped))
            .addScaledVector(vDir, Math.sin(clamped))
            .normalize();
        }
        wrist.copy(elbow).addScaledVector(vTo, glbRig.rArmForeLen);
      }
    }
  };

  const MIN_HAND_X_GAP = 0.16;
  const MIDLINE_Z_STAGGER = 0.04;

  const enforceTwoHandSeparation = (
    leftWrist: any,
    rightWrist: any,
    leftElbow: any,
    rightElbow: any,
    twoHanded: boolean,
  ) => {
    if (twoHanded) {
      if (rightWrist.x > -0.08) {
        const push = rightWrist.x + 0.08;
        rightWrist.x -= push;
        rightElbow.x -= push * 0.45;
      }
      if (leftWrist.x < 0.08) {
        const push = 0.08 - leftWrist.x;
        leftWrist.x += push;
        leftElbow.x += push * 0.45;
      }
    }

    const dy = Math.abs(leftWrist.y - rightWrist.y);
    const dx = leftWrist.x - rightWrist.x; // positive when properly separated (left=+X, right=-X)

    if (dx < MIN_HAND_X_GAP && dy < 0.38) {
      const deficit = MIN_HAND_X_GAP - dx;
      if (twoHanded) {
        leftWrist.x += deficit * 0.5;
        rightWrist.x -= deficit * 0.5;
        leftElbow.x += deficit * 0.25;
        rightElbow.x -= deficit * 0.25;
      } else {
        rightWrist.x -= deficit;
        rightElbow.x -= deficit * 0.4;
      }
    }

    const finalDx = Math.abs(leftWrist.x - rightWrist.x);
    if (finalDx < 0.24 && dy < 0.34) {
      const dz = rightWrist.z - leftWrist.z;
      if (Math.abs(dz) < MIDLINE_Z_STAGGER) {
        const needed = MIDLINE_Z_STAGGER - Math.abs(dz);
        rightWrist.z += needed * 0.65;
        leftWrist.z -= needed * 0.35;
      }
    }
  };

  const aimRetargetBone = (entry: RetargetBone | null, from: any, to: any, alpha = 1) => {
    if (!entry || !entry.bone?.parent) return;

    vDir.subVectors(to, from);
    if (vDir.lengthSq() < 1e-6) return;

    vDir.normalize().applyQuaternion(qRootWorld);
    entry.bone.parent.updateWorldMatrix(true, false);
    entry.bone.parent.getWorldQuaternion(qParentWorld);
    qParentInv.copy(qParentWorld).invert();
    vDir.applyQuaternion(qParentInv).normalize();

    qDelta.setFromUnitVectors(entry.restDirInParent, vDir);
    qTarget.copy(qDelta).multiply(entry.restQuat);

    if (alpha >= 1) {
      entry.bone.quaternion.copy(qTarget);
    } else {
      slerpShortestArc(entry.bone.quaternion, qTarget, alpha);
    }
  };

  const aimRetargetDirection = (entry: RetargetBone | null, rootLocalDir: any, alpha = 1) => {
    if (!entry || !entry.bone?.parent) return;
    if (rootLocalDir.lengthSq() < 1e-6) return;

    vDir.copy(rootLocalDir).normalize().applyQuaternion(qRootWorld);
    entry.bone.parent.updateWorldMatrix(true, false);
    entry.bone.parent.getWorldQuaternion(qParentWorld);
    qParentInv.copy(qParentWorld).invert();
    vDir.applyQuaternion(qParentInv).normalize();

    qDelta.setFromUnitVectors(entry.restDirInParent, vDir);
    qTarget.copy(qDelta).multiply(entry.restQuat);

    if (alpha >= 1) {
      entry.bone.quaternion.copy(qTarget);
    } else {
      slerpShortestArc(entry.bone.quaternion, qTarget, alpha);
    }
  };

  const setLm = (out: any, cur: number[], off: number, idx: number) => {
    const base = off + idx * 3;
    out.set(cur[base], -cur[base + 1], -cur[base + 2]);
  };

  const syncGlbHandFingers = (
    cur: number[],
    off: number,
    wristEntry: RetargetWrist | null,
    chains: FingerRetargetChain[],
    animPhase: number,
  ) => {
    setLm(vLm0, cur, off, 0);
    setLm(vLm5, cur, off, 5);
    setLm(vLm9, cur, off, 9);
    setLm(vLm17, cur, off, 17);

    vPalmDir.subVectors(vLm9, vLm0);
    if (vPalmDir.lengthSq() < 1e-6) vPalmDir.set(0, 1, 0);
    vPalmDir.normalize();

    vPalmAcross.subVectors(vLm17, vLm5);
    if (vPalmAcross.lengthSq() < 1e-6) {
      vPalmAcross.set(wristEntry?.isLeft ? 1 : -1, 0, 0);
    }
    vPalmAcross.normalize();

    if (wristEntry?.isLeft) {
      vPalmNormal.crossVectors(vPalmAcross, vPalmDir);
    } else {
      vPalmNormal.crossVectors(vPalmDir, vPalmAcross);
    }
    if (vPalmNormal.lengthSq() < 1e-6) vPalmNormal.set(0, 0, 1);
    vPalmNormal.normalize();

    vViewerBias.set(wristEntry?.isLeft ? 0.16 : -0.16, 0.14, 0.97).normalize();
    const viewerDot = vPalmNormal.dot(vViewerBias);
    if (viewerDot < 0.35) {
      const blend = viewerDot < 0 ? 0.78 : 0.48;
      vPalmNormal.lerp(vViewerBias, blend).normalize();
    }

    vPalmX.crossVectors(vPalmDir, vPalmNormal).normalize();
    vPalmNormal.crossVectors(vPalmX, vPalmDir).normalize();

    const wristRoll =
      Math.sin(animPhase + (wristEntry?.isLeft ? 0.6 : 0)) * (wristEntry?.isLeft ? 0.06 : 0.12);
    const wristPitch = Math.sin(animPhase * 2 + (wristEntry?.isLeft ? 0.4 : 0)) * 0.055;

    if (wristEntry && wristEntry.bone?.parent) {
      vWorldX.copy(vPalmX).applyQuaternion(qRootWorld);
      vWorldY.copy(vPalmDir).applyQuaternion(qRootWorld);
      vWorldZ.copy(vPalmNormal).applyQuaternion(qRootWorld);

      mBasis.makeBasis(vWorldX, vWorldY, vWorldZ);
      qWorldBasis.setFromRotationMatrix(mBasis);

      qSplay.setFromAxisAngle(vWorldZ, wristRoll);
      qFlex.setFromAxisAngle(vWorldX, wristPitch);
      qWorldBasis.premultiply(qSplay).premultiply(qFlex);

      qWorldTarget
        .copy(qWorldBasis)
        .multiply(wristEntry.restWorldBasisInv)
        .multiply(wristEntry.restWorldQuat);

      wristEntry.bone.parent.updateWorldMatrix(true, false);
      wristEntry.bone.parent.getWorldQuaternion(qParentWorld);
      qParentInv.copy(qParentWorld).invert();
      qTarget.copy(qParentInv).multiply(qWorldTarget);

      slerpShortestArc(wristEntry.bone.quaternion, qTarget, 0.52);
    }

    const pinkySign = vPalmAcross.dot(vPalmX) >= 0 ? 1 : -1;

    const curlEnvelope = 0.5 - 0.5 * Math.cos(animPhase);
    const targetCurls = getTargetCurls();
    const isActiveSignHand = !wristEntry?.isLeft;
    const useFallbackCurlBlend = !getHasMlPose();

    for (let c = 0; c < chains.length; c++) {
      const chain = chains[c];
      const fingerPhase = c * 0.38;

      const baseRestRad = (RELAXED_CURLS[c] * Math.PI) / 180;
      const targetSignRad = ((targetCurls[c] ?? RELAXED_CURLS[c]) * Math.PI) / 180;
      const activeCurlRad = isActiveSignHand ? baseRestRad + (targetSignRad - baseRestRad) * curlEnvelope
        : baseRestRad + Math.sin(animPhase - fingerPhase) * 0.12;

      vPrevPhalanx.copy(vPalmDir);
      let lastPipFlexRad = 0;
      for (let j = 0; j < chain.pairs.length; j++) {
        const [a, b] = chain.pairs[j];
        const entry = chain.bones[j];
        if (!entry) continue;

        setLm(vFrom, cur, off, a);
        setLm(vTo, cur, off, b);
        vDir.subVectors(vTo, vFrom);
        if (vDir.lengthSq() < 1e-6) continue;
        vDir.normalize();

        if (j === 0) {
          const splayAngle = -pinkySign * chain.splayRad;
          qSplay.setFromAxisAngle(vPalmNormal, splayAngle);
          vDir.applyQuaternion(qSplay);
        }

        const jointLag = j * 0.48;
        const breathingWave =
          Math.sin(animPhase - fingerPhase - jointLag) * (j === 0 ? 0.05 : j === 1 ? 0.075 : 0.095);

        const jointFactor =
          c === 0 ? j === 0 ? 0.25
              : j === 1 ? 0.45
                : 0.65
            : j === 0 ? 0.35
              : j === 1 ? 0.68
                : 0.9;
        const flexAngle =
          (useFallbackCurlBlend ? activeCurlRad * jointFactor * 0.35 : 0) + breathingWave;

        qFlex.setFromAxisAngle(vPalmX, flexAngle);
        vDir.applyQuaternion(qFlex).normalize();

        const clampedFlex = clampFingerPhalanxDir(
          vDir,
          vPrevPhalanx,
          vPalmX,
          vPalmNormal,
          c === 0,
          j,
          lastPipFlexRad,
        );
        if (j === 1) lastPipFlexRad = clampedFlex;
        vPrevPhalanx.copy(vDir);

        aimRetargetDirection(entry, vDir, 0.55);
      }
    }
  };

  const syncHand = (cur: number[], off: number, hand: HandRig) => {
    for (let i = 0; i < 21; i++) {
      hand.joints[i].position.set(cur[off + i * 3], -cur[off + i * 3 + 1], -cur[off + i * 3 + 2]);
    }

    BONES.forEach(([a, b], idx) => {
      alignMesh(hand.bones[idx], hand.joints[a].position, hand.joints[b].position);
    });

    alignMesh(hand.palm, hand.joints[0].position, hand.joints[9].position, 0.13);
  };

  const liveBlendedFrame = new Array<number>(141).fill(0);
  const vTetherA = new THREE.Vector3();
  const vTetherB = new THREE.Vector3();
  const vTetherDir = new THREE.Vector3();
  const vTetherMid = new THREE.Vector3();
  const vTetherOrtho1 = new THREE.Vector3();
  const vTetherOrtho2 = new THREE.Vector3();
  const vTetherRef = new THREE.Vector3();
  const vTetherUp = new THREE.Vector3(0, 1, 0);
  const qTether = new THREE.Quaternion();

  const hasHandData = (frame: number[], off: number) => {
    for (let k = 0; k < 63; k++) {
      if (Math.abs(frame[off + k] ?? 0) > 1e-4) return true;
    }
    return false;
  };

  const syncGlbHandFingersLive = (
    cur: number[],
    off: number,
    wristEntry: RetargetWrist | null,
    chains: FingerRetargetChain[],
    animPhase: number,
    slerpAlpha: number,
    liveOverride: boolean,
    palmNormalOverride: any = null,
    palmOverrideBlend = 0,
    aslPoseOverride: AslLetterPose | null = null,
    transitionRelaxAmount = 0,
  ) => {
    setLm(vLm0, cur, off, 0);
    setLm(vLm5, cur, off, 5);
    setLm(vLm9, cur, off, 9);
    setLm(vLm17, cur, off, 17);

    vPalmDir.subVectors(vLm9, vLm0);
    if (vPalmDir.lengthSq() < 1e-6) vPalmDir.set(0, 1, 0);
    vPalmDir.normalize();

    vPalmAcross.subVectors(vLm17, vLm5);
    if (vPalmAcross.lengthSq() < 1e-6) {
      vPalmAcross.set(wristEntry?.isLeft ? 1 : -1, 0, 0);
    }
    vPalmAcross.normalize();

    if (wristEntry?.isLeft) {
      vPalmNormal.crossVectors(vPalmAcross, vPalmDir);
    } else {
      vPalmNormal.crossVectors(vPalmDir, vPalmAcross);
    }
    if (vPalmNormal.lengthSq() < 1e-6) vPalmNormal.set(0, 0, 1);
    vPalmNormal.normalize();

    if (!liveOverride && aslPoseOverride && !wristEntry?.isLeft) {
      if (aslPoseOverride.palmDir) {
        vPalmDir
          .set(aslPoseOverride.palmDir[0], aslPoseOverride.palmDir[1], aslPoseOverride.palmDir[2])
          .normalize();
      } else {
        vPalmDir.set(0, 0.99, 0.1).normalize();
      }
      vPalmNormal
        .set(
          aslPoseOverride.palmNormal[0],
          aslPoseOverride.palmNormal[1],
          aslPoseOverride.palmNormal[2],
        )
        .normalize();
    } else if (!liveOverride) {
      if (palmNormalOverride && palmOverrideBlend > 0.01) {
        vPalmNormal.lerp(palmNormalOverride, Math.min(1, palmOverrideBlend)).normalize();
      } else {
        vViewerBias.set(wristEntry?.isLeft ? 0.16 : -0.16, 0.14, 0.97).normalize();
        const viewerDot = vPalmNormal.dot(vViewerBias);
        if (viewerDot < 0.35) {
          const blend = viewerDot < 0 ? 0.78 : 0.48;
          vPalmNormal.lerp(vViewerBias, blend).normalize();
        }
      }
    }

    vPalmX.crossVectors(vPalmDir, vPalmNormal);
    if (vPalmX.lengthSq() < 1e-6) {
      vPalmX.set(wristEntry?.isLeft ? 1 : -1, 0, 0);
    }
    vPalmX.normalize();
    vPalmNormal.crossVectors(vPalmX, vPalmDir).normalize();

    const useExactAsl = !liveOverride && Boolean(aslPoseOverride && !wristEntry?.isLeft);
    const rawWristYaw = liveOverride ? 0
      : useExactAsl ? aslPoseOverride!.wristRot.roll
        : Math.sin(animPhase + (wristEntry?.isLeft ? 0.6 : 0)) * (wristEntry?.isLeft ? 0.06 : 0.12);
    const rawWristPitch = liveOverride ? 0
      : useExactAsl ? aslPoseOverride!.wristRot.pitch
        : Math.sin(animPhase * 2 + (wristEntry?.isLeft ? 0.4 : 0)) * 0.055;
    const wristRoll = THREE.MathUtils.clamp(rawWristYaw, -WRIST_MAX_YAW_RAD, WRIST_MAX_YAW_RAD);
    const wristPitch = THREE.MathUtils.clamp(
      rawWristPitch,
      -WRIST_MAX_PITCH_RAD,
      WRIST_MAX_PITCH_RAD,
    );

    if (wristEntry && wristEntry.bone?.parent) {
      vWorldX.copy(vPalmX).applyQuaternion(qRootWorld);
      vWorldY.copy(vPalmDir).applyQuaternion(qRootWorld);
      vWorldZ.copy(vPalmNormal).applyQuaternion(qRootWorld);

      mBasis.makeBasis(vWorldX, vWorldY, vWorldZ);
      qWorldBasis.setFromRotationMatrix(mBasis);

      if (!liveOverride) {
        qSplay.setFromAxisAngle(vWorldZ, wristRoll);
        qFlex.setFromAxisAngle(vWorldX, wristPitch);
        qWorldBasis.premultiply(qSplay).premultiply(qFlex);
      }

      qWorldTarget
        .copy(qWorldBasis)
        .multiply(wristEntry.restWorldBasisInv)
        .multiply(wristEntry.restWorldQuat);

      wristEntry.bone.parent.updateWorldMatrix(true, false);
      wristEntry.bone.parent.getWorldQuaternion(qParentWorld);
      qParentInv.copy(qParentWorld).invert();
      if (!liveOverride && wristEntry.isLeft && !palmNormalOverride) {
        qSplay.setFromAxisAngle(AXIS_Z, -0.14);
        qFlex.setFromAxisAngle(AXIS_X, 0.16);
        qTarget.copy(wristEntry.restQuat).multiply(qSplay).multiply(qFlex);
      } else {
        qTarget.copy(qParentInv).multiply(qWorldTarget);
        const maxWristAngle = useExactAsl ? (52 * Math.PI) / 180 : (38 * Math.PI) / 180;
        const wristAngle = wristEntry.restQuat.angleTo(qTarget);
        if (wristAngle > maxWristAngle && wristAngle > 1e-5) {
          qTarget.slerp(wristEntry.restQuat, 1 - maxWristAngle / wristAngle);
        }
      }

      const wristAlpha = useExactAsl ? Math.min(0.62, Math.max(slerpAlpha, 0.22)) : slerpAlpha;
      slerpShortestArc(wristEntry.bone.quaternion, qTarget, wristAlpha);
    }

    const pinkySign = vPalmAcross.dot(vPalmX) >= 0 ? 1 : -1;
    const curlEnvelope = 0.5 - 0.5 * Math.cos(animPhase);
    const targetCurls = getTargetCurls();
    const isActiveSignHand = !wristEntry?.isLeft;
    const useFallbackCurlBlend = !liveOverride && !getHasMlPose() && !useExactAsl;

    const lmDirRef = vLm9.sub(vLm0);
    if (lmDirRef.lengthSq() < 1e-6) lmDirRef.set(0, 1, 0);
    lmDirRef.normalize();
    const lmNormalRef = vLm17.sub(vLm5);
    if (lmNormalRef.lengthSq() < 1e-6) lmNormalRef.set(-1, 0, 0);
    lmNormalRef.normalize();
    if (wristEntry?.isLeft) {
      vFrom.crossVectors(lmNormalRef, lmDirRef).normalize();
    } else {
      vFrom.crossVectors(lmDirRef, lmNormalRef).normalize();
    }
    vTo.crossVectors(lmDirRef, vFrom).normalize();
    mBasis.makeBasis(vTo, lmDirRef, vFrom);
    qParentInv.setFromRotationMatrix(mBasis).invert(); // inverse of canonical landmark palm frame

    vWorldX.copy(vPalmX);
    vWorldY.copy(vPalmDir);
    vWorldZ.copy(vPalmNormal);
    mBasis.makeBasis(vWorldX, vWorldY, vWorldZ);
    qWorldBasis.setFromRotationMatrix(mBasis); // target oriented palm frame in root-local space
    qDelta.copy(qWorldBasis).multiply(qParentInv); // rotates canonical landmark finger vectors into oriented wrist frame

    for (let c = 0; c < chains.length; c++) {
      const chain = chains[c];
      const fingerPhase = c * 0.38;

      const baseRestRad = (RELAXED_CURLS[c] * Math.PI) / 180;
      const targetSignRad = ((targetCurls[c] ?? RELAXED_CURLS[c]) * Math.PI) / 180;
      const activeCurlRad = isActiveSignHand ? baseRestRad + (targetSignRad - baseRestRad) * curlEnvelope
        : baseRestRad + Math.sin(animPhase - fingerPhase) * 0.08;

      if (chain.xrFk) {
        const { joints, flexAxis, splayAxis, oppAxis } = chain.xrFk;
        const fingerAlpha = useExactAsl ? Math.min(0.62, Math.max(slerpAlpha, 0.25)) : slerpAlpha;
        const sideSign = wristEntry?.isLeft ? -1 : 1;

        let j0Flex = 0;
        let j1Flex = 0;
        let j2Flex = 0;

        if (useExactAsl && aslPoseOverride) {
          const degs = aslPoseOverride.fingers[c]!;
          j0Flex = (degs[0] * Math.PI) / 180;
          j1Flex = (degs[1] * Math.PI) / 180;
          j2Flex = (degs[2] * Math.PI) / 180;
        } else if (liveOverride) {
          const [a0, b0] = chain.pairs[0];
          const [a1, b1] = chain.pairs[1];
          setLm(vFrom, cur, off, a0);
          setLm(vTo, cur, off, b0);
          vDir.subVectors(vTo, vFrom).normalize();
          j0Flex = THREE.MathUtils.clamp(
            Math.acos(THREE.MathUtils.clamp(vPalmDir.dot(vDir), -1, 1)),
            0,
            1.25,
          );
          vPrevPhalanx.copy(vDir);

          setLm(vFrom, cur, off, a1);
          setLm(vTo, cur, off, b1);
          vDir.subVectors(vTo, vFrom).normalize();
          j1Flex = THREE.MathUtils.clamp(
            Math.acos(THREE.MathUtils.clamp(vPrevPhalanx.dot(vDir), -1, 1)),
            0,
            1.45,
          );
          j2Flex = j1Flex * 0.68;
        } else {
          const breathWave = Math.sin(animPhase - fingerPhase) * 0.05;
          const relaxScale = 1 - Math.min(0.28, transitionRelaxAmount);
          const curlBase = activeCurlRad * relaxScale;
          if (c === 0) {
            j0Flex = THREE.MathUtils.clamp(curlBase * 0.42 + breathWave * 0.5, 0.08, 0.72);
            j1Flex = THREE.MathUtils.clamp(curlBase * 0.58 + breathWave * 0.7, 0.06, 0.85);
            j2Flex = THREE.MathUtils.clamp(j1Flex * 0.72, 0.04, 0.9);
          } else {
            j0Flex = THREE.MathUtils.clamp(curlBase * 0.58 + breathWave * 0.6, 0.04, 1.35);
            j1Flex = THREE.MathUtils.clamp(curlBase * 0.85 + breathWave * 0.85, 0.05, 1.5);
            j2Flex = THREE.MathUtils.clamp(j1Flex * 0.68, 0.04, 1.05);
          }
        }

        const flexAngles = [j0Flex, j1Flex, j2Flex];
        const splayAngle =
          useExactAsl && aslPoseOverride ? sideSign * (aslPoseOverride.spread[c] ?? 0)
            : sideSign * chain.splayRad * (liveOverride ? 0.55 : 0.85);
        qCumSpine.identity();
        if (c === 0) {
          const oppRad = sideSign * (useExactAsl ? 0.52 : 0.36);
          qSplay.setFromAxisAngle(oppAxis, oppRad);
          qCumSpine.premultiply(qSplay);
        }
        qSplay.setFromAxisAngle(splayAxis, splayAngle);
        qCumSpine.premultiply(qSplay);
        joints[0].bone.position.copy(joints[0].restPos);
        for (let j = 0; j < 3; j++) {
          qFlex.setFromAxisAngle(flexAxis, flexAngles[j]);
          qCumSpine.premultiply(qFlex);
          qTarget.copy(qCumSpine).multiply(joints[j].restQuat);
          slerpShortestArc(joints[j].bone.quaternion, qTarget, fingerAlpha);
          vDir.copy(joints[j + 1].restOffsetFromPrev).applyQuaternion(qCumSpine);
          vTo.copy(joints[j].bone.position).add(vDir);
          joints[j + 1].bone.position.lerp(vTo, fingerAlpha);
        }
        qTarget.copy(qCumSpine).multiply(joints[3].restQuat);
        slerpShortestArc(joints[3].bone.quaternion, qTarget, fingerAlpha);
      }
    }
  };
  const tick = (ts: number) => {
    if (!loopRunning || !activeBinding || isContextLost) {
      loopRunning = false;
      raf = 0;
      return;
    }

    const st = getTime();
    if (!st.last) st.last = ts;

    const dt = Math.min(0.05, (ts - st.last) / 1000);
    st.last = ts;

    const liveRaw = getLiveFrame();
    const isLive = Boolean(liveRaw && liveRaw.length >= 141);

    const frameCount = Math.max(1, st.frames.length);
    const total = 10 + frameCount;

    if (!isLive && !getPause()) {
      let peakSlow = 1.0;
      if (st.f >= 10) {
        const seg =
          st.segments.length > 0 && st.activeSegIdx >= 0 ? st.segments[st.activeSegIdx] : null;
        const segP = seg ? (st.f - 10 - seg.startFrame) / Math.max(1, seg.endFrame - seg.startFrame)
          : ((st.f - 10) % frameCount) / frameCount;
        const peakBell = Math.sin(Math.max(0, Math.min(1, segP)) * Math.PI);
        peakSlow = 1 - 0.24 * peakBell * peakBell;
      }
      st.f = (st.f + dt * BASE_SIGN_FPS * getSpeed() * peakSlow) % total;
      const bar = activeBinding.progressBarRef.current;
      if (bar) {
        bar.style.transform = `scaleX(${st.f / total})`;
      }
    }

    let activeSeg: SegmentMeta | null = null;
    if (!isLive && st.segments.length > 0) {
      const framePos = Math.max(0, st.f - 10);
      let idx = st.segments.findIndex(
        (seg) => framePos >= seg.startFrame && framePos < seg.endFrame,
      );
      if (idx === -1) {
        const upcomingIdx = st.segments.findIndex((seg) => framePos < seg.startFrame);
        idx = upcomingIdx >= 0 ? upcomingIdx : st.segments.length - 1;
      }
      activeSeg = st.segments[idx] ?? null;
      if (idx !== st.activeSegIdx && activeSeg) {
        st.activeSegIdx = idx;
        const titleEl = activeBinding.badgeTitleRef.current;
        if (titleEl) titleEl.textContent = activeBinding.locBadgeRef.current(activeSeg.label);
        const stepEl = activeBinding.badgeStepRef.current;
        if (stepEl) {
          stepEl.textContent = activeSeg.stepText;
        }
        activeBinding.onActiveWordChangeRef.current?.(activeSeg.sourceWord, activeSeg.queueIndex);
      }
    }

    const animPhase = (st.f / total) * Math.PI * 2;

    let cur: number[];
    let leftLivePresent = true;
    let rightLivePresent = true;

    if (isLive && liveRaw) {
      leftLivePresent = hasHandData(liveRaw, 0);
      rightLivePresent = hasHandData(liveRaw, 63);

      for (let k = 0; k < 141; k++) {
        liveBlendedFrame[k] = liveRaw[k] ?? REST[k];
      }
      if (!leftLivePresent) {
        for (let k = 0; k < 63; k++) liveBlendedFrame[k] = REST[k];
        liveBlendedFrame[135] = REST[135];
        liveBlendedFrame[136] = REST[136];
        liveBlendedFrame[137] = REST[137];
      }
      if (!rightLivePresent) {
        for (let k = 63; k < 126; k++) liveBlendedFrame[k] = REST[k];
        liveBlendedFrame[138] = REST[138];
        liveBlendedFrame[139] = REST[139];
        liveBlendedFrame[140] = REST[140];
      }
      cur = liveBlendedFrame;
    } else {
      cur =
        st.f < 10 ? lerp(REST, st.frames[0] ?? REST, easeInOutCubic(st.f / 10))
          : lerp(
              st.frames[Math.floor(st.f - 10) % frameCount] ?? REST,
              st.frames[(Math.floor(st.f - 10) + 1) % frameCount] ?? REST,
              easeInOutCubic((st.f - 10) % 1),
            );
    }

    const camDamp = 1 - Math.exp(-8 * dt);
    camera.position.z += (framing.bodyCamZ - camera.position.z) * camDamp;
    camera.position.y += (framing.bodyCamY - camera.position.y) * camDamp;
    currentTargetY += (framing.bodyTargetY - currentTargetY) * camDamp;
    camera.lookAt(0, currentTargetY, 0);

    if (Math.abs(targetLightMix - lightMix) > 0.001) {
      lightMix += (targetLightMix - lightMix) * (1 - Math.exp(-7 * dt));
      if (Math.abs(targetLightMix - lightMix) <= 0.002) lightMix = targetLightMix;
      const bg = scene.background as any;
      if (bg?.copy) {
        bg.copy(darkBgColor);
      }
      studioFog.color.copy(darkBgColor);
      studioFog.density = 0.35 + (0.3 - 0.35) * lightMix;
      hemiLight.color.copy(hemiDarkSky).lerp(hemiLightSky, lightMix);
      hemiLight.groundColor.copy(hemiDarkGround).lerp(hemiLightGround, lightMix);
      hemiLight.intensity = 0.95 + (1.25 - 0.95) * lightMix;
      key.intensity = 2.6 + (2.3 - 2.6) * lightMix;
      frontFill.intensity = 0.62 + (0.85 - 0.62) * lightMix;
      bokehLightMat.opacity = 0;

      clay.color.copy(clayDarkColor).lerp(clayLightColor, lightMix);
      clay.metalness = 0.55 + (0.25 - 0.55) * lightMix;
      clay.roughness = 0.44 + (0.45 - 0.44) * lightMix;
      joint.color.copy(jointDarkColor).lerp(jointLightColor, lightMix);
      gold.color.copy(goldDarkColor).lerp(goldLightColor, lightMix);
      gold.metalness = 0.78 + (0.72 - 0.78) * lightMix;
      gold.roughness = 0.26 + (0.28 - 0.26) * lightMix;
      gold.emissive.copy(goldDarkEmissive).lerp(goldLightEmissive, lightMix);
      gold.emissiveIntensity = 0.08 + (0.06 - 0.08) * lightMix;
      goldTrimMat.color.copy(trailDarkColor).lerp(goldLightColor, lightMix);
      goldTrimMat.emissive.copy(trailDarkColor).lerp(trailLightColor, lightMix);
      magneticCuffGoldMat.emissive.copy(trailDarkColor).lerp(trailLightColor, lightMix);
      magneticCuffGoldMat.emissiveIntensity = 1.4 + (0.95 - 1.4) * lightMix;
      handJointMat.color.copy(knuckleDarkColor).lerp(knuckleLightColor, lightMix);
      pin.color.copy(knuckleDarkColor).lerp(knuckleLightColor, lightMix);
      trailCoreMat.uniforms.uColor.value.copy(trailDarkColor).lerp(trailLightColor, lightMix);
      trailGlowMat.uniforms.uColor.value.copy(trailDarkColor).lerp(trailLightColor, lightMix);
      trailGlowMat.uniforms.uOpacity.value = 0.34 + (0.26 - 0.34) * lightMix;
      const nextTrailBlend = lightMix >= 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      if (trailCoreMat.blending !== nextTrailBlend) {
        trailCoreMat.blending = nextTrailBlend;
        trailGlowMat.blending = nextTrailBlend;
        trailCoreMat.needsUpdate = true;
        trailGlowMat.needsUpdate = true;
      }
    }

    const currentYaw = getYaw();
    root.rotation.y = currentYaw;
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(qRootWorld);

    bokehGroup.position.x = -currentYaw * 0.15;

    vN.set(cur[126], -cur[127], -cur[128]);
    vLS.set(cur[129], -cur[130], -cur[131]);
    vRS.set(cur[132], -cur[133], -cur[134]);
    vLE.set(cur[135], -cur[136], -cur[137]);
    vRE.set(cur[138], -cur[139], -cur[140]);
    vLW.set(cur[0], -cur[1], -cur[2]);
    vRW.set(cur[63], -cur[64], -cur[65]);

    const strokeP =
      !isLive && st.f >= 10 ? activeSeg ? Math.max(
              0,
              Math.min(
                1,
                (st.f - 10 - activeSeg.startFrame) /
                  Math.max(1, activeSeg.endFrame - activeSeg.startFrame),
              ),
            )
          : Math.max(0, Math.min(1, (st.f - 10) / frameCount))
        : 0;
    const strokeBell =
      !isLive && st.f >= 10 ? 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2)
        : !isLive ? ease(Math.max(0, st.f) / 10) * 0.12
          : 0;
    const tapWave = Math.sin(strokeP * Math.PI * 4);
    const anchor = getActiveAnchor();
    const useProceduralAnchor = !isLive && !getHasMlPose();

    vShoulderMid.addVectors(vLS, vRS).multiplyScalar(0.5);
    const shoulderSpan = Math.max(0.25, vLS.distanceTo(vRS));
    vNoseRel.subVectors(vN, vShoulderMid).divideScalar(shoulderSpan);

    const poseValid = vN.lengthSq() > 1e-4 && vLS.distanceToSquared(vRS) > 1e-4;

    let targetHeadPitch = 0;
    let targetHeadYaw = 0;
    let targetHeadRoll = 0;
    let targetSpinePitch = 0;
    let targetSpineYaw = 0;
    let targetSpineRoll = 0;

    const breath = Math.sin(ts * 0.001 * Math.PI * 2 * 0.25);

    if (isLive !== wasLiveMode) {
      headBaseline.initialized = false;
    }

    if (poseValid && (isLive || getHasMlPose())) {
      if (!headBaseline.initialized) {
        headBaseline.ny = vNoseRel.y;
        headBaseline.nz = vNoseRel.z;
        headBaseline.initialized = true;
      } else if (isLive) {
        headBaseline.ny += (vNoseRel.y - headBaseline.ny) * Math.min(0.02, dt * 0.15);
        headBaseline.nz += (vNoseRel.z - headBaseline.nz) * Math.min(0.02, dt * 0.15);
      }

      const shRoll = Math.atan2(vLS.y - vRS.y, Math.max(0.18, Math.abs(vLS.x - vRS.x)));
      const shYaw = Math.atan2(vLS.z - vRS.z, Math.max(0.18, Math.abs(vLS.x - vRS.x)));

      const noseDx = vNoseRel.x;
      const noseDy = headBaseline.ny - vNoseRel.y;
      const noseDz = vNoseRel.z - headBaseline.nz;

      targetHeadYaw = THREE.MathUtils.clamp(noseDx * 1.45, -0.38, 0.38);
      targetHeadPitch = THREE.MathUtils.clamp(noseDy * 0.65 + noseDz * 0.55, -0.28, 0.32);
      targetHeadRoll = THREE.MathUtils.clamp(-noseDx * 0.45 + shRoll * 0.55, -0.24, 0.24);
      targetSpineYaw = THREE.MathUtils.clamp(shYaw * 0.55 + noseDx * 0.28, -0.2, 0.2);
      targetSpineRoll = THREE.MathUtils.clamp(shRoll * 0.55, -0.14, 0.14);
      targetSpinePitch = THREE.MathUtils.clamp(noseDz * 0.3, -0.12, 0.14);
    } else if (!isLive) {
      const shakeWave =
        anchor.kind === "head_shake" ? Math.sin(strokeP * Math.PI * 4) * strokeBell : 1;
      const tapNod =
        anchor.kind === "chin_tap" || anchor.kind === "lips_tap" || anchor.kind === "forehead_tap" ? Math.max(0, tapWave) * 0.025
          : 0;

      vGazeDir.set(
        vLastActiveHandPos.x,
        vLastActiveHandPos.y - 0.5,
        Math.max(0.18, vLastActiveHandPos.z),
      );
      const gazeYaw = THREE.MathUtils.clamp(Math.atan2(vGazeDir.x, vGazeDir.z), -0.42, 0.42);
      const gazePitch = THREE.MathUtils.clamp(
        -Math.atan2(vGazeDir.y, Math.hypot(vGazeDir.x, vGazeDir.z)),
        -0.25,
        0.3,
      );

      targetHeadPitch = anchor.headPitch * strokeBell + tapNod + breath * 0.014 + gazePitch * 0.15;
      targetHeadYaw =
        anchor.kind === "head_shake" ? anchor.headYaw * shakeWave
          : anchor.headYaw * strokeBell + Math.sin(animPhase) * 0.012 + gazeYaw * 0.15;
      targetHeadRoll = anchor.headRoll * strokeBell + breath * 0.008;
      targetSpinePitch = anchor.spinePitch * strokeBell + breath * 0.018;
      targetSpineYaw = anchor.spineYaw * strokeBell + gazeYaw * 0.04;
      targetSpineRoll = anchor.spineRoll * strokeBell;
    }

    const poseSlerp = 1 - Math.exp(-(isLive ? 10 : 7.5) * dt);
    poseState.spinePitch += (targetSpinePitch - poseState.spinePitch) * poseSlerp;
    poseState.spineYaw += (targetSpineYaw - poseState.spineYaw) * poseSlerp;
    poseState.spineRoll += (targetSpineRoll - poseState.spineRoll) * poseSlerp;
    poseState.headPitch += (targetHeadPitch - poseState.headPitch) * poseSlerp;
    poseState.headYaw += (targetHeadYaw - poseState.headYaw) * poseSlerp;
    poseState.headRoll += (targetHeadRoll - poseState.headRoll) * poseSlerp;

    if (glbRig) {
      composeAxisAngleQuat(
        qSpine1Offset,
        poseState.spinePitch * 0.55,
        poseState.spineYaw * 0.55,
        poseState.spineRoll * 0.55,
      );
      composeAxisAngleQuat(
        qSpine2Offset,
        poseState.spinePitch * 0.45,
        poseState.spineYaw * 0.45,
        poseState.spineRoll * 0.45,
      );
      composeAxisAngleQuat(
        qNeckOffset,
        poseState.headPitch * 0.4,
        poseState.headYaw * 0.38,
        poseState.headRoll * 0.4,
      );
      composeAxisAngleQuat(
        qHeadOffset,
        poseState.headPitch * 0.6,
        poseState.headYaw * 0.62,
        poseState.headRoll * 0.6,
      );

      qCumSpine.copy(qSpine1Offset);
      applyPoseBoneOffset(glbRig.spine1, qCumSpine, poseSlerp);

      qCumSpine.multiply(qSpine2Offset);
      applyPoseBoneOffset(glbRig.spine2, qCumSpine, poseSlerp);

      qCumNeck.copy(qCumSpine).multiply(qNeckOffset);
      applyPoseBoneOffset(glbRig.neck, qCumNeck, poseSlerp);

      qCumHead.copy(qCumNeck).multiply(qHeadOffset);
      applyPoseBoneOffset(glbRig.head, qCumHead, poseSlerp);

      let isFaceAnchored = false;
      let palmOverrideVec: any = null;
      let palmOverrideBlend = 0;

      if (useProceduralAnchor && anchor.kind !== "neutral" && anchor.kind !== "head_shake") {
        if (glbRig.head?.bone) {
          glbRig.head.bone.updateWorldMatrix(true, false);
          glbRig.head.bone.getWorldPosition(vHeadLocal);
          root.worldToLocal(vHeadLocal);
        } else {
          vHeadLocal.set(0, 0.5, 0.02);
        }

        if (glbRig.spine2?.bone) {
          glbRig.spine2.bone.updateWorldMatrix(true, false);
          glbRig.spine2.bone.getWorldPosition(vSpine2Local);
          root.worldToLocal(vSpine2Local);
        } else {
          vSpine2Local.set(0, 0.16, 0.02);
        }

        if (glbRig.rArm?.bone) {
          glbRig.rArm.bone.updateWorldMatrix(true, false);
          glbRig.rArm.bone.getWorldPosition(vArmRoot);
          root.worldToLocal(vArmRoot);
        } else {
          vArmRoot.set(-0.24, 0.28, 0.02);
        }

        const doubleTap = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 4);
        let hasTarget = false;
        vIkPoleHint.set(-0.82, -0.58, -0.24);

        if (anchor.kind === "chin_tap") {
          vAnchorOffset.set(0, -0.09, 0.11).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset
            .set(-0.045, -0.155, 0.095 + 0.055 * (1 - doubleTap))
            .applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmOverride.set(0.62, 0.04, 0.78).normalize();
          hasTarget = true;
        } else if (anchor.kind === "thank_you") {
          const sweep = Math.sin(Math.max(0, Math.min(1, (strokeP - 0.22) / 0.56)) * Math.PI * 0.5);
          vAnchorOffset.set(0, -0.09, 0.11).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset
            .set(-0.025, -0.13 - sweep * 0.15, 0.12 + sweep * 0.24)
            .applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmTargetA.set(0.18, 0.38, -0.9).normalize();
          vPalmTargetB.set(0.05, 0.86, 0.5).normalize();
          vPalmOverride.copy(vPalmTargetA).lerp(vPalmTargetB, sweep).normalize();
          hasTarget = true;
        } else if (anchor.kind === "lips_tap") {
          vAnchorOffset.set(0, -0.045, 0.12).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset
            .set(-0.035, -0.13, 0.115 + 0.055 * (1 - doubleTap))
            .applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmOverride.set(0.28, 0.36, -0.89).normalize();
          hasTarget = true;
        } else if (anchor.kind === "drink") {
          const tilt = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
          vAnchorOffset.set(0, -0.045, 0.125).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset
            .set(-0.055, -0.14 + tilt * 0.04, 0.165 - tilt * 0.045)
            .applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmOverride.set(0.86, 0.14, 0.48).normalize();
          hasTarget = true;
        } else if (anchor.kind === "hot_mouth") {
          const flick = Math.pow(Math.max(0, Math.min(1, (strokeP - 0.25) / 0.42)), 0.85);
          vAnchorOffset.set(0, -0.045, 0.12).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset
            .set(-0.02 - flick * 0.15, -0.12 - flick * 0.12, 0.115 + flick * 0.24)
            .applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmTargetA.set(0.15, 0.22, -0.96).normalize();
          vPalmTargetB.set(-0.18, 0.24, 0.95).normalize();
          vPalmOverride.copy(vPalmTargetA).lerp(vPalmTargetB, flick).normalize();
          hasTarget = true;
        } else if (anchor.kind === "forehead_tap") {
          vAnchorOffset.set(-0.1, 0.09, 0.1).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset
            .set(-0.055, -0.125, 0.095 + 0.05 * (1 - doubleTap))
            .applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmOverride.set(0.66, 0.08, -0.74).normalize();
          vIkPoleHint.set(-0.84, -0.46, -0.28);
          hasTarget = true;
        } else if (anchor.kind === "cheek_tap") {
          vAnchorOffset.set(-0.11, -0.02, 0.09).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset.set(-0.05, -0.12, 0.085 + 0.045 * (1 - doubleTap)).applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmOverride.set(0.76, 0.08, -0.64).normalize();
          hasTarget = true;
        } else if (anchor.kind === "hello_wave") {
          const waveX = Math.sin(strokeP * Math.PI * 4) * 0.09;
          vAnchorOffset.set(-0.17, 0.11, 0.09).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset.set(-0.05 + waveX, -0.14, 0.12).applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmOverride.set(-0.12, 0.1, 0.99).normalize();
          vIkPoleHint.set(-0.88, -0.42, -0.22);
          hasTarget = true;
        } else if (anchor.kind === "chest_circle") {
          const angle = strokeP * Math.PI * 2;
          vIkTarget.set(
            vSpine2Local.x + Math.cos(angle) * 0.075,
            vSpine2Local.y + 0.02 + Math.sin(angle) * 0.065,
            vSpine2Local.z + 0.23,
          );
          vPalmOverride.set(0.1, 0.05, -0.99).normalize();
          hasTarget = true;
        } else if (anchor.kind === "shoulder_drop") {
          const drop = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
          vIkTarget.set(
            vArmRoot.x - 0.02,
            vArmRoot.y + 0.02 - drop * 0.28,
            vArmRoot.z + 0.22 + drop * 0.08,
          );
          vPalmOverride.set(0.35, -0.1, 0.93).normalize();
          hasTarget = true;
        } else if (anchor.kind === "fingerspell_hold") {
          const activePose = getActiveAslPose();
          const baseX = vSpine2Local.x - 0.24;
          const baseY = vSpine2Local.y + 0.14;
          const baseZ = vSpine2Local.z + 0.36;

          if (activePose?.motionPath === "j_arc") {
            const t = Math.max(0, Math.min(1, (strokeP - 0.12) / 0.76));
            const arcX = t < 0.45 ? 0 : Math.sin(((t - 0.45) / 0.55) * Math.PI * 0.5) * 0.11;
            const arcY = t < 0.5 ? -(t / 0.5) * 0.13 : -0.13 + ((t - 0.5) / 0.5) * 0.085;
            const arcZ = Math.sin(t * Math.PI) * 0.07;
            vIkTarget.set(baseX + arcX, baseY + arcY, baseZ + arcZ);
          } else if (activePose?.motionPath === "z_zigzag") {
            const t = Math.max(0, Math.min(1, (strokeP - 0.1) / 0.8));
            let zx = 0;
            let zy = 0.08;
            if (t < 0.32) {
              const u = t / 0.32;
              zx = 0.08 - u * 0.16;
              zy = 0.08;
            } else if (t < 0.68) {
              const u = (t - 0.32) / 0.36;
              zx = -0.08 + u * 0.16;
              zy = 0.08 - u * 0.16;
            } else {
              const u = (t - 0.68) / 0.32;
              zx = 0.08 - u * 0.16;
              zy = -0.08;
            }
            vIkTarget.set(baseX + zx, baseY + zy, baseZ + 0.04);
          } else {
            const gentleHover = Math.sin(strokeP * Math.PI * 2) * 0.008;
            vIkTarget.set(baseX, baseY + gentleHover, baseZ);
          }
          vIkPoleHint.set(-0.78, -0.58, -0.2);
          vPalmOverride
            .set(
              activePose?.palmNormal[0] ?? -0.08,
              activePose?.palmNormal[1] ?? 0.04,
              activePose?.palmNormal[2] ?? 0.99,
            )
            .normalize();
          hasTarget = true;
        } else if (anchor.kind === "eat_pizza") {
          const tug = Math.sin(strokeP * Math.PI * 4) * 0.032;
          vAnchorOffset.set(-0.02, -0.04, 0.12).applyQuaternion(qCumHead);
          vAnchorTarget.copy(vHeadLocal).add(vAnchorOffset);
          vWristOffset.set(-0.05, -0.12, 0.14 + Math.max(0, tug)).applyQuaternion(qCumHead);
          vIkTarget.copy(vAnchorTarget).add(vWristOffset);
          vPalmOverride.set(0.32, 0.25, -0.91).normalize();
          hasTarget = true;
        } else if (anchor.kind === "heart_hold") {
          const beat = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 4);
          vIkTarget.set(
            vSpine2Local.x + 0.02,
            vSpine2Local.y + 0.05,
            vSpine2Local.z + 0.21 + beat * 0.02,
          );
          vPalmOverride.set(0.08, 0.14, -0.99).normalize();
          hasTarget = true;
        } else if (anchor.kind === "chest_tap") {
          vIkTarget.set(
            vSpine2Local.x - 0.02,
            vSpine2Local.y + 0.03,
            vSpine2Local.z + 0.2 + 0.055 * (1 - doubleTap),
          );
          vPalmOverride.set(0.18, 0.1, -0.98).normalize();
          hasTarget = true;
        } else if (anchor.kind === "point_up") {
          const lift = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
          vIkTarget.set(
            vSpine2Local.x - 0.24,
            vSpine2Local.y + 0.04 + lift * 0.26,
            vSpine2Local.z + 0.34,
          );
          vPalmOverride.set(-0.18, 0.22, 0.96).normalize();
          hasTarget = true;
        } else if (anchor.kind === "point_down") {
          const dip = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
          vIkTarget.set(
            vSpine2Local.x - 0.22,
            vSpine2Local.y + 0.08 - dip * 0.22,
            vSpine2Local.z + 0.36,
          );
          vPalmOverride.set(0.08, -0.78, 0.62).normalize();
          hasTarget = true;
        } else if (anchor.kind === "move_left") {
          const sw = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
          vIkTarget.set(
            vSpine2Local.x - 0.12 + sw * 0.24,
            vSpine2Local.y + 0.08,
            vSpine2Local.z + 0.36,
          );
          vPalmOverride.set(-0.35, 0.1, 0.93).normalize();
          hasTarget = true;
        } else if (anchor.kind === "move_right") {
          const sw = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
          vIkTarget.set(
            vSpine2Local.x - 0.16 - sw * 0.22,
            vSpine2Local.y + 0.08,
            vSpine2Local.z + 0.36,
          );
          vPalmOverride.set(0.35, 0.1, 0.93).normalize();
          hasTarget = true;
        } else if (anchor.kind === "come_in") {
          const beckon = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 4);
          vIkTarget.set(
            vSpine2Local.x - 0.16,
            vSpine2Local.y + 0.08,
            vSpine2Local.z + 0.42 - beckon * 0.14,
          );
          vPalmOverride.set(0.08, 0.32, -0.94).normalize();
          hasTarget = true;
        } else if (anchor.kind === "stop_chop") {
          const chop = Math.pow(Math.sin(strokeP * Math.PI), 0.7);
          vIkTarget.set(
            vSpine2Local.x - 0.1,
            vSpine2Local.y + 0.18 - chop * 0.2,
            vSpine2Local.z + 0.34,
          );
          vPalmOverride.set(0.86, 0.08, 0.5).normalize();
          hasTarget = true;
        } else if (anchor.kind === "push_forward") {
          const press = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
          vIkTarget.set(
            vSpine2Local.x - 0.16,
            vSpine2Local.y + 0.04,
            vSpine2Local.z + 0.24 + press * 0.2,
          );
          vPalmOverride.set(-0.08, 0.12, 0.99).normalize();
          hasTarget = true;
        } else if (anchor.kind === "point_out") {
          vIkTarget.set(
            vSpine2Local.x - 0.14 + Math.sin(strokeP * Math.PI * 2) * 0.05,
            vSpine2Local.y + 0.08,
            vSpine2Local.z + 0.38 + strokeBell * 0.08,
          );
          vPalmOverride.set(-0.12, 0.08, 0.99).normalize();
          hasTarget = true;
        } else if (anchor.kind === "wrist_tap") {
          vIkTarget.set(
            vSpine2Local.x - 0.06,
            vSpine2Local.y - 0.02 + 0.055 * (1 - doubleTap),
            vSpine2Local.z + 0.3,
          );
          vPalmOverride.set(0.18, -0.45, 0.87).normalize();
          hasTarget = true;
        } else if (anchor.kind === "sign_circle") {
          const ang = strokeP * Math.PI * 2;
          vIkTarget.set(
            vSpine2Local.x - 0.16 + Math.cos(ang) * 0.09,
            vSpine2Local.y + 0.06 + Math.sin(ang) * 0.075,
            vSpine2Local.z + 0.34,
          );
          vPalmOverride.set(0.12, 0.22, 0.97).normalize();
          hasTarget = true;
        } else if (anchor.kind === "side_sweep") {
          const sw = Math.sin(strokeP * Math.PI * 2) * 0.13;
          vIkTarget.set(vSpine2Local.x - 0.18 + sw, vSpine2Local.y + 0.05, vSpine2Local.z + 0.34);
          vPalmOverride.set(-0.14, 0.14, 0.98).normalize();
          hasTarget = true;
        } else if (anchor.kind === "head_nod") {
          const bob = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 4);
          vIkTarget.set(
            vSpine2Local.x - 0.22,
            vSpine2Local.y + 0.12 - bob * 0.06,
            vSpine2Local.z + 0.32,
          );
          vPalmOverride.set(-0.08, 0.08, 0.99).normalize();
          hasTarget = true;
        } else if (anchor.kind === "chest_pull") {
          vIkTarget.set(
            vSpine2Local.x - 0.06,
            vSpine2Local.y - 0.04,
            vSpine2Local.z + 0.42 - strokeBell * 0.17,
          );
          vPalmOverride.set(0, 0.92, 0.39).normalize();
          hasTarget = true;
        }

        if (hasTarget) {
          isFaceAnchored = true;
          solveTwoBoneIK(
            vArmRoot,
            vIkTarget,
            vIkPoleHint,
            glbRig.rArmUpperLen,
            glbRig.rArmForeLen,
            vIkElbow,
            vIkWrist,
          );

          const ikWeight = anchor.kind === "fingerspell_hold" ? 1 : Math.min(1, strokeBell * 1.15);
          vRS.lerp(vArmRoot, ikWeight);
          vRE.lerp(vIkElbow, ikWeight);
          vRW.lerp(vIkWrist, ikWeight);
          palmOverrideVec = vPalmOverride;
          palmOverrideBlend = ikWeight * 0.92;
        }
      }

      ensureArmClearance(vLS, vLE, vLW, 1, false);
      ensureArmClearance(vRS, vRE, vRW, -1, isFaceAnchored);

      let leftPalmVec: any = null;
      let leftPalmBlend = 0;
      const activeToken = getActiveToken();
      const activeAslPose = !isLive && !getHasMlPose() ? getActiveAslPose() : null;
      const activeTwoHanded =
        !isLive && !getHasMlPose() && !activeAslPose && isTwoHandedToken(activeToken);

      if (!isLive && !getHasMlPose()) {
        if (glbRig.spine2?.bone) {
          glbRig.spine2.bone.updateWorldMatrix(true, false);
          glbRig.spine2.bone.getWorldPosition(vSpine2Local);
          root.worldToLocal(vSpine2Local);
        } else {
          vSpine2Local.set(0, 0.16, 0.02);
        }
        if (glbRig.lArm?.bone) {
          glbRig.lArm.bone.updateWorldMatrix(true, false);
          glbRig.lArm.bone.getWorldPosition(vLeftArmRoot);
          root.worldToLocal(vLeftArmRoot);
        } else {
          vLeftArmRoot.set(0.24, 0.28, 0.02);
        }

        if (activeTwoHanded) {
          const upperTok = activeToken.toUpperCase();
          vLeftIkPole.set(0.82, -0.58, -0.24);
          const symLift = Math.sin(strokeP * Math.PI * 2) * 0.03;

          if (upperTok === "HELP" || upperTok === "ASSISTANCE" || upperTok === "TOLONG") {
            vLeftIkTarget.set(
              vSpine2Local.x + 0.12,
              vSpine2Local.y - 0.02 + strokeBell * 0.11,
              vSpine2Local.z + 0.32,
            );
            vLeftPalmOverride.set(0.12, 0.94, 0.32).normalize();
          } else if (upperTok === "MORE") {
            const tap = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 4);
            vLeftIkTarget.set(
              vSpine2Local.x + 0.16 - tap * 0.06,
              vSpine2Local.y + 0.06,
              vSpine2Local.z + 0.32,
            );
            vLeftPalmOverride.set(-0.92, 0.18, 0.34).normalize();
          } else if (upperTok === "BOOK" || upperTok === "READ" || upperTok === "OPEN") {
            const openArc = 0.5 - 0.5 * Math.cos(strokeP * Math.PI * 2);
            vLeftIkTarget.set(
              vSpine2Local.x + 0.1 + openArc * 0.06,
              vSpine2Local.y + 0.02,
              vSpine2Local.z + 0.32,
            );
            vLeftPalmOverride.set(-0.36, 0.85, 0.38).normalize();
          } else if (
            upperTok === "SIGN" ||
            upperTok === "LANGUAGE" ||
            upperTok === "COMMUNICATE" ||
            upperTok === "REPEAT"
          ) {
            const ang = strokeP * Math.PI * 2 + Math.PI;
            vLeftIkTarget.set(
              vSpine2Local.x + 0.14 + Math.cos(ang) * 0.045,
              vSpine2Local.y + 0.05 + Math.sin(ang) * 0.05,
              vSpine2Local.z + 0.28,
            );
            vLeftPalmOverride.set(-0.18, 0.18, 0.96).normalize();
          } else if (
            upperTok === "WORK" ||
            upperTok === "SCHOOL" ||
            upperTok === "TIME" ||
            upperTok === "WAIT" ||
            upperTok === "TUNGGU"
          ) {
            vLeftIkTarget.set(vSpine2Local.x + 0.11, vSpine2Local.y - 0.03, vSpine2Local.z + 0.29);
            vLeftPalmOverride.set(0.08, -0.45, 0.89).normalize();
          } else if (upperTok === "STOP" || upperTok === "FINISH" || upperTok === "CLOSE") {
            vLeftIkTarget.set(vSpine2Local.x + 0.11, vSpine2Local.y - 0.02, vSpine2Local.z + 0.3);
            vLeftPalmOverride.set(0.12, 0.92, 0.36).normalize();
          } else {
            vLeftIkTarget.set(
              vSpine2Local.x + 0.14,
              vSpine2Local.y + 0.04 + symLift,
              vSpine2Local.z + 0.3,
            );
            vLeftPalmOverride.set(-0.22, 0.16, 0.96).normalize();
          }

          solveTwoBoneIK(
            vLeftArmRoot,
            vLeftIkTarget,
            vLeftIkPole,
            glbRig.rArmUpperLen,
            glbRig.rArmForeLen,
            vLeftIkElbow,
            vLeftIkWrist,
          );
          const lWeight = Math.min(1, strokeBell * 1.15);
          vLS.lerp(vLeftArmRoot, lWeight);
          vLE.lerp(vLeftIkElbow, lWeight);
          vLW.lerp(vLeftIkWrist, lWeight);
          leftPalmVec = vLeftPalmOverride;
          leftPalmBlend = lWeight * 0.9;
        } else {
          const idleSway = Math.sin(ts * 0.0016) * 0.008;
          const restDrop = (glbRig.rArmUpperLen + glbRig.rArmForeLen) * 0.95;
          vLeftIkPole.set(0.26, -0.18, -0.94);
          vLeftIkTarget.set(
            vLeftArmRoot.x + 0.13 + idleSway,
            vLeftArmRoot.y - restDrop,
            vLeftArmRoot.z + 0.07,
          );
          solveTwoBoneIK(
            vLeftArmRoot,
            vLeftIkTarget,
            vLeftIkPole,
            glbRig.rArmUpperLen,
            glbRig.rArmForeLen,
            vLeftIkElbow,
            vLeftIkWrist,
          );
          vLS.copy(vLeftArmRoot);
          vLE.copy(vLeftIkElbow);
          vLW.copy(vLeftIkWrist);
          leftPalmVec = null;
          leftPalmBlend = 0;
        }
      }

      const curSegIdx = getTime().activeSegIdx;
      if (!isLive && (activeToken !== lastTransToken || curSegIdx !== lastTransSegIdx)) {
        lastTransToken = activeToken;
        lastTransSegIdx = curSegIdx;
        transitionElapsed = 0;
      } else if (!isLive && !getPause()) {
        transitionElapsed = Math.min(TRANSITION_DURATION_SEC, transitionElapsed + dt);
      }

      const transP = Math.min(1, transitionElapsed / TRANSITION_DURATION_SEC);
      const transBell = !isLive ? Math.sin(easeInOutCubic(transP) * Math.PI) : 0;
      const fingerRelax = !isLive ? 0.2 * transBell : 0;

      if (!isLive) {
        const shoulderBreathY = breath * 0.007;
        vLS.y += shoulderBreathY;
        vRS.y += shoulderBreathY;

        vRW.y += 0.018 * transBell;
        vRW.x -= 0.009 * transBell;
        vRW.z += 0.006 * transBell;

        if (activeTwoHanded) {
          vLW.y += 0.014 * transBell;
          vLW.x += 0.007 * transBell;
        }
      }

      vLastActiveHandPos.copy(vRW);

      const rawTwistR = isLive ? 0
        : THREE.MathUtils.clamp(
            Math.sin(animPhase) * MAX_FOREARM_TWIST_RAD * 0.65 +
              (activeAslPose ? activeAslPose.wristRot.roll * 0.35 : 0),
            -MAX_FOREARM_TWIST_RAD,
            MAX_FOREARM_TWIST_RAD,
          );
      const rawTwistL =
        isLive || !activeTwoHanded ? 0
          : THREE.MathUtils.clamp(
              -Math.sin(animPhase) * MAX_FOREARM_TWIST_RAD * 0.55,
              -MAX_FOREARM_TWIST_RAD,
              MAX_FOREARM_TWIST_RAD,
            );
      const twistSmooth = 1 - Math.exp(-8.5 * dt);
      smoothForearmTwistR += (rawTwistR - smoothForearmTwistR) * twistSmooth;
      smoothForearmTwistL += (rawTwistL - smoothForearmTwistL) * twistSmooth;

      if (!isLive) {
        vRE.y += 0.007 * transBell + breath * 0.004;
        vRE.x -= Math.sin(smoothForearmTwistR) * 0.014;
        if (activeTwoHanded) {
          vLE.y += 0.006 * transBell + breath * 0.004;
          vLE.x += Math.sin(smoothForearmTwistL) * 0.012;
        }
      }

      if (!isLive) {
        enforceTwoHandSeparation(vLW, vRW, vLE, vRE, activeTwoHanded);
        ensureArmClearance(vLS, vLE, vLW, 1, false);
        ensureArmClearance(vRS, vRE, vRW, -1, isFaceAnchored);
      }

      const peakEase = Math.sin(Math.max(0, Math.min(1, strokeP)) * Math.PI);
      const armAlpha = isLive ? 0.35 : 1 - Math.exp(-(11.5 - 3.5 * peakEase) * dt);
      const handAlpha = isLive ? 0.35 : 1 - Math.exp(-(10.5 - 3.8 * peakEase) * dt);

      const aimForearmWithTwist = (
        entry: RetargetBone | null,
        from: any,
        to: any,
        twistRad: number,
        alpha: number,
      ) => {
        if (!entry?.bone || !entry.bone.parent) return;

        vDir.subVectors(to, from);
        if (vDir.lengthSq() < 1e-6) return;

        vDir.normalize().applyQuaternion(qRootWorld);
        entry.bone.parent.updateWorldMatrix(true, false);
        entry.bone.parent.getWorldQuaternion(qParentWorld);
        qParentInv.copy(qParentWorld).invert();
        vDir.applyQuaternion(qParentInv).normalize();

        qDelta.setFromUnitVectors(entry.restDirInParent, vDir);
        const FOREARM_TWIST_LIMIT_RAD = (45 * Math.PI) / 180;
        const clampedTwist = THREE.MathUtils.clamp(
          twistRad,
          -FOREARM_TWIST_LIMIT_RAD,
          FOREARM_TWIST_LIMIT_RAD,
        );
        vForeAxisTmp.copy(entry.restDirInParent).normalize();
        qForeTwist.setFromAxisAngle(vForeAxisTmp, clampedTwist);
        qTarget.copy(qDelta).multiply(qForeTwist).multiply(entry.restQuat);
        slerpShortestArc(entry.bone.quaternion, qTarget, alpha);
      };

      aimRetargetBone(glbRig.lArm, vLS, vLE, armAlpha);
      aimForearmWithTwist(glbRig.lForeArm, vLE, vLW, smoothForearmTwistL, armAlpha);
      syncGlbHandFingersLive(
        cur,
        0,
        glbRig.lHand,
        glbRig.lFingers,
        animPhase,
        handAlpha,
        isLive && leftLivePresent,
        leftPalmVec,
        leftPalmBlend,
        null,
        activeTwoHanded ? fingerRelax * 0.6 : 0,
      );

      aimRetargetBone(glbRig.rArm, vRS, vRE, armAlpha);
      aimForearmWithTwist(glbRig.rForeArm, vRE, vRW, smoothForearmTwistR, armAlpha);
      syncGlbHandFingersLive(
        cur,
        63,
        glbRig.rHand,
        glbRig.rFingers,
        animPhase,
        handAlpha,
        isLive && rightLivePresent,
        palmOverrideVec,
        palmOverrideBlend,
        activeAslPose,
        fingerRelax,
      );

      const tSec = ts * 0.001;
      for (let i = 0; i < glbRig.tethers.length; i++) {
        const tether = glbRig.tethers[i];
        tether.foreAnchor.updateWorldMatrix(true, false);
        tether.handAnchor.updateWorldMatrix(true, false);
        tether.foreAnchor.getWorldPosition(vTetherA);
        tether.handAnchor.getWorldPosition(vTetherB);
        root.worldToLocal(vTetherA);
        root.worldToLocal(vTetherB);

        vTetherDir.subVectors(vTetherB, vTetherA);
        const gapLen = vTetherDir.length();
        if (gapLen > 0.008) {
          vTetherMid.addVectors(vTetherA, vTetherB).multiplyScalar(0.5);
          vTetherDir.divideScalar(gapLen);
          qTether.setFromUnitVectors(vTetherUp, vTetherDir);

          tether.beamCore.visible = true;
          tether.beamAura.visible = true;
          tether.particles.visible = true;

          tether.beamCore.position.copy(vTetherMid);
          tether.beamCore.quaternion.copy(qTether);
          tether.beamCore.scale.set(1, gapLen, 1);

          tether.beamAura.position.copy(vTetherMid);
          tether.beamAura.quaternion.copy(qTether);
          tether.beamAura.scale.set(1, gapLen, 1);

          tether.shaderUniforms.uTime.value = tSec;

          vTetherRef.set(
            Math.abs(vTetherDir.x) < 0.8 ? 1 : 0,
            Math.abs(vTetherDir.x) < 0.8 ? 0 : 1,
            0,
          );
          vTetherOrtho1.crossVectors(vTetherDir, vTetherRef).normalize();
          vTetherOrtho2.crossVectors(vTetherDir, vTetherOrtho1).normalize();

          const pAttr = tether.particles.geometry.attributes.position;
          for (let p = 0; p < tether.particleCount; p++) {
            const frac = (p / tether.particleCount + tSec * 0.42 + tether.phase * 0.1) % 1;
            const angle = frac * Math.PI * 3.5 + tSec * 2.1 + p * 1.4;
            const arch = Math.sin(frac * Math.PI);
            const radius = 0.004 + arch * 0.014;
            const ox =
              vTetherOrtho1.x * Math.cos(angle) * radius +
              vTetherOrtho2.x * Math.sin(angle) * radius;
            const oy =
              vTetherOrtho1.y * Math.cos(angle) * radius +
              vTetherOrtho2.y * Math.sin(angle) * radius;
            const oz =
              vTetherOrtho1.z * Math.cos(angle) * radius +
              vTetherOrtho2.z * Math.sin(angle) * radius;

            pAttr.setXYZ(
              p,
              vTetherA.x + (vTetherB.x - vTetherA.x) * frac + ox,
              vTetherA.y + (vTetherB.y - vTetherA.y) * frac + oy,
              vTetherA.z + (vTetherB.z - vTetherA.z) * frac + oz,
            );
          }
          pAttr.needsUpdate = true;
        } else {
          tether.beamCore.visible = false;
          tether.beamAura.visible = false;
          tether.particles.visible = false;
        }
      }
    } else if (body.visible) {
      ensureArmClearance(vLS, vLE, vLW, 1, false);
      ensureArmClearance(vRS, vRE, vRW, -1, false);

      head.position.set(vN.x * 0.4, vN.y - 0.07, vN.z + 0.02);
      head.rotation.set(poseState.headPitch, poseState.headYaw, poseState.headRoll, "YXZ");
      body.rotation.set(poseState.spinePitch, poseState.spineYaw, poseState.spineRoll, "YXZ");

      lArm.s.position.copy(vLS);
      alignMesh(lArm.u, vLS, vLE);
      lArm.eb.position.copy(vLE);
      alignMesh(lArm.f, vLE, vLW);
      lArm.w.position.copy(vLW);

      rArm.s.position.copy(vRS);
      alignMesh(rArm.u, vRS, vRE);
      rArm.eb.position.copy(vRE);
      alignMesh(rArm.f, vRE, vRW);
      rArm.w.position.copy(vRW);

      syncHand(cur, 0, lHand);
      syncHand(cur, 63, rHand);
    }

    const modeSwitched = isLive !== wasLiveMode;
    wasLiveMode = isLive;

    const signVer = getSignVersion();
    const signSwitched = signVer !== lastSignVersion;
    if (signSwitched) lastSignVersion = signVer;

    const didLoopReset = !isLive && st.f < prevFrameF;
    prevFrameF = st.f;

    if (modeSwitched || signSwitched || didLoopReset) {
      resetTrail();
    }

    const shouldHideTrail = (isLive && !rightLivePresent) || (!isLive && st.f < 10);

    if (shouldHideTrail) {
      resetTrail();
    } else {
      const shouldSample = isLive ? rightLivePresent : !getPause();

      if (shouldSample) {
        if (glbRig?.rIndexTip) {
          glbRig.rIndexTip.updateWorldMatrix(true, false);
          glbRig.rIndexTip.getWorldPosition(tipWorldPos);
          if (glbRig.rIndexTipPrev) {
            glbRig.rIndexTipPrev.updateWorldMatrix(true, false);
            glbRig.rIndexTipPrev.getWorldPosition(tipPrevWorldPos);
            tipOffsetDir.subVectors(tipWorldPos, tipPrevWorldPos);
            if (tipOffsetDir.lengthSq() > 1e-8) {
              tipOffsetDir.normalize().multiplyScalar(0.022);
              tipWorldPos.add(tipOffsetDir);
            }
          }
          root.worldToLocal(tipWorldPos);
        } else if (body.visible && rHand.joints[8]) {
          rHand.joints[8].updateWorldMatrix(true, false);
          rHand.joints[8].getWorldPosition(tipWorldPos);
          root.worldToLocal(tipWorldPos);
        } else {
          tipWorldPos.set(cur[87], -cur[88], -cur[89]);
        }

        if (trailOffsetX === null) {
          const targetCenterX = -0.44;
          trailOffsetX = Math.min(-0.32, targetCenterX - tipWorldPos.x);
        }
        tipWorldPos.x += trailOffsetX;
        tipWorldPos.z -= 0.08;

        if (trailCount === 0) {
          trailPoints[TRAIL - 1].copy(tipWorldPos);
          trailCount = 1;
        } else {
          for (let i = 0; i < TRAIL - 1; i++) {
            trailPoints[i].copy(trailPoints[i + 1]);
          }
          trailPoints[TRAIL - 1].copy(tipWorldPos);
          if (trailCount < TRAIL) trailCount++;
        }
      }

      if (trailCount < 3) {
        trailCoreMesh.visible = false;
        trailGlowMesh.visible = false;
      } else {
        const startIdx = TRAIL - trailCount;
        const activePoints = trailPoints.slice(startIdx);

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;

        for (let i = 0; i < activePoints.length; i++) {
          const p = activePoints[i];
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
        }

        const spanSq = (maxX - minX) ** 2 + (maxY - minY) ** 2 + (maxZ - minZ) ** 2;

        if (spanSq < 1e-5) {
          trailCoreMesh.visible = false;
          trailGlowMesh.visible = false;
        } else if ((trailTickCounter++ % 3) === 0 || !trailCoreMesh.visible) {
          const curve = new THREE.CatmullRomCurve3(activePoints);
          const segs = Math.max(16, activePoints.length * 2);
          const nextCoreGeo = buildTaperedTube(curve, segs, 8, 0.0006, 0.0075);
          const nextGlowGeo = buildTaperedTube(curve, segs, 8, 0.0014, 0.019);

          const prevCoreGeo = trailCoreMesh.geometry;
          const prevGlowGeo = trailGlowMesh.geometry;
          trailCoreMesh.geometry = nextCoreGeo;
          trailGlowMesh.geometry = nextGlowGeo;
          prevCoreGeo?.dispose();
          prevGlowGeo?.dispose();

          trailCoreMesh.visible = true;
          trailGlowMesh.visible = true;
        }
      }
    }

    if (safeRender()) {
      contextRecoveryAttempts = 0;
    }

    if (!isContextLost && !isDisposed) {
      raf = requestAnimationFrame(tick);
    } else {
      loopRunning = false;
    }
  };

  const stage: StudioStage = {
    renderer,
    scene,
    camera,
    resize,
    isReady: () => stageReady,
    isUnavailable: () => stageUnavailable,
    disposeRenderer() {
      isDisposed = true;
      unsubscribeTheme();
      clearRecoveryTimer();
      stopLoop();
      disposeEnvironment();
      if (renderer) {
        detachRendererListeners(renderer);
        disposeWebGLRenderer(renderer);
        renderer = null;
      }
      stage.renderer = null;
    },
    attach(binding) {
      activeBinding = binding;
      pendingStageBinding = null;
      binding.timeRef.current.last = 0;
      lastSignVersion = -1;
      prevFrameF = binding.timeRef.current.f;
      resetTrail();

      if (
        !webglContextBlocked &&
        (isContextLost || !renderer || isWebGLContextLost(renderer)) &&
        contextRecoveryTimer === null &&
        contextRecoveryAttempts < MAX_CONTEXT_RECOVERY_ATTEMPTS
      ) {
        reinitializeRenderer();
      }

      if (renderer && renderer.domElement.parentElement !== binding.mountEl) {
        binding.mountEl.appendChild(renderer.domElement);
      }

      resize();
      camera.position.set(0, framing.bodyCamY, framing.bodyCamZ);
      currentTargetY = framing.bodyTargetY;
      camera.lookAt(0, currentTargetY, 0);

      binding.setWebglUnavailable(stageUnavailable);
      binding.setIsSceneReady(stageReady);

      if (!isContextLost && renderer) {
        safeRender();
        startLoop();
      }
    },
    detach(binding) {
      if (activeBinding !== binding) return;
      stopLoop();
      activeBinding = null;
      if (renderer?.domElement?.parentElement === binding.mountEl) {
        renderer.domElement.remove();
      }
    },
  };
  stageRef = stage;

  return stage;
}


