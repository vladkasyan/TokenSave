"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { TimeSeriesPoint } from "@/lib/types";
import { formatCompactNumber, formatUsd } from "@/lib/utils";

interface SavingsChartProps {
  data: TimeSeriesPoint[];
}

export function SavingsChart({ data }: SavingsChartProps) {
  const [view, setView] = useState<"comparison" | "cumulative">("comparison");
  const hasData = data.some((point) => point.requests > 0);

  return (
    <Card className="min-w-0 max-w-full overflow-hidden border-zinc-800/90 bg-zinc-900/70">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">
            {view === "comparison"
              ? "Baseline Cost vs. Actual Optimized Cost"
              : "Cumulative USD Saved"}
          </CardTitle>
          <CardDescription>
            {view === "comparison"
              ? "Compares what you would have paid unoptimized vs. actual upstream spend"
              : "Compounding production cost savings captured by TokenSave"}
          </CardDescription>
        </div>

        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/80 p-1">
          <button
            type="button"
            onClick={() => setView("comparison")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              view === "comparison"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Baseline vs. Actual
          </button>
          <button
            type="button"
            onClick={() => setView("cumulative")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              view === "cumulative"
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Cumulative Saved
          </button>
        </div>
      </CardHeader>

      <CardContent className="h-[320px] w-full pt-2">
        {!hasData ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
              <BarChart3 className="h-5 w-5" />
            </div>
            <p className="mt-3 max-w-md text-sm font-medium text-zinc-200">
              Waiting for your first proxied LLM request — copy the 2-line
              snippet to start tracking
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">
              Or click <span className="text-zinc-300">Send Test Request</span>{" "}
              in the header to simulate a live request immediately.
            </p>
          </div>
        ) : (
        <ResponsiveContainer width="100%" height="100%">
          {view === "comparison" ? (
            <BarChart
              data={data}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#27272a"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                interval="preserveStartEnd"
              />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                width={44}
                tickFormatter={(v) => `$${Number(v).toFixed(2)}`}
              />
              <Tooltip
                cursor={{ fill: "rgba(39, 39, 42, 0.45)" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as TimeSeriesPoint;
                  return (
                    <div className="rounded-lg border border-zinc-700 bg-zinc-950/95 p-3 text-xs shadow-xl">
                      <p className="mb-1.5 font-mono font-semibold text-zinc-200">
                        {label}
                      </p>
                      <div className="space-y-1 font-mono">
                        <div className="flex justify-between gap-4 text-zinc-400">
                          <span>Baseline Cost:</span>
                          <span className="text-zinc-200">
                            {formatUsd(point.baselineCostUsd, true)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 text-cyan-400">
                          <span>Actual Cost:</span>
                          <span>{formatUsd(point.actualCostUsd, true)}</span>
                        </div>
                        <div className="flex justify-between gap-4 border-t border-zinc-800 pt-1 text-emerald-400">
                          <span>USD Saved:</span>
                          <span className="font-semibold">
                            {formatUsd(point.usdSaved, true)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 text-zinc-400">
                          <span>Tokens Saved:</span>
                          <span>{formatCompactNumber(point.tokensSaved)}</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="baselineCostUsd"
                name="Baseline Cost"
                fill="#52525b"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="actualCostUsd"
                name="Actual Cost"
                fill="#10b981"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          ) : (
            <AreaChart
              data={data}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="emeraldSaved" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#27272a"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                interval="preserveStartEnd"
              />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                width={44}
                tickFormatter={(v) => `$${Number(v).toFixed(2)}`}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as TimeSeriesPoint;
                  return (
                    <div className="rounded-lg border border-zinc-700 bg-zinc-950/95 p-3 text-xs shadow-xl">
                      <p className="mb-1.5 font-mono font-semibold text-zinc-200">
                        {label}
                      </p>
                      <div className="space-y-1 font-mono">
                        <div className="flex justify-between gap-4 text-emerald-400">
                          <span>Cumulative Saved:</span>
                          <span className="font-semibold">
                            {formatUsd(point.cumulativeUsdSaved, true)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 text-zinc-400">
                          <span>Bucket Saved:</span>
                          <span>{formatUsd(point.usdSaved, true)}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-zinc-400">
                          <span>Requests:</span>
                          <span>{point.requests}</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="cumulativeUsdSaved"
                stroke="#10b981"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#emeraldSaved)"
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
