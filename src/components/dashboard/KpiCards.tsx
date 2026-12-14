"use client";

import { Activity, DollarSign, Gauge, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { DashboardKpis, UserPlan } from "@/lib/types";
import { formatCompactNumber, formatNumber, formatUsd } from "@/lib/utils";

interface KpiCardsProps {
  kpis: DashboardKpis;
  plan: UserPlan;
}

export function KpiCards({ kpis, plan }: KpiCardsProps) {
  const quotaPct =
    plan === "pro"
      ? 0
      : Math.min(
          100,
          Math.round((kpis.monthlyRequestsUsed / kpis.monthlyRequestLimit) * 100)
        );

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="border-zinc-800/90 bg-zinc-900/70">
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Total Tokens Saved
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tracking-tight text-white">
              {formatCompactNumber(kpis.totalTokensSaved)}
            </span>
            <span className="font-mono text-xs text-zinc-400">
              ({formatNumber(kpis.totalTokensSaved)})
            </span>
          </div>
          <p className="mt-2 text-xs text-zinc-400">
            <span className="font-mono text-zinc-300">
              {formatCompactNumber(kpis.totalBaselineTokens)}
            </span>{" "}
            baseline →{" "}
            <span className="font-mono text-emerald-400">
              {formatCompactNumber(kpis.totalActualPromptTokens)}
            </span>{" "}
            sent
          </p>
        </CardContent>
      </Card>

      <Card className="border-emerald-500/30 bg-gradient-to-br from-emerald-950/35 via-zinc-900/80 to-zinc-900/80">
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-emerald-300/90">
              Total Money Saved
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tracking-tight text-emerald-400">
              {formatUsd(kpis.totalUsdSaved)}
            </span>
          </div>
          <p className="mt-2 text-xs text-zinc-400">
            Baseline{" "}
            <span className="font-mono text-zinc-300 line-through">
              {formatUsd(kpis.totalBaselineCostUsd)}
            </span>{" "}
            vs actual{" "}
            <span className="font-mono text-zinc-200">
              {formatUsd(kpis.totalActualCostUsd)}
            </span>
          </p>
        </CardContent>
      </Card>

      <Card className="border-zinc-800/90 bg-zinc-900/70">
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Avg Compression Ratio
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-400">
              <Gauge className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tracking-tight text-white">
              {kpis.avgCompressionRatio.toFixed(1)}%
            </span>
            <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300">
              prompt reduction
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
              style={{ width: `${Math.min(100, kpis.avgCompressionRatio)}%` }}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-zinc-800/90 bg-zinc-900/70">
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Proxied Requests
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tracking-tight text-white">
              {formatNumber(kpis.totalRequests)}
            </span>
            <span className="font-mono text-xs text-emerald-400">
              ~{kpis.avgProxyOverheadMs}ms overhead
            </span>
          </div>
          <div className="mt-2.5">
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>
                {plan === "pro"
                  ? "Pro Unlimited"
                  : `${formatNumber(kpis.monthlyRequestsUsed)} / ${formatNumber(kpis.monthlyRequestLimit)} mo`}
              </span>
              {plan === "free" && <span>{quotaPct}%</span>}
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: plan === "pro" ? "100%" : `${quotaPct}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
