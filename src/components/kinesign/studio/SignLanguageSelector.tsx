import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Globe, Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { kineSignClassifier } from "@/lib/kinesign/ai/gestureClassifier";
import { SIGN_LANGUAGES_151, type SignLangOption } from "@/lib/kinesign/i18n/signLanguages";

import { pushEdgeTelemetry } from "@/components/kinesign/studio/EdgeTelemetryPill";

export type { SignLangOption };

let cachedLangs: SignLangOption[] | null = null;
let didAttemptFetch = false;

function mergeLanguageMetadata(
  base: readonly SignLangOption[],
  incoming: unknown[],
): SignLangOption[] {
  const byCode = new Map<string, SignLangOption>();
  base.forEach((entry) => {
    byCode.set(entry.code.toUpperCase(), { ...entry });
  });

  incoming.forEach((item) => {
    if (typeof item === "string") {
      const code = item.toUpperCase();
      if (!byCode.has(code)) {
        byCode.set(code, { code, name: item.replace(/_/g, " ") });
      }
      return;
    }

    if (item && typeof item === "object" && "code" in item) {
      const obj = item as {
        code: string;
        name?: string;
        label?: string;
        region?: string;
        count?: number;
        signs?: number;
      };
      const code = String(obj.code).toUpperCase();
      const existing = byCode.get(code);
      const count =
        typeof obj.count === "number" ? obj.count
          : typeof obj.signs === "number" ? obj.signs
            : existing?.count;

      byCode.set(code, {
        code: existing?.code ?? obj.code,
        name: existing?.name ?? obj.name ?? obj.label ?? obj.code,
        region: existing?.region ?? obj.region,
        ...(typeof count === "number" ? { count } : {}),
      });
    }
  });

  const all = Array.from(byCode.values());
  const pinnedIdx = all.findIndex((l) => l.code.toUpperCase() === "ASL_US");
  if (pinnedIdx > 0) {
    const [pinned] = all.splice(pinnedIdx, 1);
    if (pinned) all.unshift(pinned);
  }
  return all;
}

export function SignLanguageSelector({
  value,
  onChange,
  compact = false,
  className,
}: {
  value: string;
  onChange: (code: string) => void;
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [allLangs, setAllLangs] = useState<SignLangOption[]>(
    () => cachedLangs ?? [...SIGN_LANGUAGES_151],
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (didAttemptFetch) return;
    didAttemptFetch = true;

    fetch("/ml/languages.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: unknown) => {
        if (!Array.isArray(data) || data.length === 0) return;
        const merged = mergeLanguageMetadata(SIGN_LANGUAGES_151, data);
        cachedLangs = merged;
        setAllLangs(merged);
      })
      .catch(() => {
      });
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const selectLang = (code: string) => {
    const norm = code.toUpperCase();
    kineSignClassifier.setActiveLanguage(norm);
    pushEdgeTelemetry({ activeLang: norm });
    onChange(code);
    setOpen(false);
    setSearch("");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allLangs;
    return allLangs.filter(
      (l) =>
        l.code.toLowerCase().includes(q) ||
        l.name.toLowerCase().includes(q) ||
        (l.region && l.region.toLowerCase().includes(q)),
    );
  }, [allLangs, search]);

  const currentObj = allLangs.find((l) => l.code.toUpperCase() === value.toUpperCase()) ?? {
    code: value,
    name: value,
  };

  return (
    <div ref={containerRef} className={cn("relative inline-flex", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#253037] bg-[#141A1E] px-3 py-1.5 text-xs font-medium text-[#F7F5F0] transition-colors hover:border-[#E5C07B]/50 focus:outline-hidden focus-visible:border-[#E5C07B]/70 focus-visible:outline-hidden"
      >
        <Globe className="size-3.5 shrink-0 text-[#E5C07B]" strokeWidth={1.75} />
        <span
          className={cn(
            "truncate font-sans text-xs font-medium text-[#F7F5F0]",
            compact ? "max-w-[140px]" : "max-w-[190px]",
          )}
        >
          {currentObj.name}
        </span>
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-[#8FA8B8] transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-[4px] border border-[#253037] bg-[#0E1316]/95 p-2 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-1.5 border-b border-[#253037] px-2 pb-1.5">
            <Search className="size-3.5 shrink-0 text-[#8FA8B8]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${allLangs.length} sign languages...`}
              autoFocus
              className="w-full bg-transparent text-xs text-[#F7F5F0] placeholder:text-[#8FA8B8]/60 focus:outline-hidden"
            />
          </div>

          <ul role="listbox" className="dictionary-scrollbar mt-1.5 max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <li className="px-2 py-3 text-center text-xs text-[#8FA8B8]">No language match</li>
            ) : (
              filtered.map((item) => {
                const selected = item.code.toUpperCase() === value.toUpperCase();
                return (
                  <li key={item.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => selectLang(item.code)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1.5 text-left text-xs transition-colors",
                        selected ? "bg-[#E5C07B]/15 text-[#E5C07B]"
                          : "text-[#F7F5F0] hover:bg-[#1A2328]",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate font-sans text-xs font-medium">
                        {item.name}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-sans text-xs text-[#8FA8B8]">{item.code}</span>
                        {selected && <Check className="size-3.5 shrink-0 text-[#E5C07B]" />}
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
