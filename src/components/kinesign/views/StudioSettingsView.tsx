import { Camera, Hand as HandIcon, Moon, RefreshCw, Search, Sun, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { SUPPORTED_LANGUAGES } from "@/lib/kinesign/i18n/i18n";
import { useApp, useSignLanguage, useTheme, type ThemeMode } from "@/lib/kinesign/store";
import {
  getTtsSnapshot,
  isKokoroSupported,
  KOKORO_VOICES,
  preloadKokoro,
  speakText,
  subscribeTtsStatus,
  type KokoroVoiceId,
  type TtsStatusSnapshot,
} from "@/lib/kinesign/engine/ttsEngine";
import { DEFAULT_PINS, type Hand, type LangPref } from "@/lib/kinesign/types";

import { SignLanguageSelector } from "@/components/kinesign/studio/SignLanguageSelector";

type SettingsTab = "vision" | "gesture" | "speech";

const HOLD_PRESETS = [250, 500, 750, 1000] as const;
const TOLERANCE_PRESETS = [
  { value: 8, key: "toleranceStrictLabel" },
  { value: 15, key: "toleranceBalancedLabel" },
  { value: 22, key: "toleranceForgivingLabel" },
] as const;
const RATE_PRESETS = [0.75, 1, 1.25, 1.5] as const;

interface VideoDeviceOption {
  deviceId: string;
  label: string;
}

function StudioSwitch({
  checked,
  label,
  disabled = false,
  onToggle,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 before:absolute before:-inset-x-2 before:-inset-y-2.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C07B] disabled:cursor-not-allowed disabled:opacity-40",
        checked ? "border-[#E5C07B] bg-[#E5C07B]"
          : "border-[#253037] bg-[#0E1316] hover:border-[#8FA8B8]/50",
      )}
    >
      <span
        className={cn(
          "inline-block size-4 rounded-full transition-transform duration-200 ease-out",
          checked ? "translate-x-5.5 bg-[#0E1316]" : "translate-x-1 bg-[#8FA8B8]",
        )}
      />
    </button>
  );
}

function StudioSlider({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return (
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{
        background: `linear-gradient(to right, var(--primary) ${pct}%, var(--border) ${pct}%)`,
      }}
      className={cn(
        "h-1.5 w-full cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--primary)]",
        "[&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-[var(--primary)] [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-110",
        "[&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[var(--primary)] [&::-moz-range-thumb]:shadow-md [&::-moz-range-thumb]:transition-transform [&::-moz-range-thumb]:hover:scale-110",
      )}
    />
  );
}

function ControlRow({
  title,
  desc,
  children,
  stackOnNarrow = false,
}: {
  title: string;
  desc?: string;
  children: ReactNode;
  stackOnNarrow?: boolean;
}) {
  return (
    <div
      className={cn(
        "-mx-3 flex flex-col gap-3.5 rounded-xl px-3 py-2.5 transition-colors hover:bg-[#151C20]/60",
        !stackOnNarrow && "sm:flex-row sm:items-center sm:justify-between sm:gap-8",
      )}
    >
      <div className={cn("min-w-0", !stackOnNarrow && "sm:max-w-md")}>
        <p className="font-sans text-[14px] font-medium tracking-[-0.01em] text-[#F7F5F0]">
          {title}
        </p>
        {desc && <p className="mt-1 text-xs leading-relaxed text-[#8FA8B8]">{desc}</p>}
      </div>
      <div className={cn("shrink-0", stackOnNarrow ? "w-full" : "sm:flex sm:justify-end")}>
        {children}
      </div>
    </div>
  );
}

/**
 * Tactile two-column desktop-studio Settings control panel
 * in the Nocturne Jade & Champagne palette.
 */
export function StudioSettingsView() {
  const { state, t1, update, resetAll, saveProfile } = useApp();
  const { signLang, setSignLang } = useSignLanguage();
  const { theme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTab>("speech");
  const [query, setQuery] = useState("");
  const [devices, setDevices] = useState<VideoDeviceOption[]>([]);
  const [savedPulse, setSavedPulse] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [voiceUnavailable, setVoiceUnavailable] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [ttsSnap, setTtsSnap] = useState<TtsStatusSnapshot>(() => getTtsSnapshot());
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => subscribeTtsStatus(setTtsSnap), []);


  const pinnedIds = state.signs.filter((s) => s.pinned).map((s) => s.id);
  const currentPins = pinnedIds.length ? pinnedIds : DEFAULT_PINS;

  const flashSaved = useCallback(() => {
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    setSavedPulse(true);
    pulseTimerRef.current = window.setTimeout(() => {
      setSavedPulse(false);
      pulseTimerRef.current = null;
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  const applyUpdate = useCallback(
    (patch: Parameters<typeof update>[0]) => {
      update(patch);
      flashSaved();
    },
    [update, flashSaved],
  );

  const applyProfile = useCallback(
    (patch: Partial<typeof state.profile>) => {
      saveProfile({ ...state.profile, ...patch }, currentPins);
      flashSaved();
    },
    [saveProfile, state.profile, currentPins, flashSaved],
  );

  const loadDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = list
        .filter((d) => d.kind === "videoinput")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label?.trim() || `Camera ${idx + 1}`,
        }));
      setDevices(videoInputs);
    } catch {
    }
  }, []);

  useEffect(() => {
    void loadDevices();
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!md?.addEventListener) return;
    md.addEventListener("devicechange", loadDevices);
    return () => md.removeEventListener("devicechange", loadDevices);
  }, [loadDevices]);

  const tabs: {
    id: SettingsTab;
    label: string;
    desc: string;
    icon: typeof Camera;
  }[] = useMemo(
    () => [
      {
        id: "speech",
        label: t1("settingsTabSpeech"),
        desc: t1("settingsTabSpeechDesc"),
        icon: Volume2,
      },
      {
        id: "vision",
        label: t1("settingsTabVision"),
        desc: t1("settingsTabVisionDesc"),
        icon: Camera,
      },
      {
        id: "gesture",
        label: t1("settingsTabGesture"),
        desc: t1("settingsTabGestureDesc"),
        icon: HandIcon,
      },
    ],
    [t1],
  );

  const rows: {
    id: string;
    tab: SettingsTab;
    searchText: string;
    render: () => ReactNode;
  }[] = [
    {
      id: "camera-source",
      tab: "vision",
      searchText: `${t1("cameraSource")} ${t1("cameraSourceHint")} device input webcam video`,
      render: () => (
        <ControlRow title={t1("cameraSource")} desc={t1("cameraSourceHint")}>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <select
              aria-label={t1("cameraSource")}
              value={state.cameraDeviceId}
              onChange={(e) => applyUpdate({ cameraDeviceId: e.target.value })}
              className="h-10 min-w-0 flex-1 cursor-pointer rounded-lg border border-[#253037] bg-[#0E1316] px-3 text-sm font-medium text-[#F7F5F0] transition-colors hover:border-[#E5C07B]/50 focus:border-[#E5C07B] focus:outline-hidden sm:w-64"
            >
              <option value="" className="bg-[#0E1316] text-[#F7F5F0]">
                {t1("cameraDefaultDevice")}
              </option>
              {devices.map((d) => (
                <option
                  key={d.deviceId || d.label}
                  value={d.deviceId}
                  className="bg-[#0E1316] text-[#F7F5F0]"
                >
                  {d.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadDevices()}
              aria-label={t1("cameraRefreshDevices")}
              title={t1("cameraRefreshDevices")}
              className="tap inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#253037] bg-[#0E1316] text-[#8FA8B8] transition-colors hover:border-[#E5C07B]/50 hover:text-[#E5C07B]"
            >
              <RefreshCw className="size-4" />
            </button>
          </div>
        </ControlRow>
      ),
    },
    {
      id: "mirror-camera",
      tab: "vision",
      searchText: `${t1("mirrorCameraFeed")} ${t1("mirrorHint")} flip horizontal`,
      render: () => (
        <ControlRow title={t1("mirrorCameraFeed")} desc={t1("mirrorHint")}>
          <StudioSwitch
            checked={state.cameraMirror}
            label={t1("mirrorCameraFeed")}
            onToggle={() => applyUpdate({ cameraMirror: !state.cameraMirror })}
          />
        </ControlRow>
      ),
    },
    {
      id: "framing-reticle",
      tab: "vision",
      searchText: `${t1("showFramingReticle")} ${t1("showFramingReticleHint")} guide brackets overlay`,
      render: () => (
        <ControlRow title={t1("showFramingReticle")} desc={t1("showFramingReticleHint")}>
          <StudioSwitch
            checked={state.showReticle}
            label={t1("showFramingReticle")}
            onToggle={() => applyUpdate({ showReticle: !state.showReticle })}
          />
        </ControlRow>
      ),
    },
    {
      id: "privacy-dots",
      tab: "vision",
      searchText: `${t1("privacy")} skeleton dots landmark`,
      render: () => (
        <ControlRow title={t1("privacy")} desc={t1("camIdle")}>
          <StudioSwitch
            checked={state.privacyDots}
            label={t1("privacy")}
            onToggle={() => applyUpdate({ privacyDots: !state.privacyDots })}
          />
        </ControlRow>
      ),
    },

    {
      id: "hold-gate",
      tab: "gesture",
      searchText: `${t1("holdConfirmGate")} ${t1("holdConfirmGateHint")} ms latency slider`,
      render: () => (
        <ControlRow title={t1("holdConfirmGate")} desc={t1("holdConfirmGateHint")} stackOnNarrow>
          <div className="rounded-xl border border-[#253037] bg-[#151C20] p-4">
            <div className="mb-3 flex items-center justify-between gap-4">
              <span className="font-sans text-xs font-medium tracking-normal text-[#8FA8B8] tabular-nums">
                250 ms – 1000 ms
              </span>
              <span
                data-testid="hold-ms-readout"
                className="font-sans text-xs font-semibold tabular-nums text-[#E5C07B]"
              >
                {state.holdMs} ms
              </span>
            </div>
            <StudioSlider
              id="hold-ms-range"
              label={t1("holdConfirmGate")}
              value={state.holdMs}
              min={250}
              max={1000}
              step={25}
              onChange={(val) => applyUpdate({ holdMs: val })}
            />
            <div className="mt-3.5 inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[#253037]/60 bg-[#0E1316] p-1">
              {HOLD_PRESETS.map((ms) => {
                const active = state.holdMs === ms;
                return (
                  <button
                    key={ms}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyUpdate({ holdMs: ms })}
                    className={cn(
                      "rounded-md px-3 py-1 font-sans text-xs font-medium tabular-nums transition-colors",
                      active ? "bg-[#E5C07B]/15 text-[#E5C07B]"
                        : "text-[#8FA8B8] hover:text-[#F7F5F0]",
                    )}
                  >
                    {ms} ms
                  </button>
                );
              })}
            </div>
          </div>
        </ControlRow>
      ),
    },
    {
      id: "posture-tolerance",
      tab: "gesture",
      searchText: `${t1("postureTolerance")} ${t1("postureToleranceHint")} sensitivity strict forgiving degree`,
      render: () => (
        <ControlRow title={t1("postureTolerance")} desc={t1("postureToleranceHint")} stackOnNarrow>
          <div className="rounded-xl border border-[#253037] bg-[#151C20] p-4">
            <div className="mb-3 flex items-center justify-between gap-4">
              <span className="font-sans text-xs font-medium tracking-normal text-[#8FA8B8] tabular-nums">
                {t1("toleranceStrictLabel")} · {t1("toleranceForgivingLabel")}
              </span>
              <span
                data-testid="tolerance-readout"
                className="font-sans text-xs font-semibold tabular-nums text-[#E5C07B]"
              >
                ±{state.matchTolerance}°
              </span>
            </div>
            <StudioSlider
              id="sensitivity-range"
              label={t1("postureTolerance")}
              value={state.matchTolerance}
              min={8}
              max={22}
              step={1}
              onChange={(val) => applyUpdate({ matchTolerance: val })}
            />
            <div className="mt-3.5 inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[#253037]/60 bg-[#0E1316] p-1">
              {TOLERANCE_PRESETS.map((opt) => {
                const active = state.matchTolerance === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyUpdate({ matchTolerance: opt.value })}
                    className={cn(
                      "rounded-md px-3 py-1 font-sans text-xs font-medium tabular-nums transition-colors",
                      active ? "bg-[#E5C07B]/15 text-[#E5C07B]"
                        : "text-[#8FA8B8] hover:text-[#F7F5F0]",
                    )}
                  >
                    {t1(opt.key)}
                  </button>
                );
              })}
            </div>
          </div>
        </ControlRow>
      ),
    },
    {
      id: "dominant-hand",
      tab: "gesture",
      searchText: `${t1("hand")} ${t1("dominantHandHint")} right left both`,
      render: () => (
        <ControlRow title={t1("hand")} desc={t1("dominantHandHint")}>
          <div
            role="radiogroup"
            aria-label={t1("hand")}
            className="inline-flex rounded-lg border border-[#253037]/60 bg-[#0E1316] p-1"
          >
            {(["right", "left", "both"] as Hand[]).map((v) => {
              const active = state.profile.hand === v;
              const key = v === "right" ? "handRight" : v === "left" ? "handLeft" : "handBoth";
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => applyProfile({ hand: v })}
                  className={cn(
                    "tap rounded-md px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors",
                    active ? "bg-[#E5C07B] text-[#0E1316]" : "text-[#8FA8B8] hover:text-[#F7F5F0]",
                  )}
                >
                  {t1(key)}
                </button>
              );
            })}
          </div>
        </ControlRow>
      ),
    },

    {
      id: "default-sign-language",
      tab: "speech",
      searchText: `${t1("displayLanguage")} ${t1("displayLanguageHint")} default sign language asl bsl lexicon dictionary global 151 american brunei`,
      render: () => (
        <ControlRow title={t1("displayLanguage")} desc={t1("displayLanguageHint")}>
          <SignLanguageSelector
            value={signLang}
            onChange={(code) => setSignLang(code.toUpperCase())}
          />
        </ControlRow>
      ),
    },
    {
      id: "english-subtitle",
      tab: "speech",
      searchText: `${t1("showEnSubtitleLabel")} ${t1("showEnSubtitleHint")} bilingual`,
      render: () => (
        <ControlRow title={t1("showEnSubtitleLabel")} desc={t1("showEnSubtitleHint")}>
          <StudioSwitch
            checked={Boolean(state.profile.showEnSubtitle) && state.profile.lang !== "en"}
            disabled={state.profile.lang === "en"}
            label={t1("showEnSubtitleLabel")}
            onToggle={() => {
              if (state.profile.lang === "en") return;
              applyProfile({ showEnSubtitle: !state.profile.showEnSubtitle });
            }}
          />
        </ControlRow>
      ),
    },
    {
      id: "auto-speak",
      tab: "speech",
      searchText: `${t1("autoSpeak")} ${t1("autoSpeakHint")} speech synthesis confirmed`,
      render: () => (
        <ControlRow title={t1("autoSpeak")} desc={t1("autoSpeakHint")}>
          <StudioSwitch
            checked={state.autoSpeak}
            label={t1("autoSpeak")}
            onToggle={() => applyUpdate({ autoSpeak: !state.autoSpeak })}
          />
        </ControlRow>
      ),
    },
    ...(isKokoroSupported(state.profile.lang) ? [
          {
            id: "kokoro-voice",
            tab: "speech" as SettingsTab,
            searchText: `${t1("kokoroVoiceLabel")} ${t1("kokoroVoiceHint")} af_heart af_bella af_sarah am_michael am_adam neural kokoro`,
            render: () => (
              <ControlRow title={t1("kokoroVoiceLabel")} desc={t1("kokoroVoiceHint")}>
                <select
                  aria-label={t1("kokoroVoiceLabel")}
                  value={state.kokoroVoice}
                  data-testid="kokoro-voice-selector"
                  onChange={(e) => applyUpdate({ kokoroVoice: e.target.value as KokoroVoiceId })}
                  className="h-10 w-full cursor-pointer rounded-lg border border-[#253037] bg-[#0E1316] px-3 text-sm font-medium text-[#F7F5F0] transition-colors hover:border-[#E5C07B]/50 focus:border-[#E5C07B] focus:outline-hidden sm:w-64"
                >
                  {KOKORO_VOICES.map((voice) => (
                    <option key={voice.id} value={voice.id} className="bg-[#0E1316] text-[#F7F5F0]">
                      {voice.label} ({voice.id}) · {voice.meta}
                    </option>
                  ))}
                </select>
              </ControlRow>
            ),
          },
        ]
      : []),
    {
      id: "speech-rate",
      tab: "speech",
      searchText: `${t1("voiceSpeechRate")} ${t1("voiceSpeechRateHint")} ${t1("testVoice")} speed rate kokoro neural`,
      render: () => {
        const langSupported = isKokoroSupported(state.profile.lang);
        const statusTone = !langSupported ? "fallback"
          : ttsSnap.status === "error" ? "error"
            : ttsSnap.status === "loading" ? "loading"
              : ttsSnap.status === "ready" ? "ready"
                : "idle";
        const statusLabel = !langSupported ? t1("ttsStatusFallback")
          : ttsSnap.status === "loading" ? "Loading voice…"
            : ttsSnap.isGenerating ? "Speaking…"
              : ttsSnap.status === "ready" ? "Voice Model · Ready"
                : ttsSnap.status === "error" ? "Voice Model · Unavailable"
                  : "Voice Model · Standby";
        return (
          <ControlRow title={t1("voiceSpeechRate")} desc={t1("voiceSpeechRateHint")} stackOnNarrow>
            <div className="rounded-xl border border-[#253037] bg-[#151C20] p-4">
              {/* Understated Voice Model Status Row */}
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 pb-1">
                <span
                  data-testid="tts-engine-status"
                  role="status"
                  aria-live="polite"
                  className={cn(
                    "font-sans text-xs font-medium tracking-normal",
                    statusTone === "error" ? "text-rose-300"
                      : statusTone === "ready" ? "text-match-ink"
                        : statusTone === "loading" ? "text-[#E5C07B]"
                          : "text-[#8FA8B8]",
                  )}
                >
                  {statusLabel}
                </span>
                {!langSupported ? (
                  <span className="text-[11px] text-[#8FA8B8]">{t1("ttsFallbackNote")}</span>
                ) : (
                  statusTone === "error" && (
                    <button
                      type="button"
                      onClick={() => preloadKokoro()}
                      className="tap rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-[11px] font-medium text-rose-200 transition-colors hover:bg-rose-500/20"
                    >
                      {t1("ttsRetryLoad")}
                    </button>
                  )
                )}
              </div>

              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-sans text-xs font-medium tracking-normal text-[#8FA8B8] tabular-nums">
                    0.75× – 1.50×
                  </span>
                  <span
                    data-testid="speech-rate-readout"
                    className="font-sans text-xs font-semibold tabular-nums text-[#E5C07B]"
                  >
                    {state.speechRate.toFixed(2)}×
                  </span>
                </div>
                <button
                  type="button"
                  disabled={testingVoice}
                  onClick={() => {
                    setVoiceUnavailable(false);
                    setTestingVoice(true);
                    void speakText(t1("testVoiceSample"), {
                      lang: state.profile.lang,
                      voice: state.kokoroVoice,
                      speed: state.speechRate,
                    })
                      .then((res) => {
                        setVoiceUnavailable(!res.ok && !isKokoroSupported(state.profile.lang));
                      })
                      .finally(() => setTestingVoice(false));
                  }}
                  className="tap inline-flex shrink-0 items-center justify-center rounded-lg bg-[#E5C07B] px-4 py-2 text-sm font-semibold text-[#0E1316] whitespace-nowrap transition-colors hover:bg-[#ebd098] disabled:opacity-60"
                >
                  {t1("testVoice")}
                </button>
              </div>
              <StudioSlider
                id="speech-rate-range"
                label={t1("voiceSpeechRate")}
                value={state.speechRate}
                min={0.75}
                max={1.5}
                step={0.05}
                onChange={(val) => applyUpdate({ speechRate: val })}
              />
              <div className="mt-3.5 inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[#253037]/60 bg-[#0E1316] p-1">
                {RATE_PRESETS.map((rate) => {
                  const active = Math.abs(state.speechRate - rate) < 0.01;
                  return (
                    <button
                      key={rate}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyUpdate({ speechRate: rate })}
                      className={cn(
                        "rounded-md px-3 py-1 font-sans text-xs font-medium tabular-nums transition-colors",
                        active ? "bg-[#E5C07B]/15 text-[#E5C07B]"
                          : "text-[#8FA8B8] hover:text-[#F7F5F0]",
                      )}
                    >
                      {rate.toFixed(2)}×
                    </button>
                  );
                })}
              </div>
              {voiceUnavailable && (
                <p className="mt-2.5 text-xs text-adjust-ink" role="status">
                  {t1("speakUnsupported")}
                </p>
              )}
            </div>
          </ControlRow>
        );
      },
    },

    {
      id: "reset-local-data",
      tab: "gesture",
      searchText: `${t1("resetSectionTitle")} ${t1("resetSectionHint")} clear storage defaults calibration`,
      render: () => (
        <div className="-mx-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[#151C20]/60">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
            <div className="min-w-0 sm:max-w-md">
              <p className="font-sans text-[13px] font-medium text-[#8FA8B8]">
                {t1("resetSectionTitle")}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#8FA8B8]/75">
                {t1("resetSectionHint")}
              </p>
            </div>
            {confirmReset ? (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="tap rounded-lg border border-[#253037] bg-[#0E1316] px-3.5 py-2 text-xs font-medium text-[#8FA8B8] transition-colors hover:text-[#F7F5F0]"
                >
                  {t1("resetCancelButton")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAll();
                    setConfirmReset(false);
                    toast(t1("resetDone"));
                  }}
                  className="tap inline-flex items-center justify-center rounded-lg border border-[#EF4444]/60 bg-[#EF4444] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_24px_rgba(239,68,68,0.45)] transition-all hover:bg-[#dc2626]"
                >
                  {t1("resetConfirmButton")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="tap inline-flex shrink-0 items-center justify-center rounded-lg border border-[#EF4444]/40 bg-[#3B1219]/75 px-4 py-2 text-xs font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444] hover:text-white"
              >
                {t1("resetButton")}
              </button>
            )}
          </div>
        </div>
      ),
    },
  ];

  const normalizedQuery = query.trim().toLowerCase();
  const isFiltering = normalizedQuery.length > 0;

  const visibleRows = useMemo(() => {
    if (!isFiltering) return rows.filter((r) => r.tab === activeTab);
    return rows.filter((r) => r.searchText.toLowerCase().includes(normalizedQuery));
  }, [isFiltering, normalizedQuery, activeTab, rows]);

  const currentTabMeta = tabs.find((item) => item.id === activeTab) ?? tabs[0]!;

  return (
    <div className="mx-auto max-w-6xl py-1 sm:py-2">
      {/* Top Studio Header + Auto-Save Feedback */}
      <header className="mb-6 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-sans text-2xl font-semibold tracking-[-0.02em] text-[#F7F5F0]">
            {t1("modeSettings")}
          </h2>
          <p className="mt-1 text-sm text-[#8FA8B8]">{t1("settingsSub")}</p>
        </div>

        <p
          role="status"
          aria-live="polite"
          className={cn(
            "font-sans text-xs font-medium transition-colors duration-300",
            savedPulse ? "text-[#E5C07B]" : "text-[#8FA8B8]/80",
          )}
        >
          {t1("settingsSavedAuto")}
        </p>
      </header>

      {/* Top Appearance Section (very top of Settings, above Sign Language & tabs) */}
      <section
        aria-label={t1("appearanceTitle")}
        className="mb-6 flex flex-col gap-3 rounded-xl border border-[#253037] bg-[#151C20] px-4 py-3.5 sm:mb-7 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      >
        <div className="min-w-0">
          <p className="font-sans text-[14px] font-medium tracking-[-0.01em] text-[#F7F5F0]">
            {t1("appearanceTitle")}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-[#8FA8B8]">{t1("appearanceHint")}</p>
        </div>

        <div
          role="radiogroup"
          aria-label={t1("appearanceTitle")}
          className="inline-flex shrink-0 self-start rounded-lg border border-[#253037] bg-[#0E1316] p-1 sm:self-center"
        >
          {(
            [
              { id: "dark", label: t1("themeDark"), Icon: Moon },
              { id: "light", label: t1("themeLight"), Icon: Sun },
            ] as { id: ThemeMode; label: string; Icon: typeof Moon }[]
          ).map(({ id, label, Icon }) => {
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`theme-${id}-btn`}
                onClick={() => {
                  setTheme(id);
                  flashSaved();
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors",
                  active ? "bg-[#E5C07B] text-[#0E1316]" : "text-[#8FA8B8] hover:text-[#F7F5F0]",
                )}
              >
                <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-Column Studio Panel */}
      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        {/* Left Sidebar (240px on desktop, horizontal pill tabs on mobile) */}
        <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          {/* Compact Search Filter */}
          <div className="relative mb-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#8FA8B8]/70"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t1("settingsSearchPlaceholder")}
              aria-label={t1("settingsSearchPlaceholder")}
              className="h-9 w-full rounded-lg border border-[#253037] bg-[#151C20] pl-9 pr-8 text-xs text-[#F7F5F0] placeholder:text-[#8FA8B8]/65 transition-colors focus:border-[#E5C07B] focus:outline-hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t1("clearFilter")}
                className="absolute right-2 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-[#8FA8B8] hover:bg-[#253037] hover:text-[#F7F5F0]"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          {/* Category Tabs */}
          <nav
            aria-label={t1("modeSettings")}
            className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 max-md:flex-nowrap max-md:snap-x max-md:scroll-px-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = !isFiltering && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setActiveTab(tab.id);
                  }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "tap relative flex shrink-0 items-center gap-2.5 rounded-lg border px-3.5 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors max-md:min-h-11 max-md:snap-start max-md:px-4 max-md:py-2.5 lg:w-full lg:border-transparent lg:px-3 lg:py-2.5 lg:text-[13px]",
                    active ? "border-[#E5C07B]/50 bg-[#E5C07B]/12 text-[#F7F5F0] lg:bg-[#151C20] lg:shadow-[inset_2px_0_0_0_#E5C07B]"
                      : "border-[#253037] bg-[#151C20] text-[#8FA8B8] hover:border-[#8FA8B8]/40 hover:text-[#F7F5F0] lg:bg-transparent lg:hover:bg-[#151C20]/60",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4 shrink-0 transition-colors",
                      active ? "text-[#E5C07B]" : "text-[#8FA8B8]",
                    )}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Control Surface */}
        <section className="min-w-0">
          {!isFiltering ? (
            <div className="border-none bg-transparent p-0 shadow-none">
              <div className="mb-6">
                <h3 className="font-sans text-base font-semibold tracking-[-0.015em] text-[#F7F5F0]">
                  {currentTabMeta.label}
                </h3>
                <p className="mt-0.5 text-xs text-[#8FA8B8]">{currentTabMeta.desc}</p>
              </div>
              <div className="space-y-6">
                {visibleRows.map((row) => (
                  <div key={row.id}>{row.render()}</div>
                ))}
              </div>
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center border-none bg-transparent px-6 py-16 text-center shadow-none">
              <p className="text-sm font-medium text-[#F7F5F0]">{t1("noSettingsMatch")}</p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="tap mt-4 rounded-lg border border-[#E5C07B]/50 bg-[#E5C07B]/12 px-4 py-2 text-xs font-semibold text-[#E5C07B] transition-colors hover:bg-[#E5C07B] hover:text-[#0E1316]"
              >
                {t1("clearFilter")}
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {tabs.map((tab) => {
                const matched = visibleRows.filter((r) => r.tab === tab.id);
                if (matched.length === 0) return null;
                return (
                  <div key={tab.id} className="border-none bg-transparent p-0 shadow-none">
                    <div className="mb-4">
                      <h3 className="font-sans text-xs font-medium tracking-wide text-[#E5C07B]">
                        {tab.label}
                      </h3>
                    </div>
                    <div className="space-y-6">
                      {matched.map((row) => (
                        <div key={row.id}>{row.render()}</div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
