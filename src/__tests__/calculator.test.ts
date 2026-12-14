import { describe, expect, it } from "vitest";
import {
  calculateTokenSavings,
  evaluateMonthlyQuota,
  parseBaselineTokens,
  sanitizeOptimizationTag,
} from "@/lib/calculator";
import {
  lookupModelPricing,
  resolveUpstreamTarget,
  UpstreamSsrfError,
} from "@/lib/pricing";
import { SseUsageExtractor } from "@/lib/sse-parser";

describe("TokenSave Calculator & Pricing", () => {
  it("computes exact token and USD savings for GPT-4o", () => {
    const result = calculateTokenSavings({
      model: "gpt-4o",
      baselineTokensInput: "10000",
      actualPromptTokens: 4000,
      completionTokens: 500,
      optimizationTag: "llmlingua-v2",
    });

    expect(result.optimizationTag).toBe("llmlingua-v2");
    expect(result.baselineTokens).toBe(10000);
    expect(result.actualPromptTokens).toBe(4000);
    expect(result.tokensSaved).toBe(6000);
    expect(result.compressionRatio).toBe(60);
    // GPT-4o: $2.50/1M input, $10.00/1M output
    // Baseline: (10000/1M)*2.5 + (500/1M)*10 = 0.025 + 0.005 = 0.030
    // Actual:   (4000/1M)*2.5  + (500/1M)*10 = 0.010 + 0.005 = 0.015
    expect(result.baselineCostUsd).toBeCloseTo(0.03, 6);
    expect(result.actualCostUsd).toBeCloseTo(0.015, 6);
    expect(result.usdSaved).toBeCloseTo(0.015, 6);
  });

  it("clamps tokensSaved and usdSaved to 0 when actual exceeds baseline", () => {
    const result = calculateTokenSavings({
      model: "claude-3-7-sonnet-latest",
      baselineTokensInput: 1000,
      actualPromptTokens: 1500,
      completionTokens: 200,
      optimizationTag: "rag-prune",
    });

    expect(result.tokensSaved).toBe(0);
    expect(result.compressionRatio).toBe(0);
    expect(result.usdSaved).toBe(0);
  });

  it("defaults to 0 saved when X-Baseline-Tokens is missing or invalid", () => {
    expect(parseBaselineTokens(undefined)).toBeNull();
    expect(parseBaselineTokens("")).toBeNull();
    expect(parseBaselineTokens("NaN")).toBeNull();
    expect(parseBaselineTokens(Number.NaN)).toBeNull();
    expect(parseBaselineTokens("-10")).toBeNull();
    expect(parseBaselineTokens(-10)).toBeNull();
    expect(parseBaselineTokens("abc")).toBeNull();
    expect(parseBaselineTokens("100abc")).toBeNull();
    expect(parseBaselineTokens("4200")).toBe(4200);

    for (const invalid of [null, undefined, "", "NaN", "-10", "abc", "100px"]) {
      const result = calculateTokenSavings({
        model: "gpt-4o-mini",
        baselineTokensInput: invalid,
        actualPromptTokens: 1200,
        completionTokens: 300,
        optimizationTag: "   ",
      });

      expect(result.optimizationTag).toBe("untagged");
      expect(result.baselineTokens).toBe(1200);
      expect(result.tokensSaved).toBe(0);
      expect(result.usdSaved).toBe(0);
    }
  });

  it("resolves dated, variant-tagged, and unknown model pricing safely", () => {
    expect(lookupModelPricing("openai/gpt-4o").modelPattern).toBe("gpt-4o");
    expect(lookupModelPricing("gpt-4o-2024-11-20").inputCostPer1M).toBe(2.5);
    expect(lookupModelPricing("gpt-4o-mini-2024-07-18").modelPattern).toBe("gpt-4o-mini");
    expect(lookupModelPricing("gpt-4o-mini-2024-07-18").inputCostPer1M).toBe(0.15);
    expect(lookupModelPricing("claude-3-7-sonnet-20250219").inputCostPer1M).toBe(3.0);
    expect(lookupModelPricing("anthropic/claude-3.7-sonnet:beta").modelPattern).toBe(
      "claude-3-7-sonnet-latest"
    );
    expect(lookupModelPricing("anthropic/claude-3.7-sonnet:beta").inputCostPer1M).toBe(3.0);
    expect(lookupModelPricing("claude-opus-4").inputCostPer1M).toBe(15.0);
    expect(lookupModelPricing("claude-opus-4").outputCostPer1M).toBe(75.0);
    expect(lookupModelPricing("deepseek-chat").inputCostPer1M).toBe(0.27);

    // Completely unknown models fall back safely to $0.00 cost without crashing
    const unknown = lookupModelPricing("custom-unknown-llm");
    expect(unknown.inputCostPer1M).toBe(0);
    expect(unknown.outputCostPer1M).toBe(0);
    const unknownCalc = calculateTokenSavings({
      model: "custom-unknown-llm",
      baselineTokensInput: 5000,
      actualPromptTokens: 2000,
      completionTokens: 100,
    });
    expect(unknownCalc.tokensSaved).toBe(3000);
    expect(unknownCalc.usdSaved).toBe(0);
  });

  it("resolves upstream endpoints based on model or overrides", () => {
    expect(
      resolveUpstreamTarget({ model: "gpt-4o" }).endpointUrl
    ).toBe("https://api.openai.com/v1/chat/completions");
    expect(
      resolveUpstreamTarget({ model: "claude-3-7-sonnet-latest" }).endpointUrl
    ).toBe("https://api.anthropic.com/v1/chat/completions");
    expect(
      resolveUpstreamTarget({ model: "anthropic/claude-3.5-sonnet" }).endpointUrl
    ).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(
      resolveUpstreamTarget({
        model: "llama-3.3-70b",
        overrideBaseUrl: "https://openrouter.ai/api/v1/",
      }).endpointUrl
    ).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(() =>
      resolveUpstreamTarget({
        model: "gpt-4o",
        overrideBaseUrl: "http://127.0.0.1:8080/v1",
      })
    ).toThrow(UpstreamSsrfError);
  });

  it("sanitizes long optimization tags", () => {
    const longTag = "a".repeat(120);
    expect(sanitizeOptimizationTag(longTag).length).toBe(64);
  });

  it("extracts usage across split SSE stream chunks", () => {
    const extractor = new SseUsageExtractor();
    extractor.feed('data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n');
    extractor.feed('data: {"choices":[{"delta":{"content":"wor');
    extractor.feed('ld!"}}]}\n\n');
    extractor.feed(
      'data: {"choices":[],"usage":{"prompt_tokens":2200,"completion_tokens":42}}\n\n'
    );
    extractor.feed("data: [DONE]\n\n");

    const usage = extractor.flush();
    expect(usage.promptTokens).toBe(2200);
    expect(usage.completionTokens).toBe(42);
  });

  it("falls back to character-based completion token estimation if stream omits usage", () => {
    const extractor = new SseUsageExtractor();
    extractor.feed('data: {"choices":[{"delta":{"content":"123456789012"}}]}\n\n');
    extractor.feed("data: [DONE]\n\n");

    const usage = extractor.flush();
    expect(usage.promptTokens).toBeNull();
    expect(usage.completionTokens).toBe(3); // 12 chars / 4
  });

  it("handles malformed or aborted SSE chunks without throwing", () => {
    const extractor = new SseUsageExtractor();
    extractor.feed('data: {"choices":[{"delta":{"content":"partial');
    extractor.feed('\ndata: {broken-json\n\n');
    const usage = extractor.flush();
    expect(usage.promptTokens).toBeNull();
    expect(usage.completionTokens).toBe(0);
  });

  it("enforces 10,000 monthly quota on free tier and unlimited on pro", () => {
    expect(
      evaluateMonthlyQuota({ plan: "free", monthlyCount: 9999, monthlyLimit: 10000 })
    ).toEqual({ exceeded: false, remaining: 1 });

    expect(
      evaluateMonthlyQuota({ plan: "free", monthlyCount: 10000, monthlyLimit: 10000 })
    ).toEqual({ exceeded: true, remaining: 0 });

    expect(
      evaluateMonthlyQuota({ plan: "pro", monthlyCount: 250000, monthlyLimit: 10000 })
    ).toEqual({ exceeded: false, remaining: null });
  });
});
