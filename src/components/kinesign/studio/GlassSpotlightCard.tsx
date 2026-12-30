import { useRef, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";

interface GlassSpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

/**
 * Frosted petroleum-glass card with a cursor-tracking radial champagne gold spotlight
 * and masked edge-highlight glow (Fluent Reveal / Linear style).
 */
export function GlassSpotlightCard({
  children,
  className,
  onMouseMove,
  ...rest
}: GlassSpotlightCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
      el.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
    }
    onMouseMove?.(e);
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      className={cn(
        "group relative overflow-hidden rounded-[6px] border border-[#253037] bg-[#151C20] transition-colors duration-200",
        "hover:border-[#E5C07B]/60 hover:bg-[#1A2328]",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
