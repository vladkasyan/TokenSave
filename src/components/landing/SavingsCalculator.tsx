"use client";

import { useMemo, useState } from "react";
import { Calculator, TrendingDown } from "lucide-react";
import pricingConfig from "@/config/model-pricing.json";
import { formatCompactNumber, formatNumber, formatUsd } from "@/lib/utils";

const ALL_MODELS = pricingConfig.models;

const PROVIDER_ORDER = ["anthropic", "google", "openai", "deepseek"] as const;

const PROVIDER_LABELS: Record<string, string> = {
  anthropic: "Anthropic (Claude)",
  google: "Google (Gemini)",
  openai: "OpenAI",
  deepseek: "DeepSeek",
};

export function SavingsCalculator() {
  const [selectedModel, setSelectedModel] = useState("gpt-4o");
  const [dailyRequests, setDailyRequests] = useState(25000);
  const [avgPromptTokens, setAvgPromptTokens] = useState(4500);
  const [compressionPct, setCompressionPct] = useState(48);

  const groupedModels = useMemo(() => {
    const byProvider = new Map<string, typeof ALL_MODELS>();
    for (const model of ALL_MODELS) {
      const list = byProvider.get(model.provider) ?? [];
      list.push(model);
      byProvider.set(model.provider, list);
    }

    const orderedProviders = [
      ...PROVIDER_ORDER.filter((p) => byProvider.has(p)),
      ...Array.from(byProvider.keys()).filter(
        (p) => !PROVIDER_ORDER.includes(p as (typeof PROVIDER_ORDER)[number])
      ),
    ];

    return orderedProviders.map((provider) => ({
      provider,
      label:
        PROVIDER_LABELS[provider] ??
        provider.charAt(0).toUpperCase() + provider.slice(1),
      models: byProvider.get(provider) ?? [],
    }));
  }, []);

  const metrics = useMemo(() => {
    const pricing =
      ALL_MODELS.find((m) => m.modelPattern === selectedModel) ?? ALL_MODELS[0];

    const monthlyRequests = dailyRequests * 30;
    const baselineTokensMonth = monthlyRequests * avgPromptTokens;
    const savedTokensMonth = Math.round(
      baselineTokensMonth * (compressionPct / 100)
    );
    const optimizedTokensMonth = baselineTokensMonth - savedTokensMonth;

    const baselineUsdMonth =
      (baselineTokensMonth / 1_000_000) * pricing.inputCostPer1M;
    const optimizedUsdMonth =
      (optimizedTokensMonth / 1_000_000) * pricing.inputCostPer1M;
    const usdSavedMonth = Math.max(0, baselineUsdMonth - optimizedUsdMonth);
    const roiMultiple = usdSavedMonth > 0 ? Math.round(usdSavedMonth / 19) : 0;

    return {
      pricing,
      baselineTokensMonth,
      savedTokensMonth,
      baselineUsdMonth,
      optimizedUsdMonth,
      usdSavedMonth,
      roiMultiple,
    };
  }, [selectedModel, dailyRequests, avgPromptTokens, compressionPct]);

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/75 p-5 shadow-2xl backdrop-blur-sm sm:p-8">
      <div className="flex w-full min-w-0 flex-col gap-4 border-b border-zinc-800 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <Calculator className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white sm:text-lg">
              Interactive Prompt Compression ROI Calculator
            </h2>
            <p className="text-xs text-zinc-400">
              Model your monthly savings across Claude, Gemini, OpenAI &amp;
              DeepSeek
            </p>
          </div>
        </div>

        <select
          aria-label="Select LLM model"
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          className="w-full max-w-full min-w-0 truncate rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none sm:w-auto"
        >
          {groupedModels.map((group) => (
            <optgroup key={group.provider} label={group.label}>
              {group.models.map((m) => (
                <option key={m.modelPattern} value={m.modelPattern}>
                  {m.displayName} (${m.inputCostPer1M.toFixed(2)}/1M in)
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="mt-6 grid w-full max-w-full min-w-0 grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Sliders */}
        <div className="w-full max-w-full min-w-0 space-y-6 lg:col-span-7">
          <div>
            <div className="mb-2 flex justify-between gap-2 text-xs">
              <span className="font-medium text-zinc-300">
                Daily Proxied Requests
              </span>
              <span className="shrink-0 font-mono font-semibold text-white">
                {formatNumber(dailyRequests)} req/day
              </span>
            </div>
            <input
              type="range"
              min={1000}
              max={250000}
              step={1000}
              value={dailyRequests}
              onChange={(e) => setDailyRequests(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-emerald-500"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-500">
              <span>1K</span>
              <span>125K</span>
              <span>250K</span>
            </div>
          </div>

          <div>
            <div className="mb-2 flex justify-between gap-2 text-xs">
              <span className="font-medium text-zinc-300">
                Avg Unoptimized Prompt Size
              </span>
              <span className="shrink-0 font-mono font-semibold text-white">
                {formatNumber(avgPromptTokens)} tokens
              </span>
            </div>
            <input
              type="range"
              min={500}
              max={32000}
              step={250}
              value={avgPromptTokens}
              onChange={(e) => setAvgPromptTokens(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-emerald-500"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-500">
              <span>500</span>
              <span>16K</span>
              <span>32K</span>
            </div>
          </div>

          <div>
            <div className="mb-2 flex justify-between gap-2 text-xs">
              <span className="font-medium text-zinc-300">
                Prompt Compression / Pruning Ratio
              </span>
              <span className="shrink-0 font-mono font-semibold text-emerald-400">
                -{compressionPct}% tokens
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={80}
              step={1}
              value={compressionPct}
              onChange={(e) => setCompressionPct(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-emerald-500"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-500">
              <span>10%</span>
              <span>45%</span>
              <span>80%</span>
            </div>
          </div>
        </div>

        {/* Outputs */}
        <div className="flex w-full max-w-full min-w-0 flex-col justify-between rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/40 via-zinc-950/90 to-zinc-950 p-5 lg:col-span-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-emerald-300">
              <TrendingDown className="h-4 w-4 shrink-0" />
              Projected Monthly Savings
            </div>
            <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-emerald-400 sm:text-4xl">
              {formatUsd(metrics.usdSavedMonth)}
              <span className="text-sm font-normal text-zinc-400">/mo</span>
            </div>
            <p className="mt-1 font-mono text-xs text-zinc-400">
              {formatCompactNumber(metrics.savedTokensMonth)} tokens pruned per
              month
            </p>
          </div>

          <div className="mt-5 space-y-2 border-t border-zinc-800 pt-4 font-mono text-xs">
            <div className="flex justify-between gap-2 text-zinc-400">
              <span>Unoptimized Bill:</span>
              <span className="text-zinc-300 line-through">
                {formatUsd(metrics.baselineUsdMonth)}
              </span>
            </div>
            <div className="flex justify-between gap-2 text-zinc-300">
              <span>Optimized Bill:</span>
              <span className="text-white">
                {formatUsd(metrics.optimizedUsdMonth)}
              </span>
            </div>
            <div className="flex justify-between gap-2 pt-1 text-emerald-300">
              <span>ROI vs $19/mo Pro:</span>
              <span className="font-bold">
                {metrics.roiMultiple > 0 ? `${metrics.roiMultiple}x` : "<1x"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
