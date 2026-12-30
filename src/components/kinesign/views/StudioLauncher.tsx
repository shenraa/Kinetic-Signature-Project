import {
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Info,
  Settings,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import type { StringKey } from "@/lib/kinesign/i18n/i18n";
import { useApp, useTheme, type Screen } from "@/lib/kinesign/store";

import { KineLogoMark } from "@/components/kinesign/studio/StudioPrimitives";
import { GlassSpotlightCard } from "@/components/kinesign/studio/GlassSpotlightCard";
import { preloadXbotScene } from "@/components/kinesign/stage/SignMotionPlayer";

interface BentoTile {
  id: Exclude<Screen, "menu" | "live" | "video" | "image">;
  labelKey: StringKey;
  icon: LucideIcon;
}

interface HeroMode {
  id: "live" | "video" | "image";
  labelKey: StringKey;
  subKey: StringKey;
  icon: LucideIcon;
}

const HERO_MODES: HeroMode[] = [
  { id: "live", labelKey: "modeLive", subKey: "liveCameraSub", icon: Camera },
  { id: "video", labelKey: "modeVideo", subKey: "uploadVideoSub", icon: Film },
  { id: "image", labelKey: "modeImage", subKey: "uploadImageSub", icon: ImageIcon },
];

const SECONDARY_TILES: BentoTile[] = [
  { id: "phrases", labelKey: "modePhrases", icon: Volume2 },
  { id: "dictionary", labelKey: "modeDictionary", icon: BookOpen },
  { id: "settings", labelKey: "modeSettings", icon: Settings },
  { id: "about", labelKey: "modeAbout", icon: Info },
];

export function StudioLauncher() {
  const { setScreen, setPendingMedia, t1 } = useApp();
  const { isLight } = useTheme();
  const [modeIndex, setModeIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchLastXRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);
  const swipeResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | null = null;
    let timerId: number | null = null;

    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(() => preloadXbotScene(), { timeout: 1200 });
    } else {
      timerId = window.setTimeout(() => preloadXbotScene(), 300);
    }

    return () => {
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      if (swipeResetTimerRef.current !== null) {
        window.clearTimeout(swipeResetTimerRef.current);
      }
    };
  }, []);

  const scheduleSwipeReset = () => {
    if (swipeResetTimerRef.current !== null) {
      window.clearTimeout(swipeResetTimerRef.current);
    }
    swipeResetTimerRef.current = window.setTimeout(() => {
      didSwipeRef.current = false;
      swipeResetTimerRef.current = null;
    }, 350);
  };

  const activeMode = HERO_MODES[modeIndex] ?? HERO_MODES[0]!;
  const ActiveIcon = activeMode.icon;

  const stepMode = (delta: 1 | -1) => {
    setDirection(delta);
    setModeIndex((cur) => (cur + delta + HERO_MODES.length) % HERO_MODES.length);
  };

  const selectMode = (idx: number) => {
    if (idx === modeIndex) return;
    setDirection(idx > modeIndex ? 1 : -1);
    setModeIndex(idx);
  };

  const launchActiveMode = () => {
    if (activeMode.id === "live") {
      setScreen("live");
    } else if (activeMode.id === "video") {
      videoInputRef.current?.click();
    } else {
      imageInputRef.current?.click();
    }
  };

  return (
    <div
      className="relative flex min-h-dvh w-full flex-col justify-between overflow-x-clip bg-gradient-to-b from-[#11171A] via-[#0E1316] to-[#0B0F12] px-4 py-5 text-[#F7F5F0] sm:px-8 sm:py-6"
      data-testid="studio-launcher"
    >
      {/* Explicit inline keyframes to guarantee smooth, restrained localized aurora drift */}
      <style>{`
        @keyframes ambientFloat {
          0% { transform: translate(0px, 0px) scale(0.90); opacity: 0.16; }
          50% { transform: translate(24px, -18px) scale(1.28); opacity: 0.36; }
          100% { transform: translate(-16px, 12px) scale(0.90); opacity: 0.16; }
        }
      `}</style>

      {/* Fixed dot matrix softly masked at the outer edges */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="studio-dot-grid absolute inset-0" />
      </div>

      <main className="relative z-10 mx-auto my-auto flex w-full max-w-2xl flex-col items-center py-2 sm:py-4">
        <div className="fade-up relative flex flex-col items-center gap-2 text-center">
          {/* Primary compact breathing Champagne-Jade orb centered directly behind logo badge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -z-10 -translate-x-1/2"
          >
            <div
              className="h-[300px] w-[300px] rounded-full blur-[85px]"
              style={{
                background: isLight ? "radial-gradient(circle, rgba(229,192,123,0.45) 0%, rgba(216,212,202,0.35) 72%, transparent 100%)"
                  : "radial-gradient(circle, #E5C07B 0%, #1E3A3A 72%, transparent 100%)",
                animation: "ambientFloat 8s ease-in-out infinite",
                willChange: "transform, opacity",
              }}
            />
          </div>
          <KineLogoMark className="-mb-2 h-28 w-28" />
          <h1 className="mx-auto text-center font-sans text-4xl leading-none tracking-[-0.025em] text-[#F7F5F0] sm:text-5xl">
            <span className="font-normal">Kine</span>
            <span className="font-bold">Sign</span>
          </h1>
          <p className="mx-auto pl-[0.28em] text-center font-sans text-[0.75rem] font-medium uppercase leading-none tracking-[0.28em] text-[#E5C07B]">
            {t1("studioSub")}
          </p>
          <p className="mt-1 max-w-md font-sans text-[13px] font-normal tracking-[-0.005em] text-[#8FA8B8]">
            {t1("launcherLead")}
          </p>
        </div>

        <section
          aria-label={t1("selectMode")}
          className="fade-up relative mt-8 w-full max-md:mt-6 sm:mt-10"
        >
          {/* Secondary compact deep jade orb tucked subtly near the upper-left edge of the Bento container */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-20 -top-10 -z-10 h-[220px] w-[220px] rounded-full blur-[75px]"
            style={{
              backgroundColor: isLight ? "rgba(184, 134, 45, 0.14)" : "#1E3A3A",
              animation: "ambientFloat 10s ease-in-out infinite reverse",
              willChange: "transform, opacity",
            }}
          />
          <p className="mb-2.5 text-left font-sans text-xs font-medium tracking-wide text-[#8FA8B8]/85">
            {t1("selectMode")}
          </p>

          <div className="grid grid-cols-1 items-stretch gap-3 max-md:grid-cols-1 md:grid-cols-2 md:gap-3.5">
            {/* Left tall hero card: interactive input-mode carousel */}
            <GlassSpotlightCard
              className="flex min-h-[208px] touch-pan-y border-[#E5C07B]/55 max-md:min-h-[192px] sm:min-h-[228px]"
              data-testid="hero-carousel"
              onTouchStart={(e) => {
                if (swipeResetTimerRef.current !== null) {
                  window.clearTimeout(swipeResetTimerRef.current);
                  swipeResetTimerRef.current = null;
                }
                const x = e.touches[0]?.clientX ?? null;
                touchStartXRef.current = x;
                touchLastXRef.current = x;
                didSwipeRef.current = false;
              }}
              onTouchMove={(e) => {
                const x = e.touches[0]?.clientX ?? null;
                if (x === null || touchStartXRef.current === null) return;
                touchLastXRef.current = x;
                if (Math.abs(x - touchStartXRef.current) > 12) {
                  didSwipeRef.current = true;
                }
              }}
              onTouchEnd={(e) => {
                const startX = touchStartXRef.current;
                const endX = e.changedTouches[0]?.clientX ?? touchLastXRef.current;
                touchStartXRef.current = null;
                touchLastXRef.current = null;
                if (startX === null || endX === null) {
                  if (didSwipeRef.current) scheduleSwipeReset();
                  return;
                }
                const deltaX = endX - startX;
                if (deltaX < -40) {
                  didSwipeRef.current = true;
                  stepMode(1);
                } else if (deltaX > 40) {
                  didSwipeRef.current = true;
                  stepMode(-1);
                }
                if (didSwipeRef.current) scheduleSwipeReset();
              }}
              onTouchCancel={() => {
                touchStartXRef.current = null;
                touchLastXRef.current = null;
                didSwipeRef.current = false;
                if (swipeResetTimerRef.current !== null) {
                  window.clearTimeout(swipeResetTimerRef.current);
                  swipeResetTimerRef.current = null;
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  stepMode(-1);
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  stepMode(1);
                }
              }}
            >
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                className="sr-only"
                tabIndex={-1}
                aria-label={t1("chooseVideo")}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) {
                    setPendingMedia({ kind: "video", file });
                    setScreen("video");
                  }
                }}
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                className="sr-only"
                tabIndex={-1}
                aria-label={t1("chooseImage")}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) {
                    setPendingMedia({ kind: "image", file });
                    setScreen("image");
                  }
                }}
              />

              {/* Primary clickable area launching the active input mode */}
              <button
                type="button"
                onClick={() => {
                  if (didSwipeRef.current) {
                    didSwipeRef.current = false;
                    if (swipeResetTimerRef.current !== null) {
                      window.clearTimeout(swipeResetTimerRef.current);
                      swipeResetTimerRef.current = null;
                    }
                    return;
                  }
                  launchActiveMode();
                }}
                data-testid={`tile-${activeMode.id}`}
                className="relative z-10 flex w-full touch-pan-y flex-col items-center justify-center px-12 pb-10 pt-6 text-center transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E5C07B] max-md:min-h-[44px] max-md:px-6 sm:px-14 sm:pb-11 sm:pt-8"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeMode.id}
                    initial={{ opacity: 0, x: direction * 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: direction * -14 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col items-center"
                  >
                    <ActiveIcon
                      className="size-10 text-[#F7F5F0] transition-transform duration-150 group-hover:scale-105 sm:size-11"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span className="mt-4 font-sans text-lg font-semibold tracking-[-0.015em] text-[#F7F5F0]">
                      {t1(activeMode.labelKey)}
                    </span>
                    <span className="mt-1.5 max-w-[200px] font-sans text-[13px] font-normal leading-relaxed text-[#8FA8B8]">
                      {t1(activeMode.subKey)}
                    </span>
                  </motion.div>
                </AnimatePresence>
              </button>

              {/* Left / right carousel chevron buttons (desktop md+ only; mobile uses touch swipe) */}
              <button
                type="button"
                aria-label={t1("prevMode")}
                data-testid="carousel-prev"
                onClick={(e) => {
                  e.stopPropagation();
                  stepMode(-1);
                }}
                className="absolute left-2 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center border-0 bg-transparent p-0 text-[#F7F5F0]/70 transition-colors hover:text-[#E5C07B] focus-visible:outline-2 focus-visible:outline-[#E5C07B] md:flex"
              >
                <ChevronLeft className="size-7" strokeWidth={2} />
              </button>

              <button
                type="button"
                aria-label={t1("nextMode")}
                data-testid="carousel-next"
                onClick={(e) => {
                  e.stopPropagation();
                  stepMode(1);
                }}
                className="absolute right-2 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center border-0 bg-transparent p-0 text-[#F7F5F0]/70 transition-colors hover:text-[#E5C07B] focus-visible:outline-2 focus-visible:outline-[#E5C07B] md:flex"
              >
                <ChevronRight className="size-7" strokeWidth={2} />
              </button>

              {/* Indicator dots near bottom */}
              <div
                className="absolute inset-x-0 bottom-4 z-10 flex items-center justify-center gap-2"
                role="tablist"
                aria-label={t1("selectMode")}
              >
                {HERO_MODES.map((m, idx) => {
                  const active = idx === modeIndex;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-label={t1(m.labelKey)}
                      data-testid={`carousel-dot-${m.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        selectMode(idx);
                      }}
                      className={cn(
                        "h-1.5 rounded-full transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C07B]",
                        active ? "w-4 bg-[#E5C07B]" : "w-1.5 bg-[#37464F] hover:bg-[#4A5E6A]",
                      )}
                    />
                  );
                })}
              </div>
            </GlassSpotlightCard>

            {/* Right 2x2 Bento grid */}
            <div className="grid grid-cols-2 gap-3 md:gap-3.5">
              {SECONDARY_TILES.map((tile) => {
                const Icon = tile.icon;
                return (
                  <GlassSpotlightCard key={tile.id} className="flex min-h-[100px] sm:min-h-[108px]">
                    <button
                      type="button"
                      onClick={() => setScreen(tile.id)}
                      data-testid={`tile-${tile.id}`}
                      className={cn(
                        "relative z-10 flex w-full flex-col items-center justify-center gap-2.5 p-5 text-center transition-transform active:scale-[0.98] sm:p-6",
                        "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E5C07B]",
                      )}
                    >
                      <Icon
                        className="size-6 shrink-0 text-[#F7F5F0]/95 transition-transform duration-200 group-hover:scale-105"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="max-w-full truncate font-sans text-[14px] font-medium tracking-[-0.01em] text-[#F7F5F0] whitespace-nowrap">
                        {t1(tile.labelKey)}
                      </span>
                    </button>
                  </GlassSpotlightCard>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 flex flex-col items-center pt-4 text-center sm:pt-5">
        <p className="font-sans text-[0.6875rem] leading-relaxed text-[#8FA8B8]/70">
          {t1("studioFooter")}
        </p>
      </footer>
    </div>
  );
}
