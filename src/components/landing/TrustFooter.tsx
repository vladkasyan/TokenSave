import Link from "next/link";
import { Zap } from "lucide-react";

export function TrustFooter() {
  return (
    <footer className="border-t border-zinc-900 bg-zinc-950/95 py-8 text-xs text-zinc-400">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
        <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:gap-3 sm:text-left">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-2 font-semibold text-zinc-100 hover:text-white transition-colors"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">
              <Zap className="h-3.5 w-3.5" />
            </span>
            TokenSave
          </Link>
          <span className="hidden text-zinc-700 sm:inline">|</span>
          <span className="font-mono text-[11px] text-zinc-500">
            Zero-storage prompt privacy · Built for LLM engineers
          </span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center justify-center gap-5 text-xs text-zinc-400"
        >
          <Link href="/playground" className="hover:text-white transition-colors">
            Playground
          </Link>
          <Link href="/docs" className="hover:text-white transition-colors">
            Docs
          </Link>
          <Link href="/dashboard" className="hover:text-white transition-colors">
            Dashboard
          </Link>
          <Link href="/login" className="hover:text-white transition-colors">
            Sign In
          </Link>
        </nav>
      </div>
    </footer>
  );
}
