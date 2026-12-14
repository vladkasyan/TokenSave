import { calculateTokenSavings } from "@/lib/calculator";
import { lookupModelPricing } from "@/lib/pricing";

export const MAX_PLAYGROUND_CHARS = 50_000;

export type PlaygroundStrategy =
  | "llmlingua-v2"
  | "rag-prune"
  | "ast-context-trim"
  | "json-to-csv";

export interface PlaygroundModelOption {
  id: string;
  label: string;
  providerLabel: string;
  model: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
  keyPlaceholder: string;
}

function buildModelOption(
  id: string,
  label: string,
  providerLabel: string,
  model: string,
  keyPlaceholder: string
): PlaygroundModelOption {
  const pricing = lookupModelPricing(model);
  return {
    id,
    label,
    providerLabel,
    model: pricing.modelPattern,
    inputCostPer1M: pricing.inputCostPer1M,
    outputCostPer1M: pricing.outputCostPer1M,
    keyPlaceholder,
  };
}

export const PLAYGROUND_MODELS: PlaygroundModelOption[] = [
  buildModelOption(
    "gpt-4o",
    "OpenAI GPT-4o",
    "OpenAI",
    "gpt-4o",
    "sk-proj-..."
  ),
  buildModelOption(
    "claude-3-7-sonnet",
    "Claude 3.7 Sonnet",
    "Anthropic",
    "claude-3-7-sonnet-latest",
    "sk-ant-..."
  ),
  buildModelOption(
    "gemini-2-5-pro",
    "Gemini 2.5 Pro",
    "Google",
    "gemini-2.5-pro",
    "AIza..."
  ),
  buildModelOption(
    "deepseek-v3",
    "DeepSeek V3",
    "DeepSeek",
    "deepseek-chat",
    "sk-..."
  ),
];

export interface PlaygroundStrategyMeta {
  id: PlaygroundStrategy;
  label: string;
  description: string;
}

export const PLAYGROUND_STRATEGIES: PlaygroundStrategyMeta[] = [
  {
    id: "llmlingua-v2",
    label: "llmlingua-v2",
    description: "Prunes filler phrasing & low-perplexity stop tokens",
  },
  {
    id: "rag-prune",
    label: "rag-prune",
    description: "Drops metadata headers & low-relevance retrieved chunks",
  },
  {
    id: "ast-context-trim",
    label: "ast-context-trim",
    description: "Strips license headers, comments, & debug noise",
  },
  {
    id: "json-to-csv",
    label: "json-to-csv",
    description: "Flattens repeated JSON keys into compact CSV rows",
  },
];

export interface PlaygroundPreset {
  id: string;
  label: string;
  recommendedStrategy: PlaygroundStrategy;
  prompt: string;
}

export const PLAYGROUND_PRESETS: PlaygroundPreset[] = [
  {
    id: "rag-context",
    label: "Long RAG Context",
    recommendedStrategy: "rag-prune",
    prompt: `[DOC_ID: kb-4821 | source: confluence/infra-runbook | indexed_at: 2026-11-18T09:12:00Z | author: platform-ops | score: 0.91]
Notice: Internal engineering runbook. Please review our standard company compliance guidelines and confidentiality footer before acting on operational instructions.
In our multi-region PostgreSQL architecture, the primary database cluster operates in us-east-1 with synchronous streaming replication to a hot standby replica located in us-east-2. Whenever automated health checks fail for three consecutive 10-second intervals, Patroni triggers an automatic leader election and promotes the standby replica within 30 seconds. The Recovery Time Objective (RTO) for regional database failover is strictly 45 seconds, and the Recovery Point Objective (RPO) is zero data loss under synchronous commit mode.

[DOC_ID: kb-1094 | source: confluence/office-onboarding | indexed_at: 2026-09-04T14:20:00Z | author: workplace-team | score: 0.31]
Welcome to the San Francisco office! Visitors should check in at the third-floor reception desk, where espresso machines, sparkling water, and standing desks are available throughout the open workspace area. Quarterly all-hands catering orders are finalized every Thursday afternoon by the workplace operations coordinator.

[DOC_ID: kb-4829 | source: confluence/api-gateway-ha | indexed_at: 2026-11-22T18:45:00Z | author: sre-oncall | score: 0.88]
Notice: Always verify DNS TTL propagation metrics in Datadog. Edge API proxy nodes run statelessly across 28 global regions with Anycast BGP routing. Connection draining takes 15 seconds on rolling deploys so in-flight Server-Sent Events streams finish cleanly without client resets.

Question: Based strictly on the retrieved infrastructure documentation above, what are our PostgreSQL failover RTO, RPO, and leader election timeout?`,
  },
  {
    id: "verbose-system",
    label: "Verbose System Prompt",
    recommendedStrategy: "llmlingua-v2",
    prompt: `You are an exceptionally helpful, thoughtful, and detail-oriented senior cloud reliability assistant. Please make sure that in order to provide the best possible experience for our engineering team, you always carefully read and thoroughly analyze every single detail of the user's request before responding. It is extremely important to note that under all circumstances you should remain polite, clear, and well-structured, and you should definitely avoid making any unfounded assumptions whatsoever. Furthermore, whenever you encounter deployment metrics, please take the time to double check all numeric figures and ensure that you explain them concisely and accurately for production readiness.

In fact, basically what we really need right now is a clean summary of why our checkout microservice p99 latency jumped from 140ms to 890ms after enabling uncached JWT JWKS verification on every incoming HTTP request, along with the top two immediate mitigations we should deploy today.`,
  },
  {
    id: "raw-json",
    label: "Raw JSON Array",
    recommendedStrategy: "json-to-csv",
    prompt: `Analyze the following production telemetry events and identify which service and optimization tag caused the latency spike and negative token savings:

[
  { "timestamp": "2026-12-14T10:01:00Z", "service": "rag-gateway", "model": "gpt-4o", "optimization_tag": "llmlingua-v2", "baseline_tokens": 5200, "actual_prompt_tokens": 2080, "latency_ms": 420, "status": 200 },
  { "timestamp": "2026-12-14T10:02:00Z", "service": "rag-gateway", "model": "gpt-4o", "optimization_tag": "llmlingua-v2", "baseline_tokens": 4900, "actual_prompt_tokens": 1960, "latency_ms": 395, "status": 200 },
  { "timestamp": "2026-12-14T10:03:00Z", "service": "support-bot", "model": "claude-3-7-sonnet-latest", "optimization_tag": "rag-prune", "baseline_tokens": 6400, "actual_prompt_tokens": 3100, "latency_ms": 510, "status": 200 },
  { "timestamp": "2026-12-14T10:04:00Z", "service": "code-reviewer", "model": "gpt-4o", "optimization_tag": "experimental-fewshot", "baseline_tokens": 1800, "actual_prompt_tokens": 2650, "latency_ms": 2480, "status": 200 },
  { "timestamp": "2026-12-14T10:05:00Z", "service": "code-reviewer", "model": "gpt-4o", "optimization_tag": "experimental-fewshot", "baseline_tokens": 1750, "actual_prompt_tokens": 2590, "latency_ms": 2610, "status": 429 },
  { "timestamp": "2026-12-14T10:06:00Z", "service": "rag-gateway", "model": "deepseek-chat", "optimization_tag": "llmlingua-v2", "baseline_tokens": 4100, "actual_prompt_tokens": 1640, "latency_ms": 340, "status": 200 },
  { "timestamp": "2026-12-14T10:07:00Z", "service": "support-bot", "model": "gemini-2.5-pro", "optimization_tag": "rag-prune", "baseline_tokens": 7200, "actual_prompt_tokens": 3380, "latency_ms": 480, "status": 200 },
  { "timestamp": "2026-12-14T10:08:00Z", "service": "rag-gateway", "model": "gpt-4o", "optimization_tag": "ast-context-trim", "baseline_tokens": 8600, "actual_prompt_tokens": 4730, "latency_ms": 460, "status": 200 }
]`,
  },
  {
    id: "code-review",
    label: "Code Review Context",
    recommendedStrategy: "ast-context-trim",
    prompt: `/*
 * Copyright (c) 2026 Acme Cloud Systems, Inc.
 * Licensed under the Apache License, Version 2.0.
 * File: src/api/verifyWebhook.ts
 * Description: Legacy webhook verifier refactored during Q4 security audit.
 */

import crypto from "node:crypto";

/**
 * Verifies an incoming webhook HMAC signature.
 * @param payload - Raw UTF-8 request body string
 * @param signatureHeader - Value from x-webhook-signature header
 * @param secret - Shared webhook signing secret
 * @returns boolean indicating whether signature matches
 */
export function verifyWebhookSignature(
  payload: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  // Check if header was actually provided by caller
  if (!signatureHeader) {
    console.log("[debug] missing signature header");
    return false;
  }

  // Compute expected digest using SHA-256 HMAC
  const expected = crypto
    .createHmac("sha256", secret)
    .update(payload, "utf8")
    .digest("hex");

  console.log("[debug] comparing digests", { len: expected.length });

  // Old non-constant-time check kept for reference:
  // return signatureHeader === expected;

  const a = Buffer.from(signatureHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

Question: Review this TypeScript webhook verifier for edge-case vulnerabilities or subtle format bugs.`,
  },
];

export interface DiffSegment {
  text: string;
  removed: boolean;
}

export interface CompressionDiffResult {
  baselineText: string;
  compressedText: string;
  baselineTokens: number;
  compressedTokens: number;
  tokensSaved: number;
  compressionRatio: number;
  usdSaved: number;
  baselineCostUsd: number;
  actualCostUsd: number;
  segments: DiffSegment[];
}

export function clampPlaygroundInput(raw: string): {
  text: string;
  truncated: boolean;
} {
  if (raw.length <= MAX_PLAYGROUND_CHARS) {
    return { text: raw, truncated: false };
  }
  return {
    text: raw.slice(0, MAX_PLAYGROUND_CHARS),
    truncated: true,
  };
}

export function estimatePromptTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // Approximate BPE tokenization (~3.8 chars/token plus JSON/punctuation density)
  const punctuationHits = (trimmed.match(/[{}\[\]":,;=()]/g) || []).length;
  return Math.max(1, Math.ceil(trimmed.length / 3.8 + punctuationHits * 0.12));
}

const FILLER_PHRASES: RegExp[] = [
  /\bplease make sure that\b/gi,
  /\bit is (?:extremely |very )?important to note that\b/gi,
  /\bunder all circumstances\b/gi,
  /\bin order to\b/gi,
  /\bplease take the time to\b/gi,
  /\bcarefully and thoroughly\b/gi,
  /\bas much as possible\b/gi,
  /\bwhatsoever\b/gi,
  /\bexceptionally\b/gi,
  /\bactually\b/gi,
  /\bbasically\b/gi,
  /\breally\b/gi,
  /\bdefinitely\b/gi,
  /\bfurthermore,?\b/gi,
  /\bplease\b/gi,
];

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "that",
  "which",
  "very",
  "quite",
  "rather",
  "just",
  "simply",
  "every",
  "single",
  "all",
  "also",
  "moreover",
  "additionally",
  "being",
  "having",
  "would",
  "should",
  "could",
  "throughout",
]);

function pruneStopWordsToTarget(
  text: string,
  targetTokens: number,
  aggressiveness: number
): string {
  const lines = text.split("\n");
  const lastLineIndex = lines.length - 1;
  const outputLines: string[] = [];

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    // Preserve the final question/instruction line cleanly
    if (
      li === lastLineIndex &&
      /^(question|task|prompt|review|analyze)/i.test(line.trim())
    ) {
      outputLines.push(line.trim());
      continue;
    }

    const words = line.split(/(\s+)/);
    const kept: string[] = [];
    let droppedCount = 0;

    for (let wi = 0; wi < words.length; wi++) {
      const token = words[wi];
      if (/^\s+$/.test(token)) {
        if (kept.length > 0 && !/^\s+$/.test(kept[kept.length - 1])) {
          kept.push(" ");
        }
        continue;
      }

      const clean = token.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
      const hasDigitOrSymbol = /[0-9_/.:=<>[\]{}]/.test(token);
      const keepScore = ((wi * 7 + li * 3) % 10) / 10;

      if (
        !hasDigitOrSymbol &&
        STOP_WORDS.has(clean) &&
        aggressiveness >= 0.25 &&
        keepScore < aggressiveness
      ) {
        droppedCount++;
        continue;
      }

      kept.push(token);
    }

    const rebuilt = kept.join("").trim();
    if (rebuilt || droppedCount === 0) {
      outputLines.push(rebuilt);
    }
  }

  let result = outputLines
    .filter((l, idx, arr) => l !== "" || (idx > 0 && arr[idx - 1] !== ""))
    .join("\n")
    .trim();

  // If still above targetTokens at high slider values, trim low-salience middle words
  if (estimatePromptTokens(result) > targetTokens && aggressiveness >= 0.55) {
    const parts = result.split("\n");
    const lastIdx = parts.length - 1;
    result = parts
      .map((line, idx) => {
        if (idx === lastIdx) return line;
        const words = line.split(/\s+/);
        if (words.length <= 8) return line;
        return words
          .filter((w, wi) => {
            if (/[0-9A-Z_/.:=-]/.test(w) || w.length >= 7) return true;
            return wi % 3 !== 1;
          })
          .join(" ");
      })
      .join("\n");
  }

  return result;
}

function applyLlmlinguaPass(text: string, strength: number): string {
  let out = text;
  for (const pattern of FILLER_PHRASES) {
    out = out.replace(pattern, "");
  }
  out = out.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const targetTokens = Math.max(
    1,
    Math.round(estimatePromptTokens(text) * (1 - strength))
  );
  return pruneStopWordsToTarget(out, targetTokens, strength);
}

function applyRagPrunePass(text: string, strength: number): string {
  const lines = text.split("\n");
  // Extract keywords from final Question/Prompt line to score relevance
  const queryLine =
    [...lines].reverse().find((l) => l.trim().length > 0) || "";
  const queryWords = new Set(
    queryLine
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
  );

  const keptLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Strip verbose chunk metadata & legal boilerplate notices
    if (/^\[DOC_ID:/i.test(trimmed) || /^Notice:/i.test(trimmed)) {
      continue;
    }

    const sentences = trimmed.split(/(?<=[.!?])\s+/);
    if (sentences.length > 1 && i < lines.length - 1) {
      const scored = sentences.map((s) => {
        const tokens = s.toLowerCase().split(/[^a-z0-9]+/);
        let score = tokens.reduce(
          (acc, t) => acc + (queryWords.has(t) ? 2 : 0),
          0
        );
        if (/\d/.test(s)) score += 1;
        return { s, score };
      });
      const minScore = strength >= 0.5 ? 2 : 1;
      const filtered = scored
        .filter((item) => item.score >= minScore)
        .map((item) => item.s);
      if (filtered.length > 0) {
        keptLines.push(filtered.join(" "));
      }
    } else {
      keptLines.push(trimmed);
    }
  }

  let out = keptLines.join("\n").trim();
  if (!out) out = text.trim();
  const targetTokens = Math.max(
    1,
    Math.round(estimatePromptTokens(text) * (1 - strength))
  );
  return pruneStopWordsToTarget(out, targetTokens, strength * 0.75);
}

function applyAstTrimPass(text: string, strength: number): string {
  // Strip /* ... */ block comments, // single-line comments, and console.log debug lines
  let out = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const keptLines = out
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (!t) return false;
      if (t.startsWith("//")) return false;
      if (t.startsWith("#") && strength >= 0.45 && !t.startsWith("#!")) {
        return false;
      }
      if (/^console\.(log|debug|info)\(/.test(t)) return false;
      return true;
    })
    .map((line) => (strength >= 0.45 ? line.replace(/\s{2,}/g, " ").trimEnd() : line));

  out = keptLines.join("\n").trim();
  if (!out) out = text.trim();

  if (strength >= 0.55) {
    // Collapse single-line short function signatures/braces whitespace
    out = out.replace(/\n{2,}/g, "\n");
  }
  return out;
}

function convertObjectArrayToCsv(arr: Array<Record<string, unknown>>): string {
  if (arr.length === 0) return "";
  const headers = Array.from(
    new Set(arr.flatMap((obj) => Object.keys(obj)))
  );
  const rows = [headers.join(",")];
  for (const obj of arr) {
    const vals = headers.map((h) => {
      const v = obj[h];
      if (v === null || v === undefined) return "";
      const str = typeof v === "object" ? JSON.stringify(v) : String(v);
      return str.includes(",") || str.includes('"')
        ? `"${str.replace(/"/g, '""')}"`
        : str;
    });
    rows.push(vals.join(","));
  }
  return rows.join("\n");
}

function applyJsonToCsvPass(
  text: string,
  strength: number
): { compressed: string; convertedJsonBlock: boolean } {
  const startIdx = text.indexOf("[");
  const endIdx = text.lastIndexOf("]");

  if (startIdx !== -1 && endIdx > startIdx) {
    const candidate = text.slice(startIdx, endIdx + 1);
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed.every(
          (item) => typeof item === "object" && item !== null && !Array.isArray(item)
        )
      ) {
        const csv = convertObjectArrayToCsv(
          parsed as Array<Record<string, unknown>>
        );
        const prefix = text.slice(0, startIdx).trim();
        const suffix = text.slice(endIdx + 1).trim();
        const compactPrefix = prefix
          ? applyLlmlinguaPass(prefix, Math.min(0.4, strength))
          : "";
        const combined = [compactPrefix, csv, suffix]
          .filter(Boolean)
          .join("\n\n");
        return { compressed: combined, convertedJsonBlock: true };
      }
    } catch {
      // Fall back to JSON whitespace minification below
    }
  }

  // Fallback minification if JSON is an object or partial snippet
  const minified = text
    .replace(/\s*\n\s*/g, " ")
    .replace(/:\s+/g, ":")
    .replace(/,\s+/g, ",")
    .replace(/\s{2,}/g, " ")
    .trim();
  return {
    compressed: pruneStopWordsToTarget(
      minified,
      Math.max(1, Math.round(estimatePromptTokens(text) * (1 - strength))),
      strength * 0.5
    ),
    convertedJsonBlock: false,
  };
}

function buildTokenDiffSegments(
  original: string,
  compressed: string
): DiffSegment[] {
  if (!original.trim()) return [];
  // Keep rendering fast for huge inputs (up to 50,000 chars) by diffing per-line
  if (original.length > 12_000) {
    const keptLines = new Set(
      compressed.split("\n").map((l) => l.trim()).filter(Boolean)
    );
    const segments: DiffSegment[] = [];
    for (const line of original.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      segments.push({
        text: `${line}\n`,
        removed: !keptLines.has(trimmed),
      });
    }
    return segments;
  }

  const origWords = original.split(/(\s+)/);
  const compWords = compressed
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const segments: DiffSegment[] = [];
  let compIdx = 0;

  for (const part of origWords) {
    if (/^\s+$/.test(part)) {
      segments.push({ text: part, removed: false });
      continue;
    }
    if (!part) continue;

    // Look ahead slightly in compressed tokens so small rewrites stay aligned
    let matchedOffset = -1;
    for (let look = 0; look < 6 && compIdx + look < compWords.length; look++) {
      if (compWords[compIdx + look] === part) {
        matchedOffset = look;
        break;
      }
    }

    if (matchedOffset !== -1) {
      compIdx += matchedOffset + 1;
      segments.push({ text: part, removed: false });
    } else {
      segments.push({ text: part, removed: true });
    }
  }

  // Merge adjacent segments with the same removed status
  const merged: DiffSegment[] = [];
  for (const seg of segments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.removed === seg.removed) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

export function compressPromptWithDiff(
  rawText: string,
  strategy: PlaygroundStrategy,
  targetReductionPct: number,
  model: string = "gpt-4o"
): CompressionDiffResult {
  const { text: baselineText } = clampPlaygroundInput(rawText);
  const clampedTarget = Math.min(70, Math.max(20, targetReductionPct));
  const strength = clampedTarget / 100;

  if (!baselineText.trim()) {
    return {
      baselineText,
      compressedText: "",
      baselineTokens: 0,
      compressedTokens: 0,
      tokensSaved: 0,
      compressionRatio: 0,
      usdSaved: 0,
      baselineCostUsd: 0,
      actualCostUsd: 0,
      segments: [],
    };
  }

  let compressedText = baselineText;
  let convertedJsonBlock = false;

  switch (strategy) {
    case "rag-prune":
      compressedText = applyRagPrunePass(baselineText, strength);
      break;
    case "ast-context-trim":
      compressedText = applyAstTrimPass(baselineText, strength);
      break;
    case "json-to-csv": {
      const res = applyJsonToCsvPass(baselineText, strength);
      compressedText = res.compressed;
      convertedJsonBlock = res.convertedJsonBlock;
      break;
    }
    case "llmlingua-v2":
    default:
      compressedText = applyLlmlinguaPass(baselineText, strength);
      break;
  }

  const baselineTokens = estimatePromptTokens(baselineText);
  const compressedTokens = Math.min(
    baselineTokens,
    estimatePromptTokens(compressedText)
  );

  const savings = calculateTokenSavings({
    model,
    baselineTokensInput: baselineTokens,
    actualPromptTokens: compressedTokens,
    completionTokens: 120,
    optimizationTag: strategy,
  });

  let segments: DiffSegment[];
  if (convertedJsonBlock) {
    segments = [
      {
        text: `// Removed JSON boilerplate & repeated property keys\n`,
        removed: true,
      },
      {
        text: compressedText,
        removed: false,
      },
    ];
  } else {
    segments = buildTokenDiffSegments(baselineText, compressedText);
  }

  return {
    baselineText,
    compressedText,
    baselineTokens: savings.baselineTokens,
    compressedTokens: savings.actualPromptTokens,
    tokensSaved: savings.tokensSaved,
    compressionRatio: savings.compressionRatio,
    usdSaved: savings.usdSaved,
    baselineCostUsd: savings.baselineCostUsd,
    actualCostUsd: savings.actualCostUsd,
    segments,
  };
}

export function buildSimulatedCompletion(params: {
  prompt: string;
  modelLabel: string;
  strategy: PlaygroundStrategy;
  tokensSaved: number;
  compressionRatio: number;
}): string {
  const lower = params.prompt.toLowerCase();
  if (lower.includes("patroni") || lower.includes("rto") || lower.includes("rpo")) {
    return [
      `[${params.modelLabel} · Simulated Demo Response]`,
      "",
      "Based on the pruned infrastructure context:",
      "- **PostgreSQL Failover RTO:** 45 seconds (regional failover)",
      "- **Recovery Point Objective (RPO):** Zero data loss (synchronous streaming replication)",
      "- **Leader Election Trigger:** 3 consecutive 10-second health-check failures (~30s standby promotion)",
      "",
      `TokenSave logged ${params.tokensSaved.toLocaleString()} tokens saved (${params.compressionRatio}% reduction) via \`${params.strategy}\` with zero quality loss on key SLA facts.`,
    ].join("\n");
  }

  if (lower.includes("webhook") || lower.includes("timingSafeequal".toLowerCase())) {
    return [
      `[${params.modelLabel} · Simulated Demo Response]`,
      "",
      "Code review findings on `verifyWebhookSignature`:",
      "1. **Missing `sha256=` prefix normalization:** Many webhook senders prepend `sha256=` or `v1=`; raw equality fails unless normalized cleanly before `Buffer.from`.",
      "2. **Hex vs. UTF-8 comparison:** Comparing `Buffer.from(signatureHeader, 'hex')` avoids case-sensitivity mismatches on hex signatures before `crypto.timingSafeEqual`.",
      "",
      `AST comment/debug pruning saved ${params.tokensSaved.toLocaleString()} tokens (${params.compressionRatio}%) while preserving 100% of executable TypeScript AST.`,
    ].join("\n");
  }

  if (lower.includes("experimental-fewshot") || lower.includes("baseline_tokens")) {
    return [
      `[${params.modelLabel} · Simulated Demo Response]`,
      "",
      "Telemetry anomaly summary:",
      "- **Root Cause:** `code-reviewer` using `experimental-fewshot` expanded prompts from ~1,800 to 2,650 tokens (negative compression) and spiked latency to `2,480–2,610ms` with HTTP `429`.",
      "- **Top Performer:** `llmlingua-v2` on `rag-gateway` consistently compressed inputs by ~60% at `<425ms` latency.",
      "",
      `JSON-to-CSV flattening saved ${params.tokensSaved.toLocaleString()} input tokens (${params.compressionRatio}%) without altering numeric telemetry fields.`,
    ].join("\n");
  }

  return [
    `[${params.modelLabel} · Simulated Demo Response]`,
    "",
    "Concise analysis from your compressed prompt:",
    "1. Removing repeated JWT JWKS network fetches eliminates tail-latency spikes—enable in-memory JWKS key caching (5–15 min TTL) immediately.",
    "2. Enforce an upstream connection pool + circuit breaker so auth checks degrade gracefully under burst load.",
    "",
    `TokenSave proxy verified ${params.tokensSaved.toLocaleString()} tokens saved (${params.compressionRatio}% reduction) with tag \`${params.strategy}\`.`,
  ].join("\n");
}
