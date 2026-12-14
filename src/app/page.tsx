import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Shield,
  Terminal,
  Zap,
} from "lucide-react";
import { FaqSection } from "@/components/landing/FaqSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { SavingsCalculator } from "@/components/landing/SavingsCalculator";
import { TrustFooter } from "@/components/landing/TrustFooter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-zinc-950 text-zinc-100 bg-grid-pattern">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 text-base font-bold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">
              <Zap className="h-4 w-4" />
            </span>
            TokenSave
          </Link>

          <nav className="hidden items-center gap-6 text-sm text-zinc-400 md:flex">
            <a href="#calculator" className="hover:text-white transition-colors">
              ROI Calculator
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </a>
            <Link href="/playground" className="hover:text-white transition-colors">
              Playground
            </Link>
            <Link href="/docs" className="hover:text-white transition-colors">
              Docs
            </Link>
            <a href="#faq" className="hover:text-white transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
            <Link href="/playground" className="md:hidden">
              <Button variant="ghost" size="sm" className="px-2">
                Playground
              </Button>
            </Link>
            <Link href="/docs" className="md:hidden">
              <Button variant="ghost" size="sm" className="px-2">
                Docs
              </Button>
            </Link>
            <Link href="/login" className="hidden sm:inline-flex">
              <Button variant="ghost" size="sm" className="px-2 sm:px-3">
                Sign In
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

      <main className="w-full max-w-full overflow-x-hidden">
        {/* Hero */}
        <section className="relative w-full max-w-full overflow-hidden px-4 pb-16 pt-12 sm:px-6 sm:pt-24">
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[420px] w-full max-w-[720px] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-[120px]"
          />

          <div className="mx-auto w-full max-w-6xl min-w-0">
            <div className="grid w-full max-w-full min-w-0 grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-12">
              <div className="w-full max-w-full min-w-0">
                <Badge variant="emerald" className="max-w-full">
                  <Activity className="h-3 w-3 shrink-0" />
                  <span className="truncate">&lt;15ms Edge OpenAI-Compatible Proxy</span>
                </Badge>

                <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
                  Prove every dollar your{" "}
                  <span className="bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
                    prompt compression
                  </span>{" "}
                  saves in production.
                </h1>

                <p className="mt-5 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
                  You ship LLMLingua, RAG pruning, and context-trimming pipelines—but
                  your LLM invoice still looks opaque. Drop in TokenSave&apos;s
                  proxy URL, pass <code className="text-zinc-200">X-Baseline-Tokens</code>,
                  and watch exact tokens, USD, and compression ratios stream in
                  real time.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link href="/dashboard">
                    <Button size="lg">
                      Explore Live Demo Dashboard
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <a href="#calculator">
                    <Button variant="outline" size="lg">
                      Estimate Your Savings
                    </Button>
                  </a>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-6 border-t border-zinc-800/80 pt-6 font-mono text-xs text-zinc-400">
                  <div>
                    <span className="block text-base font-bold text-white">
                      2 lines
                    </span>
                    SDK integration
                  </div>
                  <div>
                    <span className="block text-base font-bold text-emerald-400">
                      0ms
                    </span>
                    blocking DB writes
                  </div>
                  <div>
                    <span className="block text-base font-bold text-white">
                      10,000
                    </span>
                    free reqs/month
                  </div>
                </div>
              </div>

              {/* Live 2-line Code Diff Preview */}
              <div className="w-full max-w-full min-w-0">
                <div className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/90 shadow-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/90 px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500/70" />
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500/70" />
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500/70" />
                      <span className="ml-1 truncate font-mono text-xs text-zinc-400">
                        rag_pipeline.py — 2-line drop-in diff
                      </span>
                    </div>
                    <Badge variant="emerald">OpenAI / Anthropic / OpenRouter</Badge>
                  </div>

                  <pre className="w-full max-w-full overflow-x-auto p-4 font-mono text-[11px] leading-relaxed sm:p-5 sm:text-xs">
                    <code>
                      <span className="text-zinc-500">
                        from openai import OpenAI{"\n\n"}
                      </span>
                      <span className="text-zinc-400">client = OpenAI({"\n"}</span>
                      <span className="block bg-red-500/10 px-2 text-red-300">
                        -   api_key=os.environ[&quot;OPENAI_API_KEY&quot;],
                      </span>
                      <span className="block bg-emerald-500/15 px-2 text-emerald-300">
                        +   base_url=&quot;https://your-app.dev/api/v1&quot;,
                      </span>
                      <span className="block bg-emerald-500/15 px-2 text-emerald-300">
                        +   api_key=&quot;ts_live_demo_9f8a7b6c5d4e3f2a1b0c&quot;,
                      </span>
                      <span className="text-zinc-400">){"\n\n"}</span>
                      <span className="text-zinc-300">
                        res = client.chat.completions.create({"\n"}
                      </span>
                      <span className="text-zinc-300">
                        {"    "}model=&quot;gpt-4o&quot;,{"\n"}
                      </span>
                      <span className="text-zinc-300">
                        {"    "}messages=[&#123;&quot;role&quot;: &quot;user&quot;, &quot;content&quot;: pruned_prompt&#125;],{"\n"}
                      </span>
                      <span className="block bg-emerald-500/15 px-2 text-emerald-300">
                        +   extra_headers=&#123;
                      </span>
                      <span className="block bg-emerald-500/15 px-2 text-emerald-300">
                        +       &quot;X-Baseline-Tokens&quot;: str(raw_tokens),
                      </span>
                      <span className="block bg-emerald-500/15 px-2 text-emerald-300">
                        +       &quot;X-Optimization-Tag&quot;: &quot;llmlingua-v2&quot;,
                      </span>
                      <span className="block bg-emerald-500/15 px-2 text-emerald-300">
                        +   &#125;,
                      </span>
                      <span className="text-zinc-300">)</span>
                    </code>
                  </pre>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-950/80 px-4 py-3 font-mono text-[11px] sm:px-5">
                    <span className="text-zinc-400">
                      Response Header:{" "}
                      <span className="text-emerald-400">
                        X-TokenSave-USD-Saved: 0.015000
                      </span>
                    </span>
                    <span className="text-cyan-400">6,000 tokens saved (60%)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Calculator */}
        <section id="calculator" className="mx-auto w-full max-w-6xl min-w-0 px-4 py-12 sm:px-6">
          <SavingsCalculator />
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="mx-auto w-full max-w-6xl min-w-0 px-4 py-16 sm:px-6">
          <div className="text-center">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Built for zero-friction production telemetry
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Keep your existing prompt compressor, vector DB, and LLM provider.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/60 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <Terminal className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">
                1. Drop-In Edge Pass-Through
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                Streams SSE chunks directly to your client while parsing final{" "}
                <code className="text-zinc-300">usage</code> counts asynchronously
                after the response flushes.
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/60 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                <BarChart3 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">
                2. A/B Compare Optimizers
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                Tag every request with{" "}
                <code className="text-zinc-300">X-Optimization-Tag</code> to
                compare <code className="text-zinc-300">llmlingua-v2</code> vs.{" "}
                <code className="text-zinc-300">rag-prune</code> side-by-side.
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/60 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200">
                <Shield className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">
                3. Zero-Storage Prompt Privacy
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                TokenSave only stores token counts, model pricing, and USD delta—never
                your raw prompt payloads or completions.
              </p>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <PricingSection />

        {/* Developer FAQ */}
        <FaqSection />
      </main>

      {/* Trust Footer */}
      <TrustFooter />
    </div>
  );
}
