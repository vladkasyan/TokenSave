import { lookupModelPricing } from "@/lib/pricing";
import type { UserPlan } from "@/lib/types";

export interface SavingsCalculationInput {
  model: string;
  baselineTokensInput: number | string | null | undefined;
  actualPromptTokens: number;
  completionTokens: number;
  optimizationTag?: string | null;
}

export interface SavingsCalculationResult {
  optimizationTag: string;
  baselineTokens: number;
  actualPromptTokens: number;
  completionTokens: number;
  tokensSaved: number;
  compressionRatio: number;
  baselineCostUsd: number;
  actualCostUsd: number;
  usdSaved: number;
  provider: string;
}

export function parseBaselineTokens(
  headerValue: string | number | null | undefined
): number | null {
  if (headerValue === null || headerValue === undefined) {
    return null;
  }
  if (typeof headerValue === "number") {
    return Number.isFinite(headerValue) && headerValue >= 0
      ? Math.floor(headerValue)
      : null;
  }

  const trimmed = String(headerValue).trim();
  if (!trimmed || !/^\d+(\.\d+)?$/.test(trimmed)) {
    return null;
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return Math.floor(parsed);
}

export function sanitizeOptimizationTag(tag: string | null | undefined): string {
  if (!tag) return "untagged";
  const cleaned = tag.trim().slice(0, 64);
  return cleaned.length > 0 ? cleaned : "untagged";
}

export function calculateTokenSavings(
  input: SavingsCalculationInput
): SavingsCalculationResult {
  const actualPromptTokens =
    typeof input.actualPromptTokens === "number" &&
    Number.isFinite(input.actualPromptTokens)
      ? Math.max(0, Math.floor(input.actualPromptTokens))
      : 0;
  const completionTokens =
    typeof input.completionTokens === "number" &&
    Number.isFinite(input.completionTokens)
      ? Math.max(0, Math.floor(input.completionTokens))
      : 0;
  const parsedBaseline = parseBaselineTokens(input.baselineTokensInput);

  // If no baseline is provided, assume baseline equals actual (0 tokens saved)
  const baselineTokens =
    parsedBaseline !== null ? parsedBaseline : actualPromptTokens;

  const tokensSaved = Math.max(0, baselineTokens - actualPromptTokens);
  const compressionRatio =
    baselineTokens > 0
      ? Number(((tokensSaved / baselineTokens) * 100).toFixed(2))
      : 0;

  const pricing = lookupModelPricing(input.model);
  const baselineCostUsd = Number(
    (
      (baselineTokens / 1_000_000) * pricing.inputCostPer1M +
      (completionTokens / 1_000_000) * pricing.outputCostPer1M
    ).toFixed(6)
  );
  const actualCostUsd = Number(
    (
      (actualPromptTokens / 1_000_000) * pricing.inputCostPer1M +
      (completionTokens / 1_000_000) * pricing.outputCostPer1M
    ).toFixed(6)
  );
  const usdSaved = Number(Math.max(0, baselineCostUsd - actualCostUsd).toFixed(6));

  return {
    optimizationTag: sanitizeOptimizationTag(input.optimizationTag),
    baselineTokens,
    actualPromptTokens,
    completionTokens,
    tokensSaved,
    compressionRatio,
    baselineCostUsd,
    actualCostUsd,
    usdSaved,
    provider: pricing.provider,
  };
}

export function estimateTokensFromMessages(
  messages: Array<{ role?: string; content?: unknown }> | undefined
): number {
  if (!Array.isArray(messages) || messages.length === 0) return 16;
  let totalChars = 0;
  for (const msg of messages) {
    if (typeof msg.content === "string") {
      totalChars += msg.content.length;
    } else if (Array.isArray(msg.content)) {
      totalChars += JSON.stringify(msg.content).length;
    }
    totalChars += 12; // role + framing overhead
  }
  return Math.max(8, Math.ceil(totalChars / 4));
}

export function evaluateMonthlyQuota(options: {
  plan: UserPlan;
  monthlyCount: number;
  monthlyLimit: number;
}): {
  exceeded: boolean;
  remaining: number | null;
} {
  if (options.plan === "pro") {
    return { exceeded: false, remaining: null };
  }
  const limit = options.monthlyLimit > 0 ? options.monthlyLimit : 10_000;
  const remaining = Math.max(0, limit - options.monthlyCount);
  return {
    exceeded: options.monthlyCount >= limit,
    remaining,
  };
}
