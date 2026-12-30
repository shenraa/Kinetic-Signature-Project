import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { FINGERS } from "@/lib/kinesign/engine/hand";
import { signLabel } from "@/lib/kinesign/i18n/i18n";
import { defaultSentences, defaultSigns, parseSentences, parseSigns } from "@/lib/kinesign/engine/pack";
import { askOllama, requestedSignsText } from "@/lib/kinesign/engine/phrase";
import { downloadText, useApp, type DrawerSection } from "@/lib/kinesign/store";
import { useLiveCurls } from "@/lib/kinesign/ai/tracker";
import type { Curls } from "@/lib/kinesign/types";

import { btn } from "@/components/kinesign/studio/StudioPrimitives";
import { CameraStage } from "@/components/kinesign/stage/CameraStage";
import { ProfileForm } from "@/components/kinesign/studio/ProfileForm";

const field =
  "h-12 w-full rounded-xl border border-input bg-card px-4 text-base placeholder:text-muted-foreground/70 focus:border-primary focus:outline-hidden";

function ReviewList() {
  const { state, t, lang, showEnSubtitle, sign, update } = useApp();
  if (state.review.length === 0)
    return <p className="text-sm leading-relaxed text-muted-foreground">{t("reviewEmpty")}</p>;
  const toggle = (id: string) =>
    update({
      reviewChecked: state.reviewChecked.includes(id) ? state.reviewChecked.filter((x) => x !== id)
        : [...state.reviewChecked, id],
    });
  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-muted-foreground">{t("reviewIntro")}</p>
      <ul className="space-y-2">
        {state.review.map((id) => {
          const s = sign(id);
          const checked = state.reviewChecked.includes(id);
          return (
            <li
              key={id}
              className="flex items-center gap-1 rounded-xl border border-border bg-card pl-4"
            >
              <label className="flex min-h-12 flex-1 cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(id)}
                  className="size-5 accent-(--primary)"
                />
                <span className={cn("text-sm", checked && "text-muted-foreground line-through")}>
                  <span className="font-bold tracking-wide">{id.replace(/_/g, " ")}</span>
                  {s && (
                    <span className="ml-2 text-muted-foreground">
                      {signLabel(lang, s, showEnSubtitle)}
                    </span>
                  )}
                </span>
              </label>
              <button
                type="button"
                aria-label={`${t("removeFromReview")}: ${id}`}
                onClick={() =>
                  update({
                    review: state.review.filter((x) => x !== id),
                    reviewChecked: state.reviewChecked.filter((x) => x !== id),
                  })
                }
                className="tap inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className={btn.ghost} onClick={() => window.print()}>
        {t("print")}
      </button>
    </div>
  );
}

function Calibrate() {
  const { state, t, lang, showEnSubtitle, calibrate } = useApp();
  const { curls } = useLiveCurls();
  const [id, setId] = useState(state.signs[0]?.id ?? "");
  const [reviewer, setReviewer] = useState("");
  const [note, setNote] = useState<"ok" | "hand" | null>(null);
  const current = state.signs.find((s) => s.id === id);
  const json = JSON.stringify(state.signs, null, 2);

  const record = () => {
    if (!curls || !current) {
      setNote("hand");
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const handed =
      state.profile.hand === "both" ? "both hands"
        : state.profile.hand === "left" ? "left hand"
          : "right hand";
    const by = reviewer.trim() ? `Recorded with ${reviewer.trim()} on ${date} (${handed})`
      : `Self-recorded on ${date} (${handed}) - not yet checked by a Deaf reviewer`;
    calibrate(current.id, [...curls] as Curls, by);
    setNote("ok");
  };

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-muted-foreground">{t("calibrateIntro")}</p>
      <div className="space-y-2">
        <label className="text-sm font-semibold" id="calibrate-sign-label">
          {t("chooseSign")}
        </label>
        <Select
          value={id}
          onValueChange={(v) => {
            setId(v);
            setNote(null);
          }}
        >
          <SelectTrigger
            aria-labelledby="calibrate-sign-label"
            className="h-12 rounded-xl bg-card text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {state.signs.map((s) => (
              <SelectItem key={s.id} value={s.id} className="min-h-11">
                {s.id.replace(/_/g, " ")} - {signLabel(lang, s, showEnSubtitle)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <CameraStage target={current?.fingerCurls ?? null} />
      <ul className="grid grid-cols-5 gap-1.5">
        {FINGERS.map((f, i) => (
          <li key={f} className="rounded-xl border border-border bg-card px-1 py-2 text-center">
            <span className="block truncate text-[0.6875rem] capitalize text-muted-foreground">
              {f}
            </span>
            <span className="block text-sm font-bold tabular-nums">
              {curls ? `${curls[i]}°` : "–"}
            </span>
            <span className="block text-[0.6875rem] tabular-nums text-muted-foreground">
              {current ? `${current.fingerCurls[i]}°` : ""}
            </span>
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        <label htmlFor="reviewer" className="text-sm font-semibold">
          {t("reviewerName")}
        </label>
        <input
          id="reviewer"
          value={reviewer}
          onChange={(e) => setReviewer(e.target.value.slice(0, 60))}
          className={field}
        />
      </div>
      <button type="button" className={btn.primary} onClick={record}>
        {t("record")}
      </button>
      {note && (
        <p
          className={cn("text-sm", note === "ok" ? "text-match" : "text-adjust-ink")}
          role="status"
        >
          {note === "ok" ? `${t("recorded")}: ${current?.verifiedBy ?? ""}` : t("needHand")}
        </p>
      )}
      {current && note !== "ok" && (
        <p className="text-xs text-muted-foreground">{current.verifiedBy}</p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <button
          type="button"
          className={btn.ghost}
          onClick={() => {
            void navigator.clipboard.writeText(json).then(
              () => toast(t("copied")),
              () => downloadText("signs.json", json, "application/json"),
            );
          }}
        >
          {t("copyJson")}
        </button>
        <button
          type="button"
          className={btn.ghost}
          onClick={() => downloadText("signs.json", json, "application/json")}
        >
          {t("downloadJson")}
        </button>
      </div>
    </div>
  );
}

function JsonEditor({
  label,
  value,
  onApply,
}: {
  label: string;
  value: string;
  onApply: (text: string) => boolean;
}) {
  const { t } = useApp();
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  useEffect(() => setText(value), [value]);
  return (
    <div className="space-y-2">
      <label className="text-sm font-semibold" htmlFor={`json-${label}`}>
        {label}
      </label>
      <textarea
        id={`json-${label}`}
        value={text}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          setBad(false);
        }}
        className="h-44 w-full rounded-xl border border-input bg-card p-3 font-mono text-xs leading-relaxed focus:border-primary focus:outline-hidden"
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          className={btn.ghost}
          disabled={text === value}
          onClick={() => {
            const ok = onApply(text);
            setBad(!ok);
            if (ok) toast(t("saved"));
          }}
        >
          {t("apply")}
        </button>
        {bad && (
          <span className="text-sm text-destructive" role="alert">
            {t("jsonBad")}
          </span>
        )}
      </div>
    </div>
  );
}

function Advanced() {
  const { state, t, update } = useApp();
  const [test, setTest] = useState<"idle" | "busy" | "ok" | "down">("idle");
  const tryParse = (text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <label htmlFor="ollama-url" className="text-sm font-semibold">
          {t("ollamaUrl")}
        </label>
        <input
          id="ollama-url"
          value={state.ollamaUrl}
          onChange={(e) => update({ ollamaUrl: e.target.value })}
          className={field}
          inputMode="url"
        />
        <label htmlFor="ollama-model" className="block pt-1 text-sm font-semibold">
          {t("ollamaModel")}
        </label>
        <input
          id="ollama-model"
          value={state.ollamaModel}
          onChange={(e) => update({ ollamaModel: e.target.value })}
          className={field}
        />
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            className={btn.ghost}
            disabled={test === "busy"}
            onClick={() => {
              setTest("busy");
              void askOllama(
                { url: state.ollamaUrl, model: state.ollamaModel },
                'Reply with JSON only: {"ok": true}',
                8000,
              ).then((r) => setTest(r ? "ok" : "down"));
            }}
          >
            {t("testOllama")}
          </button>
        </div>
        {(test === "ok" || test === "down") && (
          <p
            className={cn(
              "text-sm leading-relaxed",
              test === "ok" ? "text-match" : "text-adjust-ink",
            )}
            role="status"
          >
            {t(test === "ok" ? "ollamaOk" : "ollamaDown")}
          </p>
        )}
      </div>
      <JsonEditor
        label="signs.json"
        value={JSON.stringify(state.signs, null, 2)}
        onApply={(text) => {
          const signs = parseSigns(tryParse(text));
          if (!signs) return false;
          update({ signs });
          return true;
        }}
      />
      <JsonEditor
        label="sentences.json"
        value={JSON.stringify(state.sentences, null, 2)}
        onApply={(text) => {
          const sentences = parseSentences(tryParse(text));
          if (!sentences) return false;
          update({ sentences });
          return true;
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btn.ghost}
          onClick={() => update({ signs: defaultSigns(), sentences: defaultSentences() })}
        >
          {t("resetPack")}
        </button>
        <button
          type="button"
          className={btn.ghost}
          onClick={() => downloadText("requested_signs.txt", requestedSignsText(state.requested))}
        >
          requested_signs.txt
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        {state.requested.length} {t("requestedCount")}
      </p>
    </div>
  );
}

export function SettingsDrawer() {
  const { drawer, openDrawer, t } = useApp();
  const sections: { id: DrawerSection; title: string }[] = [
    { id: "profile", title: t("profile") },
    { id: "review", title: t("review") },
    { id: "calibrate", title: t("calibrate") },
    { id: "advanced", title: t("advanced") },
  ];
  return (
    <Sheet open={drawer !== null} onOpenChange={(open) => !open && openDrawer(null)}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto border-border bg-background p-5 sm:max-w-md sm:p-6 print:hidden"
      >
        <SheetHeader className="mb-2 text-left">
          <SheetTitle className="text-lg font-bold">{t("settings")}</SheetTitle>
          <SheetDescription className="sr-only">{t("profile")}</SheetDescription>
        </SheetHeader>
        <Accordion
          type="single"
          collapsible
          value={drawer ?? ""}
          onValueChange={(v) => v && openDrawer(v as DrawerSection)}
        >
          {sections.map((s) => (
            <AccordionItem key={s.id} value={s.id} className="border-border">
              <AccordionTrigger className="min-h-14 text-left text-base font-semibold hover:no-underline">
                {s.title}
              </AccordionTrigger>
              <AccordionContent className="px-0.5 pb-6">
                {drawer === s.id &&
                  (s.id === "profile" ? (
                    <ProfileForm submitLabel={t("save")} onDone={() => toast(t("saved"))} />
                  ) : s.id === "review" ? (
                    <ReviewList />
                  ) : s.id === "calibrate" ? (
                    <Calibrate />
                  ) : (
                    <Advanced />
                  ))}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </SheetContent>
    </Sheet>
  );
}
