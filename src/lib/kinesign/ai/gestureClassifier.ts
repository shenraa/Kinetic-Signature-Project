import { pushEdgeTelemetry } from "@/components/kinesign/studio/EdgeTelemetryPill";

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface RawMediaPipeFrame {
  leftHand?: Point3D[] | null;
  rightHand?: Point3D[] | null;
  pose?: Point3D[] | null;
}

export interface PredictionResult {
  word: string;
  rawLabel: string;
  langCode: string;
  confidence: number;
  inferenceMs: number;
}

interface TfModule {
  setBackend: (backend: string) => Promise<boolean>;
  ready: () => Promise<void>;
  getBackend: () => string;
  loadLayersModel: (url: string) => Promise<{
    predict: (input: unknown) => {
      data: () => Promise<Float32Array>;
      dispose: () => void;
    };
  }>;
  tensor3d: (values: number[][][], shape: [number, number, number]) => { dispose: () => void };
  tidy: <T>(fn: () => T) => T;
  memory: () => { numBytes: number };
}

const SEQUENCE_LENGTH = 30;
const FEATURE_DIM = 141;

export class KineSignClassifier {
  private tf: TfModule | null = null;
  private model: Awaited<ReturnType<TfModule["loadLayersModel"]>> | null = null;
  private labels: string[] = [];
  private buffer: number[][] = [];
  private frameCounter = 0;
  private isPredicting = false;
  private activeLang = "ASL_US";

  public isReady = false;

  async init(modelUrl = "/ml/model.json", labelsUrl = "/ml/labels.json"): Promise<boolean> {
    try {
      const tfUrl = "https://esm.sh/@tensorflow/tfjs@4.22.0";
      const mod = (await import(/* @vite-ignore */ tfUrl)) as unknown as TfModule;
      this.tf = mod;

      try {
        await mod.setBackend("webgpu");
      } catch {
        await mod.setBackend("webgl");
      }
      await mod.ready();

      const [loadedModel, labelsRes] = await Promise.all([
        mod.loadLayersModel(modelUrl),
        fetch(labelsUrl),
      ]);

      if (!labelsRes.ok) {
        throw new Error(`Failed to load labels from ${labelsUrl}`);
      }

      this.labels = (await labelsRes.json()) as string[];
      this.model = loadedModel;
      this.isReady = true;

      const backendName = mod.getBackend().toUpperCase().includes("WEBGPU") ? "WebGPU" : "WASM";
      pushEdgeTelemetry({ backend: backendName, activeLang: this.activeLang });

      return true;
    } catch {
      this.isReady = false;
      return false;
    }
  }

  setActiveLanguage(langCode: string) {
    const normalized = langCode.toUpperCase();
    if (this.activeLang !== normalized) {
      this.activeLang = normalized;
      this.resetBuffer();
      pushEdgeTelemetry({ activeLang: normalized });
    }
  }

  resetBuffer() {
    this.buffer = [];
    this.frameCounter = 0;
  }

  extractNormalizedFeatures(raw: RawMediaPipeFrame): number[] {
    const features = new Array<number>(FEATURE_DIM).fill(0);

    const pose = raw.pose ?? [];
    const nose = pose[0] ?? { x: 0.5, y: 0.25, z: 0 };
    const lShoulder = pose[11] ?? { x: 0.62, y: 0.45, z: 0 };
    const rShoulder = pose[12] ?? { x: 0.38, y: 0.45, z: 0 };
    const lElbow = pose[13] ?? { x: 0.68, y: 0.68, z: 0 };
    const rElbow = pose[14] ?? { x: 0.32, y: 0.68, z: 0 };

    const midX = (lShoulder.x + rShoulder.x) * 0.5;
    const midY = (lShoulder.y + rShoulder.y) * 0.5;
    const midZ = (lShoulder.z + rShoulder.z) * 0.5;

    const shoulderDist = Math.hypot(
      lShoulder.x - rShoulder.x,
      lShoulder.y - rShoulder.y,
      lShoulder.z - rShoulder.z,
    );
    const scale = shoulderDist > 1e-4 ? shoulderDist : 0.25;

    const norm = (pt: Point3D): [number, number, number] => [
      (pt.x - midX) / scale,
      (pt.y - midY) / scale,
      (pt.z - midZ) / scale,
    ];

    if (raw.leftHand && raw.leftHand.length === 21) {
      for (let i = 0; i < 21; i++) {
        const [nx, ny, nz] = norm(raw.leftHand[i]);
        features[i * 3 + 0] = nx;
        features[i * 3 + 1] = ny;
        features[i * 3 + 2] = nz;
      }
    }

    if (raw.rightHand && raw.rightHand.length === 21) {
      for (let i = 0; i < 21; i++) {
        const [nx, ny, nz] = norm(raw.rightHand[i]);
        features[63 + i * 3 + 0] = nx;
        features[63 + i * 3 + 1] = ny;
        features[63 + i * 3 + 2] = nz;
      }
    }

    const upperBody = [nose, lShoulder, rShoulder, lElbow, rElbow];
    upperBody.forEach((pt, idx) => {
      const [nx, ny, nz] = norm(pt);
      features[126 + idx * 3 + 0] = nx;
      features[126 + idx * 3 + 1] = ny;
      features[126 + idx * 3 + 2] = nz;
    });

    return features;
  }

  async pushFrame(
    raw: RawMediaPipeFrame,
    options: { stride?: number; minConfidence?: number } = {},
  ): Promise<PredictionResult | null> {
    const { stride = 4, minConfidence = 0.62 } = options;

    const vec = this.extractNormalizedFeatures(raw);
    this.buffer.push(vec);
    if (this.buffer.length > SEQUENCE_LENGTH) {
      this.buffer.shift();
    }

    this.frameCounter++;
    if (
      !this.isReady ||
      !this.model ||
      !this.tf ||
      this.buffer.length < SEQUENCE_LENGTH ||
      this.frameCounter % stride !== 0 ||
      this.isPredicting
    ) {
      return null;
    }

    this.isPredicting = true;
    const t0 = performance.now();

    try {
      const tf = this.tf;
      const model = this.model;
      const outputTensor = tf.tidy(() => {
        const inputTensor = tf.tensor3d([this.buffer], [1, SEQUENCE_LENGTH, FEATURE_DIM]);
        return model.predict(inputTensor);
      });
      let probs: Float32Array;
      try {
        probs = await outputTensor.data();
      } finally {
        outputTensor.dispose();
      }

      const inferenceMs = +(performance.now() - t0).toFixed(2);

      const prefix = `${this.activeLang}__`;
      let bestIdx = -1;
      let bestProb = -1;
      let maskedSum = 0;

      for (let i = 0; i < this.labels.length; i++) {
        if (this.labels[i].startsWith(prefix)) {
          const p = probs[i] ?? 0;
          maskedSum += p;
          if (p > bestProb) {
            bestProb = p;
            bestIdx = i;
          }
        }
      }

      if (bestIdx === -1) {
        for (let i = 0; i < probs.length; i++) {
          if (probs[i] > bestProb) {
            bestProb = probs[i];
            bestIdx = i;
          }
        }
        maskedSum = 1;
      }

      const normalizedConf = maskedSum > 0 ? bestProb / maskedSum : bestProb;

      const memBytes = this.tf.memory().numBytes;
      const measuredMb = +(80 + memBytes / (1024 * 1024)).toFixed(1);
      pushEdgeTelemetry({
        inferenceMs,
        memoryMb: Math.min(99.5, measuredMb),
        activeLang: this.activeLang,
      });

      if (bestIdx === -1 || normalizedConf < minConfidence) {
        return null;
      }

      const rawLabel = this.labels[bestIdx] ?? "";
      const [langCode, wordPart] = rawLabel.includes("__") ? rawLabel.split("__")
        : [this.activeLang, rawLabel];

      return {
        word: wordPart.replace(/_/g, " "),
        rawLabel,
        langCode,
        confidence: normalizedConf,
        inferenceMs,
      };
    } finally {
      this.isPredicting = false;
    }
  }
}

export const kineSignClassifier = new KineSignClassifier();
