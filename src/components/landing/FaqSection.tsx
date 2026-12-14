"use client";

import { useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: "Does TokenSave compress prompts itself, or measure my compression?",
    answer:
      "TokenSave is a transparent telemetry proxy—not a prompt compressor. You keep full control of your optimization stack (LLMLingua, RAG chunk pruning, AST trimming, or semantic dedup), pass your pre-compression token count via X-Baseline-Tokens, and TokenSave measures the exact token and USD delta against upstream provider usage.",
  },
  {
    question: "Do subscription plans include OpenAI, Anthropic, or Gemini API usage?",
    answer:
      "No. TokenSave is BYOK (Bring Your Own Key). You pass your upstream provider key in the X-Provider-Key header or store it AES-256-GCM encrypted in your Project Vault, and you pay OpenAI, Anthropic, Google, DeepSeek, or OpenRouter directly at your own API rates.",
  },
  {
    question: "Do you store or log my prompt and completion payloads?",
    answer:
      "Never. TokenSave enforces strict Zero-Storage Prompt Privacy: raw messages arrays, prompts, completions, and Authorization / X-Provider-Key headers are never persisted in PostgreSQL or written to server error logs. Only numeric token counts, model identifiers, latency metrics, and optimization tags are stored.",
  },
  {
    question: "What happens if I exceed the 10,000 requests/month Free tier?",
    answer:
      "Your production traffic never goes down. Exceeding 10,000 monthly requests triggers a non-blocking soft cap: TokenSave continues proxying your LLM requests cleanly (attaching X-TokenSave-Warning: Free tier monthly limit reached) while telemetry recording pauses until the next billing cycle or until you upgrade to Pro ($19/mo unlimited).",
  },
  {
    question: "Which providers and SDKs are supported?",
    answer:
      "TokenSave supports OpenAI, Anthropic Claude, Google Gemini, DeepSeek, and OpenRouter out of the box. Any OpenAI-compatible SDK (Python openai, Node.js/TypeScript, Go, or cURL) works by changing base_url to /api/v1 and passing your ts_live_... proxy key.",
  },
  {
    question: "Can I separate multiple apps or staging vs. production pipelines?",
    answer:
      "Yes. You can create isolated projects under one account from the top-bar Project Switcher or /dashboard/projects. Each project maintains separate ts_live_... API keys, its own encrypted provider key vault, isolated request logs, and an independent X-Optimization-Tag A/B leaderboard.",
  },
];

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="mx-auto w-full max-w-3xl px-4 py-16">
      <div className="text-center">
        <Badge variant="emerald">
          <HelpCircle className="h-3 w-3 shrink-0" />
          Developer FAQ
        </Badge>
        <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Frequently asked questions
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          Everything engineering teams ask before routing production LLM
          traffic through TokenSave.
        </p>
      </div>

      <div className="mt-10 space-y-3">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIndex === idx;
          const buttonId = `faq-trigger-${idx}`;
          const panelId = `faq-panel-${idx}`;

          return (
            <div
              key={item.question}
              className={`rounded-xl border transition-colors ${
                isOpen
                  ? "border-emerald-500/35 bg-zinc-900/90"
                  : "border-zinc-800/90 bg-zinc-900/50 hover:border-zinc-700/80"
              }`}
            >
              <button
                id={buttonId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:rounded-xl"
              >
                <span className="text-sm font-semibold text-white sm:text-base">
                  {item.question}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                    isOpen ? "rotate-180 text-emerald-400" : ""
                  }`}
                />
              </button>

              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                className={`grid transition-all duration-200 ease-out ${
                  isOpen
                    ? "grid-rows-[1fr] opacity-100"
                    : "grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="overflow-hidden">
                  <p className="border-t border-zinc-800/70 px-5 pb-4 pt-3 text-xs leading-relaxed text-zinc-400 sm:text-sm">
                    {item.answer}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
