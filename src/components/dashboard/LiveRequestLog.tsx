"use client";

import { Radio } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { RequestLogRecord } from "@/lib/types";
import { formatNumber, formatRelativeTime, formatUsd } from "@/lib/utils";

interface LiveRequestLogProps {
  logs: RequestLogRecord[];
}

export function LiveRequestLog({ logs }: LiveRequestLogProps) {
  return (
    <Card className="min-w-0 max-w-full overflow-hidden border-zinc-800/90 bg-zinc-900/70">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Radio className="h-4 w-4 animate-pulse text-emerald-400" />
            Live Request Stream
          </CardTitle>
          <CardDescription>
            Most recent proxied LLM completions with token delta and USD saved
          </CardDescription>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          Showing latest {logs.length}
        </span>
      </CardHeader>

      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="whitespace-nowrap pb-3 pr-4 font-medium">Time</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium">Model</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium">Tag</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium">Mode</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium text-right">
                Baseline → Actual
              </th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium text-right">Saved %</th>
              <th className="whitespace-nowrap pb-3 pr-4 font-medium text-right">$ Saved</th>
              <th className="whitespace-nowrap pb-3 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-zinc-500">
                  No requests found for the active filter.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr
                  key={log.id}
                  className="transition-colors hover:bg-zinc-800/35"
                >
                  <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-zinc-400">
                    {formatRelativeTime(log.createdAt)}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-zinc-200">
                    {log.model}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4">
                    <Badge variant="default">{log.optimizationTag}</Badge>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4">
                    <span className="font-mono text-[11px] text-zinc-400">
                      {log.isStreaming ? "SSE" : "JSON"} · {log.proxyOverheadMs}
                      ms
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono text-zinc-400">
                    {formatNumber(log.baselineTokens)} →{" "}
                    <span className="text-zinc-100">
                      {formatNumber(log.actualPromptTokens)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 text-right">
                    <Badge
                      variant={
                        log.compressionRatio >= 30
                          ? "emerald"
                          : log.compressionRatio > 0
                            ? "amber"
                            : "zinc"
                      }
                    >
                      -{log.compressionRatio.toFixed(1)}%
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono font-medium text-emerald-400">
                    {formatUsd(log.usdSaved, true)}
                  </td>
                  <td className="whitespace-nowrap py-2.5 text-right">
                    <Badge
                      variant={log.statusCode < 400 ? "emerald" : "red"}
                    >
                      {log.statusCode}
                    </Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
