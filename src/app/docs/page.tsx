import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  GlobeLock,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { DocsQuickstartTabs } from "@/components/docs/DocsQuickstartTabs";
import { TrustFooter } from "@/components/landing/TrustFooter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import pricingConfig from "@/config/model-pricing.json";

export const metadata: Metadata = {
  title: "Developer Documentation — TokenSave",
  description:
    "2-line SDK quickstart, request and response header reference, supported LLM pricing table, and zero-storage security architecture for TokenSave.",
};

const TOC_ITEMS = [
  { id: "quickstart", label: "Quickstart (2-Line Setup)" },
  { id: "request-headers", label: "Request Headers" },
  { id: "response-headers", label: "Response & Fail-Safes" },
  { id: "models-pricing", label: "Providers & Pricing" },
  { id: "security", label: "Security & Privacy" },
] as const;

const PROVIDER_LABELS: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  deepseek: "DeepSeek",
  openrouter: "OpenRouter",
};

function formatRate(usdPer1M: number): string {
  return `$${usdPer1M.toFixed(2)}`;
}

export default function DocsPage() {
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-zinc-950 text-zinc-100 bg-grid-pattern">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2 text-base font-bold text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">
                <Zap className="h-4 w-4" />
              </span>
              TokenSave
            </Link>
            <Badge variant="emerald">Docs</Badge>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Link href="/">
              <Button variant="ghost" size="sm" className="px-2 sm:px-3">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back to Home</span>
              </Button>
            </Link>
            <Link href="/playground">
              <Button variant="ghost" size="sm" className="px-2 sm:px-3">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                Playground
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

      {/* Mobile Section Jump-Bar */}
      <nav
        aria-label="Documentation sections"
        className="sticky top-[57px] z-30 border-b border-zinc-800/80 bg-zinc-950/95 backdrop-blur-md lg:hidden"
      >
        <div className="flex w-full max-w-full items-center gap-2 overflow-x-auto px-4 py-2.5 text-xs">
          {TOC_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="whitespace-nowrap rounded-md border border-zinc-800 bg-zinc-900/75 px-2.5 py-1 text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-white"
            >
              {item.label}
            </a>
          ))}
        </div>
      </nav>

      <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-10 px-4 py-10 sm:px-6 lg:flex-row lg:items-start lg:gap-12">
        {/* Desktop Sticky TOC Sidebar */}
        <aside className="hidden lg:sticky lg:top-24 lg:block lg:w-64 lg:shrink-0">
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
            <p className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
              On This Page
            </p>
            <nav aria-label="Table of contents" className="mt-3 space-y-1">
              {TOC_ITEMS.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="block rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-white"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="mt-5 border-t border-zinc-800 pt-4">
              <p className="text-xs font-medium text-zinc-200">
                Need a project key?
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                Generate a <code className="text-emerald-300">ts_live_...</code>{" "}
                key or test in the Demo Workspace without signing up.
              </p>
              <Link href="/dashboard" className="mt-3 block">
                <Button variant="secondary" size="sm" className="w-full">
                  Open Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        </aside>

        {/* Documentation Content */}
        <article className="w-full max-w-3xl min-w-0 flex-1 space-y-14 pb-8">
          {/* Intro */}
          <div className="space-y-4 border-b border-zinc-800/80 pb-8">
            <Badge variant="emerald">
              <Activity className="h-3 w-3 shrink-0" />
              OpenAI-Compatible Edge Proxy · /api/v1
            </Badge>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              TokenSave Developer Documentation
            </h1>
            <p className="text-sm leading-relaxed text-zinc-400 sm:text-base">
              Measure the exact tokens and USD saved by your prompt compression,
              RAG filtering, and AST pruning pipelines in production. Keep your
              existing OpenAI SDK, swap <code className="text-zinc-200">base_url</code>,
              and pass <code className="text-zinc-200">X-Baseline-Tokens</code>.
            </p>
            <div className="inline-flex max-w-full items-center gap-2 overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 font-mono text-xs text-zinc-300">
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                POST
              </span>
              <span className="whitespace-nowrap">/api/v1/chat/completions</span>
            </div>
          </div>

          {/* 1. Quickstart */}
          <section id="quickstart" className="scroll-mt-28 space-y-4">
            <div className="space-y-1.5">
              <h2 className="flex items-center gap-2 text-xl font-bold text-white sm:text-2xl">
                <Terminal className="h-5 w-5 shrink-0 text-emerald-400" />
                1. Quickstart (2-Line Drop-In Setup)
              </h2>
              <p className="text-sm leading-relaxed text-zinc-400">
                Point your SDK&apos;s base URL to TokenSave&apos;s{" "}
                <code className="text-zinc-200">/api/v1</code> endpoint and attach
                your unoptimized token count in{" "}
                <code className="text-zinc-200">X-Baseline-Tokens</code>. Streaming
                SSE and standard JSON responses pass through in real time while
                telemetry writes asynchronously after response flush.
              </p>
            </div>

            <DocsQuickstartTabs />
          </section>

          {/* 2. Request Headers Reference */}
          <section id="request-headers" className="scroll-mt-28 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-white sm:text-2xl">
                2. Request Headers Reference
              </h2>
              <p className="text-sm leading-relaxed text-zinc-400">
                Pass standard OpenAI chat completion payloads alongside these
                TokenSave headers to authenticate your project and record accurate
                baseline-to-optimized deltas.
              </p>
            </div>

            <div className="w-full max-w-full overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/60">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Header</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-zinc-300">
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-emerald-300">
                      Authorization: Bearer ts_live_...
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Badge variant="emerald">Required</Badge>
                    </td>
                    <td className="px-4 py-3.5 leading-relaxed text-zinc-400">
                      Workspace proxy API key identifying your project. Verified via
                      SHA-256 hash lookup.
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-zinc-200">
                      X-Provider-Key
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Badge variant="zinc">Optional (if in Vault)</Badge>
                    </td>
                    <td className="px-4 py-3.5 leading-relaxed text-zinc-400">
                      Upstream provider key (<code className="text-zinc-300">sk-...</code>,{" "}
                      <code className="text-zinc-300">sk-ant-...</code>). Omit if saved
                      encrypted inside Dashboard → API Keys &amp; Settings.
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-zinc-200">
                      X-Baseline-Tokens
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Badge variant="amber">Recommended</Badge>
                    </td>
                    <td className="px-4 py-3.5 leading-relaxed text-zinc-400">
                      Unoptimized integer token count prior to compression/pruning
                      (e.g. <code className="text-zinc-300">4200</code>). Also accepts
                      JSON body field <code className="text-zinc-300">original_tokens</code>.
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-zinc-200">
                      X-Optimization-Tag
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Badge variant="zinc">Optional</Badge>
                    </td>
                    <td className="px-4 py-3.5 leading-relaxed text-zinc-400">
                      Strategy label for A/B comparison on the dashboard (e.g.{" "}
                      <code className="text-zinc-300">llmlingua-v2</code>,{" "}
                      <code className="text-zinc-300">rag-prune</code>,{" "}
                      <code className="text-zinc-300">ast-trim</code>).
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Response Headers & Fail-Safe Behavior */}
          <section id="response-headers" className="scroll-mt-28 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-white sm:text-2xl">
                3. Response Headers &amp; Fail-Safe Behavior
              </h2>
              <p className="text-sm leading-relaxed text-zinc-400">
                Every non-streaming response (and stream initialization for SSE)
                includes real-time telemetry headers so your application can log or
                inspect savings inline.
              </p>
            </div>

            <div className="w-full max-w-full overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/60">
              <table className="w-full min-w-[580px] text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Response Header</th>
                    <th className="px-4 py-3 font-medium">Example Value</th>
                    <th className="px-4 py-3 font-medium">Meaning</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-zinc-300">
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-emerald-300">
                      X-TokenSave-Tokens-Saved
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-200">
                      2900
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      Input tokens saved (<code className="text-zinc-300">max(0, baseline - actual_prompt_tokens)</code>).
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-emerald-300">
                      X-TokenSave-USD-Saved
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-200">
                      0.007250
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      Estimated dollar savings computed from <code className="text-zinc-300">model-pricing.json</code> input rates.
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-emerald-300">
                      X-TokenSave-Compression-Ratio
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-200">
                      60.42
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      Percentage prompt reduction (<code className="text-zinc-300">tokens_saved / baseline_tokens * 100</code>).
                    </td>
                  </tr>
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-200">
                      X-TokenSave-Proxy-Overhead-Ms
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-200">
                      3
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      Edge routing latency in milliseconds prior to upstream dispatch.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Edge-Case Guarantees */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  Safe Baseline Parsing
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Missing, empty, negative, or non-numeric{" "}
                  <code className="text-zinc-300">X-Baseline-Tokens</code> values
                  never fail the request—they default safely to{" "}
                  <code className="text-zinc-300">0</code> tokens saved and clamp
                  negative deltas to zero.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  Transparent Error Pass-Through
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Upstream <code className="text-zinc-300">401</code>,{" "}
                  <code className="text-zinc-300">429</code>, or{" "}
                  <code className="text-zinc-300">500</code> responses pass through
                  with their exact status code and error JSON without recording
                  false savings.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Activity className="h-4 w-4 shrink-0 text-cyan-400" />
                  Soft-Cap Traffic Continuity
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Exceeding 10,000 monthly requests on the Free tier never blocks
                  production LLM traffic: requests continue proxying cleanly with{" "}
                  <code className="text-zinc-300">X-TokenSave-Warning</code>.
                </p>
              </div>
            </div>
          </section>

          {/* 4. Supported Providers & Pricing Table */}
          <section id="models-pricing" className="scroll-mt-28 space-y-4">
            <div className="space-y-1.5">
              <h2 className="flex items-center gap-2 text-xl font-bold text-white sm:text-2xl">
                <Cpu className="h-5 w-5 shrink-0 text-emerald-400" />
                4. Supported Providers &amp; Pricing Table
              </h2>
              <p className="text-sm leading-relaxed text-zinc-400">
                Loaded directly from{" "}
                <code className="text-zinc-200">src/config/model-pricing.json</code>{" "}
                (catalog updated {pricingConfig.updatedAt}). Versioned and
                OpenRouter-prefixed identifiers (such as{" "}
                <code className="text-zinc-300">gpt-4o-2024-11-20</code> or{" "}
                <code className="text-zinc-300">anthropic/claude-3.7-sonnet:beta</code>)
                match automatically; unlisted custom models safely fall back to{" "}
                <code className="text-zinc-300">$0.00</code>.
              </p>
            </div>

            <div className="w-full max-w-full overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/60">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-4 py-3 font-medium">API Identifier</th>
                    <th className="px-4 py-3 font-medium">Provider</th>
                    <th className="px-4 py-3 text-right font-medium">
                      Input / 1M Tokens
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Output / 1M Tokens
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-zinc-300">
                  {pricingConfig.models.map((entry) => (
                    <tr
                      key={entry.modelPattern}
                      className="hover:bg-zinc-900/80 transition-colors"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-white">
                        {entry.displayName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-emerald-300">
                        {entry.modelPattern}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <Badge variant="zinc">
                          {PROVIDER_LABELS[entry.provider] ?? entry.provider}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-zinc-200">
                        {formatRate(entry.inputCostPer1M)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-zinc-400">
                        {formatRate(entry.outputCostPer1M)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. Security & Zero-Storage Privacy */}
          <section id="security" className="scroll-mt-28 space-y-4">
            <div className="space-y-1.5">
              <h2 className="flex items-center gap-2 text-xl font-bold text-white sm:text-2xl">
                <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
                5. Security &amp; Zero-Storage Privacy
              </h2>
              <p className="text-sm leading-relaxed text-zinc-400">
                Built on a zero-trust architecture so enterprise prompt traffic
                and credentials stay protected end to end.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                  <KeyRound className="h-4 w-4 text-emerald-400" />
                  SHA-256 Proxy Key Hashing
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Raw <code className="text-zinc-200">ts_live_...</code> keys are
                  displayed only once on creation. TokenSave persists only a
                  SHA-256 digest and masked suffix preview, verifying incoming
                  Bearer tokens with timing-safe comparison.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                  <Lock className="h-4 w-4 text-emerald-400" />
                  AES-256-GCM Provider Key Vault
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Upstream LLM keys saved in Project Settings are encrypted at rest
                  with AES-256-GCM using your production{" "}
                  <code className="text-zinc-200">ENCRYPTION_KEY</code> (fail-closed
                  in production) and are never returned to the browser.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                  <GlobeLock className="h-4 w-4 text-cyan-400" />
                  HTTPS SSRF Domain Allowlisting
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Upstream forwarding enforces a strict HTTPS allowlist (
                  <code className="text-zinc-300">api.openai.com</code>,{" "}
                  <code className="text-zinc-300">api.anthropic.com</code>,{" "}
                  <code className="text-zinc-300">openrouter.ai</code>,{" "}
                  <code className="text-zinc-300">api.deepseek.com</code>,{" "}
                  <code className="text-zinc-300">
                    generativelanguage.googleapis.com
                  </code>
                  ) and blocks <code className="text-zinc-300">http://</code>,{" "}
                  <code className="text-zinc-300">localhost</code>, and private
                  RFC1918 IP ranges.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                  <Database className="h-4 w-4 text-cyan-400" />
                  Zero-Storage Prompt Privacy
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Raw <code className="text-zinc-200">messages</code> arrays,
                  system prompts, and model completions are never written to the
                  database or server error logs. Only numeric token counts, pricing,
                  latency, and optimization tags are stored.
                </p>
              </div>
            </div>
          </section>
        </article>
      </main>

      <TrustFooter />
    </div>
  );
}
