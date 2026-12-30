import { ChevronLeft } from "lucide-react";

import { useApp } from "@/lib/kinesign/store";

export function Header() {
  const { setScreen } = useApp();

  return (
    <div className="pointer-events-none fixed top-3.5 left-4 z-40 flex items-center gap-2 sm:top-4 sm:left-6">
      <button
        type="button"
        onClick={() => setScreen("menu")}
        data-testid="back-to-menu"
        aria-label="Back to Menu"
        title="Back to Menu"
        className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center bg-transparent text-[#F7F5F0] transition-all hover:-translate-x-0.5 hover:text-[#E5C07B] active:scale-95"
      >
        <ChevronLeft className="h-7 w-7" strokeWidth={2.4} aria-hidden="true" />
      </button>
    </div>
  );
}
