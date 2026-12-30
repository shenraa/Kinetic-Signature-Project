import { isKokoroSupported, preloadKokoro } from "@/lib/kinesign/engine/ttsEngine";
import { useEffect, useState } from "react";

import { getSignMotion, signLabel } from "@/lib/kinesign/i18n/i18n";
import { AppProvider, useApp } from "@/lib/kinesign/store";
import { TrackerProvider } from "@/lib/kinesign/ai/tracker";

import { AboutView } from "@/components/kinesign/views/AboutView";
import { PoweredByStack } from "@/components/kinesign/studio/StudioPrimitives";
import { DictionaryView } from "@/components/kinesign/views/DictionaryView";
import { Header } from "@/components/kinesign/studio/Header";
import { MediaImageView } from "@/components/kinesign/views/MediaImageView";
import { MediaVideoView } from "@/components/kinesign/views/MediaVideoView";
import { QuickSpeak } from "@/components/kinesign/views/QuickSpeak";
import { SettingsDrawer } from "@/components/kinesign/studio/SettingsDrawer";
import { SignToSay } from "@/components/kinesign/views/SignToSay";
import { StudioLauncher } from "@/components/kinesign/views/StudioLauncher";
import { StudioSettingsView } from "@/components/kinesign/views/StudioSettingsView";

function PrintReview() {
  const { state, t, lang, showEnSubtitle, sign } = useApp();
  const [dateLabel, setDateLabel] = useState("");
  useEffect(() => {
    setDateLabel(new Date().toLocaleDateString());
    
  }, []);
  return (
    <div className="hidden print:block">
      <h1 className="text-2xl font-bold">KineSign Studio - {t("review")}</h1>
      <p className="mt-1 text-sm">
        {state.profile.nickname ? `${state.profile.nickname} · ` : ""}
        {dateLabel}
      </p>
      <p className="mt-3 text-sm">{t("reviewIntro")}</p>
      <ul className="mt-6 space-y-5">
        {state.review.map((id) => {
          const s = sign(id);
          return (
            <li
              key={id}
              className="flex items-start gap-4 break-inside-avoid border-b border-border pb-4"
            >
              <span className="mt-1 inline-block size-5 shrink-0 rounded-sm border-2 border-foreground" />
              <div>
                <p className="text-lg font-bold tracking-wide">
                  {id.replace(/_/g, " ")}{" "}
                  {s && <span className="font-normal">- {signLabel(lang, s, showEnSubtitle)}</span>}
                </p>
                {s && <p className="text-sm">{getSignMotion(lang, s)}</p>}
                <p className="mt-2 text-sm">
                  Mentor notes: ______________________________________________
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-8 text-xs">{t("footer")}</p>
    </div>
  );
}

function Shell() {
  const { state, screen, t1 } = useApp();

  return (
    <TrackerProvider hand={state.profile.hand} cameraDeviceId={state.cameraDeviceId}>
      <div className="min-h-[100dvh] bg-[#0E1316] text-[#F7F5F0] print:hidden">
        {screen === "menu" ? (
          <StudioLauncher />
        ) : (
          <div
            className={
              screen === "live" || screen === "dictionary" ? "flex h-[100dvh] flex-col overflow-hidden bg-[#0E1316] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
                : "flex min-h-[100dvh] flex-col overflow-x-clip bg-[#0E1316] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            }
          >
            <Header />
            <main
              className={
                screen === "live" || screen === "dictionary" ? "mx-auto flex w-full max-w-6xl flex-1 min-h-0 flex-col overflow-hidden"
                  : "mx-auto w-full max-w-6xl flex-1 px-6 py-8 max-md:px-4 max-md:py-5 sm:px-10 sm:py-10"
              }
            >
              <div
                key={screen}
                className={
                  screen === "live" || screen === "dictionary" ? "fade-up flex flex-1 min-h-0 flex-col overflow-hidden"
                    : "fade-up"
                }
              >
                {screen === "live" ? (
                  <SignToSay />
                ) : screen === "video" ? (
                  <MediaVideoView />
                ) : screen === "image" ? (
                  <MediaImageView />
                ) : screen === "phrases" ? (
                  <QuickSpeak />
                ) : screen === "dictionary" ? (
                  <DictionaryView />
                ) : screen === "settings" ? (
                  <StudioSettingsView />
                ) : (
                  <AboutView />
                )}
              </div>
            </main>
            {screen === "about" && (
              <footer className="border-t border-[#253037]/50">
                <div className="mx-auto flex w-full max-w-6xl flex-col justify-between gap-6 px-6 pb-8 pt-6 max-md:px-4 max-md:pb-6 sm:flex-row sm:items-end sm:px-10">
                  <PoweredByStack label={t1("poweredByLabel")} />
                  <p className="shrink-0 font-sans text-xs sm:text-[13px] font-medium leading-relaxed text-[#8FA8B8]/80 sm:text-right">
                    {t1("studioFooter")}
                  </p>
                </div>
              </footer>
            )}
          </div>
        )}
        <SettingsDrawer />
      </div>
      <PrintReview />
    </TrackerProvider>
  );
}

export function KineSignApp() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
