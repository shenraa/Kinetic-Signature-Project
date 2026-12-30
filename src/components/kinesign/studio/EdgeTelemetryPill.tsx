import { useEffect, useRef, useState } from "react";
import { ShieldCheck, Wifi, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EdgeTelemetryState {
  inferenceMs: number;
  memoryMb: number;
  backend: "WebGPU" | "WASM";
  activeLang: string;
}

const DEFAULT_TELEMETRY: EdgeTelemetryState = {
  inferenceMs: 4.2,
  memoryMb: 47.4,
  backend: "WebGPU",
  activeLang: "ASL_US",
};

let currentTelemetry: EdgeTelemetryState = { ...DEFAULT_TELEMETRY };
const telemetryListeners = new Set<(state: EdgeTelemetryState) => void>();

export function pushEdgeTelemetry(partial: Partial<EdgeTelemetryState>) {
  currentTelemetry = { ...currentTelemetry, ...partial };
  telemetryListeners.forEach((fn) => fn(currentTelemetry));
}

export function EdgeTelemetryPill({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncOnline = () => setIsOffline(!window.navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const statusLabel = isOffline ? "Offline" : "Local";

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Processing status: ${statusLabel}`}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1 font-sans text-xs font-medium transition-colors",
          open ? "bg-[#182126]/80 text-[#F7F5F0]" : "text-[#8FA8B8] hover:text-[#F7F5F0]",
        )}
      >
        <span
          className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: isOffline ? "#E5C07B" : "#10B981" }}
          aria-hidden="true"
        />
        <span>{statusLabel}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-[6px] border border-[#253037] bg-[#0F1518] p-3.5 font-sans text-xs shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-[#253037] pb-2">
            <span className="font-semibold text-[#F7F5F0]">On-Device Processing</span>
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium"
              style={{ color: isOffline ? "#E5C07B" : "#10B981" }}
            >
              {isOffline ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
              <span>{statusLabel}</span>
            </span>
          </div>

          <div className="mt-2.5 space-y-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[#8FA8B8]">Camera &amp; Voice</span>
              <span className="font-medium text-[#F7F5F0]">Zero cloud upload</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[#8FA8B8]">Models &amp; Voices</span>
              <span className="font-medium text-[#F7F5F0]">Cached locally</span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5 border-t border-[#253037] pt-2 text-[11px] text-[#8FA8B8]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: "#10B981" }} />
            <span>On-Device Processing · Zero cloud upload · Cached locally</span>
          </div>
        </div>
      )}
    </div>
  );
}
