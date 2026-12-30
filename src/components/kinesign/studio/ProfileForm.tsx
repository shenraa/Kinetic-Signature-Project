import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { SUPPORTED_LANGUAGES } from "@/lib/kinesign/i18n/i18n";
import { useApp } from "@/lib/kinesign/store";
import { DEFAULT_PINS, type Hand, type LangPref, type Profile } from "@/lib/kinesign/types";

import { btn } from "@/components/kinesign/studio/StudioPrimitives";

function Choice<T extends string | number>({
  value,
  current,
  onPick,
  children,
}: {
  value: T;
  current: T;
  onPick: (v: T) => void;
  children: ReactNode;
}) {
  const on = value === current;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={() => onPick(value)}
      className={cn(
        "tap flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-left text-sm font-medium",
        on ? "border-primary bg-accent text-accent-foreground"
          : "border-border bg-card text-foreground hover:border-[#E5C07B]/40",
      )}
    >
      <span>{children}</span>
      {on && <Check className="size-4 shrink-0" />}
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-foreground">{label}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

/** Profile setup: shown on first visit and again inside the settings drawer. */
export function ProfileForm({
  submitLabel,
  onDone,
  extra,
}: {
  submitLabel: string;
  onDone: () => void;
  extra?: ReactNode;
}) {
  const { state, saveProfile, t, t1 } = useApp();
  const [profile, setProfile] = useState<Profile>(state.profile);
  const [pins, setPins] = useState<string[]>(() => {
    const current = state.signs.filter((s) => s.pinned).map((s) => s.id);
    return current.length ? current : DEFAULT_PINS;
  });
  const set = (patch: Partial<Profile>) => setProfile((p) => ({ ...p, ...patch }));
  const togglePin = (id: string) =>
    setPins((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        saveProfile({ ...profile, nickname: profile.nickname.trim() }, pins);
        onDone();
      }}
    >
      <Field label={t("nickname")}>
        <input
          value={profile.nickname}
          onChange={(e) => set({ nickname: e.target.value.slice(0, 40) })}
          placeholder={t1("nicknameHint")}
          aria-label={t("nickname")}
          className="h-12 w-full rounded-xl border border-input bg-card px-4 text-base placeholder:text-muted-foreground/70 focus:border-primary focus:outline-hidden"
        />
      </Field>
      <Field label={t1("language")}>
        <select
          aria-label={t1("language")}
          value={profile.lang}
          onChange={(e) => {
            const nextLang = e.target.value as LangPref;
            set({
              lang: nextLang,
              showEnSubtitle: nextLang === "en" ? false : Boolean(profile.showEnSubtitle),
            });
          }}
          className="h-12 w-full cursor-pointer rounded-xl border border-input bg-card px-4 text-sm font-medium text-foreground focus:border-primary focus:outline-hidden"
        >
          {SUPPORTED_LANGUAGES.map((item) => (
            <option key={item.code} value={item.code} className="bg-card text-foreground">
              {item.code === "en" ? item.label : `${item.nativeLabel} - ${item.label}`}
            </option>
          ))}
        </select>
        {profile.lang !== "en" && (
          <label className="mt-2 flex cursor-pointer items-center gap-2.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={Boolean(profile.showEnSubtitle)}
              onChange={(e) => set({ showEnSubtitle: e.target.checked })}
              className="size-4 accent-[#E5C07B]"
            />
            <span>{t1("showEnSubtitleLabel")}</span>
          </label>
        )}
      </Field>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label={t("hand")}>
          <div role="radiogroup" aria-label={t("hand")} className="grid gap-2">
            {(["right", "left"] as Hand[]).map((v) => (
              <Choice key={v} value={v} current={profile.hand} onPick={(hand) => set({ hand })}>
                {t(v === "right" ? "handRight" : "handLeft")}
              </Choice>
            ))}
          </div>
        </Field>
        <Field label={t("goal")}>
          <div role="radiogroup" aria-label={t("goal")} className="grid gap-2">
            {([3, 5] as const).map((v) => (
              <Choice key={v} value={v} current={profile.goal} onPick={(goal) => set({ goal })}>
                {t(v === 3 ? "goal3" : "goal5")}
              </Choice>
            ))}
          </div>
        </Field>
      </div>
      <Field label={t("pins")} hint={t("pinsHint")}>
        <div className="flex flex-wrap gap-2">
          {state.signs.map((s) => {
            const on = pins.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => togglePin(s.id)}
                className={cn(
                  "tap rounded-full border px-3.5 py-2 text-xs font-semibold tracking-wide",
                  on ? "border-primary bg-accent text-accent-foreground"
                    : "border-border bg-card text-foreground hover:border-foreground/25",
                )}
              >
                {s.id.replace(/_/g, " ")}
              </button>
            );
          })}
        </div>
      </Field>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button type="submit" className={btn.primary}>
          {submitLabel}
        </button>
        {extra}
      </div>
    </form>
  );
}
