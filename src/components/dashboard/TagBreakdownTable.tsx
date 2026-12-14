"use client";

import { GitBranch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { TagBreakdownRow } from "@/lib/types";
import { formatCompactNumber, formatNumber, formatUsd } from "@/lib/utils";

interface TagBreakdownTableProps {
  rows: TagBreakdownRow[];
  selectedTag: string;
  onSelectTag: (tag: string) => void;
}

export function TagBreakdownTable({
  rows,
  selectedTag,
  onSelectTag,
}: TagBreakdownTableProps) {
  return (
    <Card className="min-w-0 max-w-full overflow-hidden border-zinc-800/90 bg-zinc-900/70">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <GitBranch className="h-4 w-4 text-emerald-400" />
            A/B Optimization Strategy Leaderboard
          </CardTitle>
          <CardDescription>
            Compare prompt compressors and RAG pruners by{" "}
            <code className="text-zinc-300">X-Optimization-Tag</code>. Click a
            row to filter the dashboard.
          </CardDescription>
        </div>
        {selectedTag !== "all" && (
          <button
            type="button"
            onClick={() => onSelectTag("all")}
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            Clear filter
          </button>
        )}
      </CardHeader>

      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="whitespace-nowrap pb-3 pr-4 font-medium">Strategy Tag</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium text-right">Requests</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium text-right">
                Baseline → Actual
              </th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium">Compression</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium text-right">Success</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium text-right">Overhead</th>
              <th className="whitespace-nowrap pb-3 font-medium text-right">USD Saved</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-zinc-500">
                  No optimization tags recorded in this window yet.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const isSelected = selectedTag === row.tag;
                return (
                  <tr
                    key={row.tag}
                    onClick={() =>
                      onSelectTag(isSelected ? "all" : row.tag)
                    }
                    className={`cursor-pointer transition-colors hover:bg-zinc-800/40 ${
                      isSelected ? "bg-emerald-500/10" : ""
                    }`}
                  >
                    <td className="whitespace-nowrap py-3 pr-4">
                      <Badge
                        variant={
                          row.avgCompressionRatio >= 40
                            ? "emerald"
                            : row.avgCompressionRatio > 0
                              ? "default"
                              : "zinc"
                        }
                      >
                        {row.tag}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right font-mono text-zinc-300">
                      {formatNumber(row.requests)}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right font-mono text-zinc-400">
                      {formatCompactNumber(row.totalBaselineTokens)} →{" "}
                      <span className="text-zinc-200">
                        {formatCompactNumber(row.totalActualTokens)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-emerald-400"
                            style={{
                              width: `${Math.min(100, row.avgCompressionRatio)}%`,
                            }}
                          />
                        </div>
                        <span className="font-mono text-zinc-200">
                          {row.avgCompressionRatio.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right font-mono">
                      <span
                        className={
                          row.successRate >= 99
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }
                      >
                        {row.successRate.toFixed(1)}%
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right font-mono text-zinc-400">
                      {row.avgOverheadMs}ms
                    </td>
                    <td className="whitespace-nowrap py-3 text-right font-mono font-semibold text-emerald-400">
                      {formatUsd(row.totalUsdSaved, true)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
