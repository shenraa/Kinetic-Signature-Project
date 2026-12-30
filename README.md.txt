# KineSign Studio (v2026)

**Bidirectional, offline-first real-time sign language translation, 3D kinematic avatar, and neural speech accessibility suite built by Nk0pan Studios (Brunei Darussalam).**

Designed for **Brunei Sign Language (`BSL_BN`)**, **American Sign Language (`ASL_US`)**, **Malaysian Sign Language (`BIM_MY`)**, **Indonesian Sign Language (`BISINDO_ID`)**, and **151 global sign languages**—running 100% on-device with zero cloud telemetry.

---

## Core Capabilities

- **Say → Sign (3D Kinematic Interpreter):** Translates typed or spoken phrases into real-time upper-body sign animations across 151 sign languages with synchronized gloss playback.
- **Sign → Say (Live Camera Recognition):** Tracks upper-body and 21-point hand landmarks from a standard webcam and translates signs into text and spoken audio in real time.
- **QuickSpeak (Instant Communication Board):** One-tap phrase deck with 3D sign preview, synchronized gloss queue, custom saved phrases, and zero-latency preset audio across 15 UI languages.
- **Multilingual Dictionary:** Searchable, bookmarkable sign dictionary with localized labels, motion cues, and key tips.

---

## Proprietary & Core Engine Architecture

| Subsystem | Branding | Technical Implementation |
| :--- | :--- | :--- |
| **Gesture Recognition Engine** | **Galileo Runtime** | Custom-trained TensorFlow.js classifier processing 141-dimensional normalized skeletal feature vectors (MediaPipe Holistic / HandLandmarker) with temporal hold smoothing (`public/ml/`). |
| **Neural Voice Engine** | **Galileo Speech** | Unified offline-first neural TTS router combining Kokoro-82M (`en`, `hi`, `ja`, `zh`, `es`, `fr`, `it`, `pt`) and Meta MMS-TTS ONNX across all 151 countries, paired with pre-cached static WAV presets and IndexedDB persistence. |
| **3D Signing Rig** | **Karin // Galileo** | Custom-proportioned Three.js WebGL upper-body rig featuring procedural two-bone arm IK, biomechanical hand/wrist kinematics, One-Euro adaptive filtering, and tapered motion trails (`src/components/kinesign/`). |
| **Desktop & Web Shell** | **Rust (Tauri v2)** | Native cross-platform desktop runtime paired with React, TanStack Start, and Tailwind CSS v4 (`src-tauri/`). |
| **ML Training Pipeline** | **Python Pipeline** | Dataset ingestion, temporal augmentation, and model quantization scripts (`../ml_pipeline/`). |

---

## Privacy & Performance Highlights

- **100% On-Device Processing:** Camera frames, skeletal inference, 3D WebGL rendering, and neural speech synthesis execute locally with zero cloud dependencies.
- **Zero-Latency Preset Audio:** Built-in QuickSpeak phrases play instantaneously from pre-cached local WAV assets without model cold-start delays.
- **Lazy-Loaded Neural Weights:** Heavy ONNX and TensorFlow.js models load strictly on demand when custom TTS synthesis or live camera tracking is activated.

---

## Development

```bash
npm install
npm run dev        # Web development server (http://localhost:3000)
npm run tauri dev  # Native Rust (Tauri v2) desktop app with hot-reload
npm run build      # Production static & SSR bundle
```

---

## Ownership & Third-Party Notices

Copyright © 2026 **Nk0pan Studios** (Brunei Darussalam). All rights reserved.  
KineSign Studio, **Galileo Runtime**, **Galileo Speech**, and **Karin // Galileo** are proprietary systems developed by Nk0pan Studios. Open-source runtime attributions and license texts are provided in [`THIRD_PARTY_LICENSES.txt`](./THIRD_PARTY_LICENSES.txt).
