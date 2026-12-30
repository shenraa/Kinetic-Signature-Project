import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/kinesign/store";
import type { Curls } from "@/lib/kinesign/types";

export const btn = {
  primary: "tap inline-flex h-11 items-center justify-center gap-2 rounded-[4px] bg-[#E5C07B] px-5 text-sm font-semibold text-[#0E1316] transition-colors hover:bg-[#E5C07B]/90 disabled:opacity-50",
  secondary: "tap inline-flex h-11 items-center justify-center gap-2 rounded-[4px] border border-[#253037] bg-[#141A1E] px-4 text-sm font-medium transition-colors hover:border-[#8FA8B8]/50 hover:bg-[#192126] disabled:opacity-50",
  ghost: "tap inline-flex h-10 items-center justify-center gap-2 rounded-[4px] px-3 text-sm font-medium text-[#8FA8B8] transition-colors hover:bg-white/5 hover:text-[#F7F5F0] disabled:opacity-50",
};

export function TipText({ lines, className }: { lines: [string, string | null] | readonly [string, string | null]; className?: string }) {
  return <div className={cn("space-y-0.5", className)}><p>{lines[0]}</p>{lines[1] && <p className="text-xs text-[#8FA8B8]">{lines[1]}</p>}</div>;
}

export function HoldRing({ progress, size = 32, className }: { progress: number; size?: number; className?: string }) {
  const r = (size - 2.5) / 2, c = 2 * Math.PI * r;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cn("-rotate-90 shrink-0", className)}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth={2.5} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E5C07B" strokeWidth={2.5} strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, progress)))} strokeLinecap="round" />
    </svg>
  );
}

export function HandGuide({ curls, target, className }: { curls?: Curls | null; target?: Curls | null; className?: string }) {
  const active = curls ?? target ?? [20, 20, 20, 20, 20];
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 110" className={cn("h-24 w-24 shrink-0 text-[#8FA8B8]", className)}>
      <rect x="34" y="54" width="52" height="38" rx="12" fill="none" stroke="currentColor" strokeWidth="2" />
      {[24, 40, 54, 68, 82].map((x, i) => <rect key={i} x={x} y={24} width="10" height={34} rx="5" fill={(active[i] ?? 20) < 65 ? "#E5C07B" : "transparent"} stroke="currentColor" strokeWidth="2" />)}
    </svg>
  );
}

export function KineLogoMark({ className }: { className?: string }) {
  const { isLight } = useTheme();
  return <img src="/favicon.svg?v=13" alt="KineSign Studio" draggable={false} style={{ filter: isLight ? "invert(1) brightness(0.85) contrast(1.25)" : undefined }} className={cn("select-none object-contain transition-[filter] duration-200", className)} />;
}

export function StudioLogo({ className }: { className?: string }) {
  return <div className={cn("inline-flex items-center gap-3", className)}><KineLogoMark className="h-10 w-10 shrink-0" /><div className="leading-none"><span className="block text-lg font-semibold tracking-tight">KineSign</span><span className="mt-0.5 block text-[10px] font-semibold tracking-[0.26em] text-[#E5C07B]">STUDIO</span></div></div>;
}

export function PoweredByStack({ className, label }: { className?: string; label?: string }) {
  return (
    <div className={cn("flex flex-col items-start gap-3", className)}>
      {label && (
        <span className="font-sans text-[11px] font-semibold tracking-[0.2em] text-[#8FA8B8]/65 uppercase">
          {label}
        </span>
      )}
      <div className="flex flex-col gap-2.5 text-xs sm:text-[13px] font-medium text-[#8FA8B8]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:gap-x-8">
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 text-[#E5C07B]" aria-hidden="true">
              <path d="M18.2 7.4A7.5 7.5 0 1 0 19.5 12H13" />
              <path d="M12 2.2v2.3M12 19.5v2.3M2.2 12h2.3M5.1 5.1l1.6 1.6M5.1 18.9l1.6-1.6M17.3 17.3l1.6 1.6M17.3 6.7l1.6-1.6" />
            </svg>
            <span>Galileo Runtime</span>
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap sm:ml-2">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 text-[#E5C07B]" aria-hidden="true">
              <circle cx="12" cy="12" r="7.5" />
              <path d="M12 2.2v2.1M12 19.7v2.1M2.2 12h2.1M19.7 12h2.1M5.1 5.1l1.5 1.5M17.4 17.4l1.5 1.5M18.9 5.1l-1.5 1.5M6.6 17.4l-1.5 1.5" />
              <path d="M9.5 15.5v-7h3.3a2.2 2.2 0 0 1 0 4.4H9.5m3.1 0 2.4 2.6" />
            </svg>
            <span>Rust (Tauri v2)</span>
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" className="size-4 shrink-0 text-[#E5C07B]" aria-hidden="true">
              <path d="M4 3.5 20.5 8.2 8.8 20.5 4 3.5Z" />
              <path d="M12.2 5.8 6.4 12l8.2 2.3-2.4-8.5Z" />
              <path d="M9.3 8.9 13.4 10.1 10.5 13.2 9.3 8.9Z" />
            </svg>
            <span>Three.js WebGL</span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-7 gap-y-2 sm:pl-8 sm:gap-x-9">
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 text-[#E5C07B]" aria-hidden="true">
              <circle cx="8" cy="12" r="2.2" fill="currentColor" stroke="none" />
              <path d="M12.5 8.5a5 5 0 0 1 0 7" />
              <path d="M16 5.5a9.2 9.2 0 0 1 0 13" />
              <path d="M4.8 9.2a4.5 4.5 0 0 0 0 5.6" />
            </svg>
            <span>Galileo Speech</span>
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap sm:ml-2">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 text-[#E5C07B]" aria-hidden="true">
              <path d="M7.5 10.5C8.5 7.5 11.2 6.8 13.5 8.5c2 1.5 3.8 1.5 5-.5-1 3-3.7 3.7-6 2-2-1.5-3.8-1.5-5 .5Z" />
              <path d="M4.5 15.5c1-3 3.7-3.7 6-2 2 1.5 3.8 1.5 5-.5-1 3-3.7 3.7-6 2-2-1.5-3.8-1.5-5 .5Z" />
            </svg>
            <span>Tailwind CSS v4</span>
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap sm:ml-2">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" className="size-4 shrink-0 text-[#E5C07B]" aria-hidden="true">
              <circle cx="12" cy="12" r="2" />
              <ellipse cx="12" cy="12" rx="9" ry="3.8" />
              <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)" />
              <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(120 12 12)" />
            </svg>
            <span>React &amp; TanStack Start</span>
          </span>
        </div>
      </div>
    </div>
  );
}


export function Card({ children, className }: { children?: ReactNode; className?: string }) { return <div className={cn("rounded-[8px] border border-[#253037] bg-[#141A1E] p-5", className)}>{children}</div>; }

