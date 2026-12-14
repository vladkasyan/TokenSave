import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Zap } from "lucide-react";
import { TrustFooter } from "@/components/landing/TrustFooter";
import { PlaygroundClient } from "@/components/playground/PlaygroundClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Prompt Compression Playground — TokenSave",
  description:
    "Test prompt compression strategies interactively, inspect removed tokens, calculate USD savings, and test live proxy telemetry without signing up.",
};

export default function PlaygroundPage() {
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-zinc-950 text-zinc-100 bg-grid-pattern">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2 text-base font-bold text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">
                <Zap className="h-4 w-4" />
              </span>
              TokenSave
            </Link>
            <Badge variant="emerald" className="hidden sm:inline-flex">
              Playground
            </Badge>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Link href="/">
              <Button variant="ghost" size="sm" className="px-2 sm:px-3">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Home</span>
              </Button>
            </Link>
            <Link href="/docs">
              <Button variant="ghost" size="sm" className="px-2 sm:px-3">
                <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
                Docs
              </Button>
            </Link>
            <Link href="/dashboard">
              <Button size="sm" className="px-2.5 sm:px-3">
                <span className="sm:hidden">Dashboard</span>
                <span className="hidden sm:inline">Open Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 py-8 sm:px-6 sm:py-10">
        <PlaygroundClient />
      </main>

      <TrustFooter />
    </div>
  );
}
