export type FingerName = "thumb" | "index" | "middle" | "ring" | "pinky";
export type Handedness = "left" | "right";
export type SigningAnchor =
  | "forehead"
  | "temple"
  | "chin"
  | "mouth"
  | "sternum"
  | "shoulder"
  | "neutral";

export interface HandPoseSpec {
  curls: Record<FingerName, number>;
  spreads?: Partial<Record<FingerName, number>>;
  thumbOpposition?: number;
  palmNormal?: [number, number, number];
  fingerDir?: [number, number, number];
}

const clampVal = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const lerpVal = (a: number, b: number, t: number) => a + (b - a) * t;

export class OneEuroScalar {
  private xPrev: number | null = null;
  private dxPrev = 0;

  constructor(
    private minCutoff = 1.4,
    private beta = 0.08,
    private dCutoff = 1.0,
  ) {}

  private alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2.0 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(1e-4, dt));
  }

  filter(x: number, dt: number): number {
    if (this.xPrev === null) {
      this.xPrev = x;
      return x;
    }
    const dx = (x - this.xPrev) / Math.max(1e-4, dt);
    const aD = this.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this.alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }
}

export class OneEuroVec3 {
  private fx: OneEuroScalar;
  private fy: OneEuroScalar;
  private fz: OneEuroScalar;

  constructor(minCutoff = 1.5, beta = 0.12) {
    this.fx = new OneEuroScalar(minCutoff, beta);
    this.fy = new OneEuroScalar(minCutoff, beta);
    this.fz = new OneEuroScalar(minCutoff, beta);
  }

  filter(v: any, dt: number, out?: any): any {
    const x = this.fx.filter(v.x, dt);
    const y = this.fy.filter(v.y, dt);
    const z = this.fz.filter(v.z, dt);
    if (out && typeof out.set === "function") return out.set(x, y, z);
    return { x, y, z };
  }
}

export const HANDSHAPE_PRESETS: Record<string, HandPoseSpec> = {
  RELAXED: {
    curls: { thumb: 0.25, index: 0.22, middle: 0.28, ring: 0.34, pinky: 0.38 },
    thumbOpposition: 0.35,
  },
  OPEN_B: {
    curls: { thumb: 0.35, index: 0.0, middle: 0.0, ring: 0.0, pinky: 0.0 },
    spreads: { index: 0.02, middle: 0.0, ring: -0.02, pinky: -0.04 },
    thumbOpposition: 0.75,
  },
  SPREAD_5: {
    curls: { thumb: 0.0, index: 0.0, middle: 0.0, ring: 0.0, pinky: 0.0 },
    spreads: { thumb: 0.45, index: 0.32, middle: 0.04, ring: -0.22, pinky: -0.38 },
    thumbOpposition: 0.15,
  },
  FIST_A: {
    curls: { thumb: 0.15, index: 0.96, middle: 0.98, ring: 0.98, pinky: 0.98 },
    thumbOpposition: 0.25,
  },
  FIST_S: {
    curls: { thumb: 0.72, index: 0.98, middle: 0.98, ring: 0.98, pinky: 0.98 },
    thumbOpposition: 0.92,
  },
  POINT_1: {
    curls: { thumb: 0.65, index: 0.0, middle: 0.96, ring: 0.98, pinky: 0.98 },
    thumbOpposition: 0.85,
  },
  V_HAND: {
    curls: { thumb: 0.65, index: 0.0, middle: 0.0, ring: 0.98, pinky: 0.98 },
    spreads: { index: 0.28, middle: -0.22 },
    thumbOpposition: 0.85,
  },
  FLAT_O: {
    curls: { thumb: 0.48, index: 0.56, middle: 0.58, ring: 0.60, pinky: 0.62 },
    thumbOpposition: 0.95,
  },
  C_HAND: {
    curls: { thumb: 0.32, index: 0.42, middle: 0.44, ring: 0.46, pinky: 0.48 },
    thumbOpposition: 0.82,
  },
  ILY: {
    curls: { thumb: 0.0, index: 0.0, middle: 0.96, ring: 0.96, pinky: 0.0 },
    spreads: { thumb: 0.42, index: 0.22, pinky: -0.32 },
    thumbOpposition: 0.2,
  },
  PINCH_F: {
    curls: { thumb: 0.52, index: 0.58, middle: 0.04, ring: 0.04, pinky: 0.04 },
    spreads: { middle: 0.16, ring: -0.14, pinky: -0.28 },
    thumbOpposition: 0.95,
  },
  THUMB_UP: {
    curls: { thumb: 0.0, index: 0.96, middle: 0.98, ring: 0.98, pinky: 0.98 },
    spreads: { thumb: 0.48 },
    thumbOpposition: 0.1,
  },
};

export function indexHandJoints(root: any): Map<string, any> {
  const joints = new Map<string, any>();
  if (!root || typeof root.traverse !== "function") return joints;
  root.traverse((obj: any) => {
    if (obj?.name) {
      joints.set(String(obj.name).toLowerCase(), obj);
    }
  });
  return joints;
}

export function applyBiomechanicalHand(
  joints: Map<string, any>,
  handedness: Handedness,
  pose: HandPoseSpec,
  blend = 1.0,
): void {
  if (joints.size === 0) return;
  const side = handedness === "left" ? 1 : -1;
  const fingers: FingerName[] = ["index", "middle", "ring", "pinky"];
  const naturalSpread: Record<FingerName, number> = {
    thumb: 0.25,
    index: 0.12,
    middle: 0.01,
    ring: -0.08,
    pinky: -0.16,
  };

  for (const f of fingers) {
    const c = clampVal(pose.curls[f] ?? 0, 0, 1);
    const rawSplay = pose.spreads?.[f] ?? naturalSpread[f];
    const splay = rawSplay * (1.0 - c * 0.86) * side;

    const mcp = c * 1.12;
    const pip = c * 1.56;
    const dip = pip * 0.65;

    const prox = joints.get(`${f}-phalanx-proximal`);
    const inter = joints.get(`${f}-phalanx-intermediate`);
    const dist = joints.get(`${f}-phalanx-distal`);

    if (prox) {
      prox.rotation.x = lerpVal(prox.rotation.x, mcp, blend);
      prox.rotation.z = lerpVal(prox.rotation.z, splay * 0.42, blend);
    }
    if (inter) {
      inter.rotation.x = lerpVal(inter.rotation.x, pip, blend);
    }
    if (dist) {
      dist.rotation.x = lerpVal(dist.rotation.x, dip, blend);
    }
  }

  const tCurl = clampVal(pose.curls.thumb ?? 0, 0, 1);
  const tOpp = clampVal(pose.thumbOpposition ?? tCurl * 0.85, 0, 1);
  const tSplay = (pose.spreads?.thumb ?? 0.25) * (1.0 - tOpp * 0.55);

  const tMeta = joints.get("thumb-metacarpal");
  const tProx = joints.get("thumb-phalanx-proximal");
  const tDist = joints.get("thumb-phalanx-distal");

  if (tMeta) {
    tMeta.rotation.z = lerpVal(
      tMeta.rotation.z,
      side * (0.28 - tOpp * 0.68 + tSplay * 0.35),
      blend,
    );
    tMeta.rotation.y = lerpVal(
      tMeta.rotation.y,
      side * (0.18 + tOpp * 0.72),
      blend,
    );
    tMeta.rotation.x = lerpVal(tMeta.rotation.x, 0.15 + tCurl * 0.35, blend);
  }
  if (tProx) {
    tProx.rotation.x = lerpVal(tProx.rotation.x, tCurl * 0.78, blend);
  }
  if (tDist) {
    tDist.rotation.x = lerpVal(tDist.rotation.x, tCurl * 0.92, blend);
  }
}

export function solveWristBasis(
  THREE: any,
  handRoot: any,
  forearmBone: any,
  handedness: Handedness,
  palmNormal: [number, number, number],
  fingerDir: [number, number, number],
  blend = 0.85,
): void {
  if (!THREE || !handRoot) return;
  const vPalm = new THREE.Vector3(palmNormal[0], palmNormal[1], palmNormal[2]).normalize();
  const vFinger = new THREE.Vector3(fingerDir[0], fingerDir[1], fingerDir[2]).normalize();

  const vSide = new THREE.Vector3().crossVectors(vFinger, vPalm).normalize();
  if (vSide.lengthSq() < 1e-5) {
    vSide.set(handedness === "left" ? 1 : -1, 0, 0);
  }
  vFinger.crossVectors(vPalm, vSide).normalize();

  const xAxis = vSide.clone();
  if (handedness === "left") xAxis.negate();
  const yAxis = vPalm.clone().negate();
  const zAxis = vFinger.clone().negate();

  const mBasis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const qWorld = new THREE.Quaternion().setFromRotationMatrix(mBasis);
  const qLocal = qWorld.clone();

  if (handRoot.parent) {
    handRoot.parent.updateWorldMatrix(true, false);
    const qParent = handRoot.parent.getWorldQuaternion(new THREE.Quaternion());
    qLocal.copy(qParent).invert().multiply(qWorld);
    handRoot.quaternion.slerp(qLocal, blend);
  }

  if (forearmBone) {
    const twist = Math.atan2(
      2 * (qLocal.w * qLocal.y + qLocal.x * qLocal.z),
      1 - 2 * (qLocal.y * qLocal.y + qLocal.z * qLocal.z),
    );
    forearmBone.rotation.y = lerpVal(forearmBone.rotation.y, twist * 0.45, blend * 0.6);
  }
}

export function resolveBodyLandmark(
  THREE: any,
  anchor: SigningAnchor,
  handedness: Handedness,
  headBone: any,
  chestBone: any,
  out?: any,
): any {
  const side = handedness === "left" ? 1 : -1;
  const target = out ?? new THREE.Vector3();
  const headPos = headBone
    ? headBone.getWorldPosition(new THREE.Vector3())
    : new THREE.Vector3(0, 0.52, 0.02);
  const chestPos = chestBone
    ? chestBone.getWorldPosition(new THREE.Vector3())
    : new THREE.Vector3(0, 0.28, 0.04);

  switch (anchor) {
    case "forehead":
      return target.copy(headPos).add(new THREE.Vector3(side * 0.045, 0.085, 0.125));
    case "temple":
      return target.copy(headPos).add(new THREE.Vector3(side * 0.095, 0.065, 0.085));
    case "chin":
      return target.copy(headPos).add(new THREE.Vector3(side * 0.015, -0.055, 0.135));
    case "mouth":
      return target.copy(headPos).add(new THREE.Vector3(side * 0.02, -0.025, 0.145));
    case "sternum":
      return target.copy(chestPos).add(new THREE.Vector3(side * 0.03, 0.04, 0.175));
    case "shoulder":
      return target.copy(chestPos).add(new THREE.Vector3(side * 0.165, 0.11, 0.14));
    case "neutral":
    default:
      return target.copy(chestPos).add(new THREE.Vector3(side * 0.155, 0.015, 0.245));
  }
}

export function evalSignHoldEnvelope(normalizedT: number, holdRatio = 0.54): number {
  const t = clampVal(normalizedT, 0, 1);
  const entryEnd = (1 - holdRatio) * 0.55;
  const holdEnd = entryEnd + holdRatio;
  if (t < entryEnd) {
    const u = t / Math.max(1e-4, entryEnd);
    return u * u * (3 - 2 * u);
  }
  if (t <= holdEnd) {
    const holdU = (t - entryEnd) / Math.max(1e-4, holdRatio);
    return 1.0 - 0.015 * Math.sin(holdU * Math.PI);
  }
const exitU = (t - holdEnd) / Math.max(1e-4, 1 - holdEnd);
return 1.0 - exitU * exitU * (3 - 2 * exitU);
}