"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, CreditCard, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function PricingSection() {
  const [loadingPro, setLoadingPro] = useState(false);

  async function handleCheckoutPro() {
    setLoadingPro(true);
    try {
      const res = await fetch("/api/stripe/checkout", { method: "POST" });
      const data = (await res.json()) as { url?: string };
      if (data.url) {
        window.location.href = data.url;
      }
    } finally {
      setLoadingPro(false);
    }
  }

  return (
    <section id="pricing" className="mx-auto max-w-5xl px-4 py-20 sm:px-6">
      <div className="text-center">
        <Badge variant="emerald">Simple Developer Pricing</Badge>
        <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Start free. Upgrade when you scale.
        </h2>
        <p className="mt-3 text-sm text-zinc-400">
          One flat $19/mo Pro plan — never a percentage tax on the tokens you
          save.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Free Tier */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/60 p-7">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Hobby Free</h3>
              <Badge variant="zinc">10k reqs / mo</Badge>
            </div>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="font-mono text-4xl font-bold text-white">$0</span>
              <span className="text-sm text-zinc-400">/month</span>
            </div>
            <p className="mt-2 text-xs text-zinc-400">
              Everything you need to benchmark prompt compression in staging
              and early production.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-zinc-300">
              {[
                "Up to 10,000 tracked proxy requests / month",
                "OpenAI, Anthropic, DeepSeek & OpenRouter pass-through",
                "Real-time savings dashboard & A/B tag table",
                "Streaming SSE & non-streaming usage extraction",
                "7-day request log retention",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <Link href="/dashboard" className="mt-8 block">
            <Button variant="outline" size="lg" className="w-full">
              Open Live Dashboard
            </Button>
          </Link>
        </div>

        {/* Pro Tier */}
        <div className="relative flex flex-col justify-between rounded-2xl border border-emerald-500/45 bg-gradient-to-b from-emerald-950/35 via-zinc-900/90 to-zinc-900 p-7 shadow-xl shadow-emerald-950/30">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
                Pro Unlimited
                <Sparkles className="h-4 w-4 text-emerald-400" />
              </h3>
              <Badge variant="emerald">Most Popular</Badge>
            </div>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="font-mono text-4xl font-bold text-white">
                $19
              </span>
              <span className="text-sm text-zinc-400">/month</span>
            </div>
            <p className="mt-2 text-xs text-zinc-400">
              Built for production AI teams shipping continuous prompt & RAG
              optimizations.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-zinc-200">
              {[
                "Unlimited tracked LLM proxy requests",
                "Unlimited projects & ts_live_ API keys",
                "AES-256-GCM encrypted upstream provider key vault",
                "A/B optimization tag leaderboard & CSV export ready",
                "90-day telemetry retention & priority Edge routing",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <Button
            size="lg"
            className="mt-8 w-full"
            onClick={handleCheckoutPro}
            disabled={loadingPro}
          >
            <CreditCard className="h-4 w-4" />
            {loadingPro ? "Starting Checkout..." : "Upgrade to Pro — $19/mo"}
          </Button>
        </div>
      </div>
    </section>
  );
}
