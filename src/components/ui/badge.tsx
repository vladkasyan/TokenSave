import * as React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "emerald" | "amber" | "red" | "zinc";
}

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  const variants: Record<NonNullable<BadgeProps["variant"]>, string> = {
    default: "border-zinc-700 bg-zinc-800/80 text-zinc-200",
    emerald: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
    amber: "border-amber-500/30 bg-amber-500/15 text-amber-300",
    red: "border-red-500/30 bg-red-500/15 text-red-300",
    zinc: "border-zinc-700/70 bg-zinc-900 text-zinc-400",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium",
        variants[variant],
        className
      )}
      {...props}
    />
  );
}
