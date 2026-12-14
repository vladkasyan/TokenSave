import { sha256Hex } from "@/lib/crypto";
import type {
  ApiKeyRecord,
  ProjectRecord,
  RequestLogRecord,
  UserRecord,
} from "@/lib/types";
import pricingConfig from "@/config/model-pricing.json";

export const DEMO_USER_ID = "user_demo_tokensave";
export const DEMO_PROJECT_ID = "proj_demo_rag_prod";
export const DEMO_API_KEY_ID = "key_demo_live_01";
export const DEMO_RAW_API_KEY = "ts_live_demo_9f8a7b6c5d4e3f2a1b0c";

export interface LocalDatabaseState {
  users: UserRecord[];
  projects: ProjectRecord[];
  apiKeys: ApiKeyRecord[];
  requestLogs: RequestLogRecord[];
}

function createPrng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

interface StrategyProfile {
  tag: string;
  weight: number;
  minRatio: number;
  maxRatio: number;
  minBaseTokens: number;
  maxBaseTokens: number;
  errorRate: number;
}

const STRATEGIES: StrategyProfile[] = [
  {
    tag: "llmlingua-v2",
    weight: 0.34,
    minRatio: 0.52,
    maxRatio: 0.65,
    minBaseTokens: 3200,
    maxBaseTokens: 11500,
    errorRate: 0.0,
  },
  {
    tag: "rag-prune",
    weight: 0.28,
    minRatio: 0.38,
    maxRatio: 0.51,
    minBaseTokens: 2800,
    maxBaseTokens: 9600,
    errorRate: 0.015,
  },
  {
    tag: "ast-context-trim",
    weight: 0.18,
    minRatio: 0.31,
    maxRatio: 0.44,
    minBaseTokens: 4000,
    maxBaseTokens: 14000,
    errorRate: 0.0,
  },
  {
    tag: "semantic-dedup",
    weight: 0.12,
    minRatio: 0.22,
    maxRatio: 0.36,
    minBaseTokens: 2000,
    maxBaseTokens: 7400,
    errorRate: 0.02,
  },
  {
    tag: "v1-baseline",
    weight: 0.08,
    minRatio: 0,
    maxRatio: 0,
    minBaseTokens: 3500,
    maxBaseTokens: 8200,
    errorRate: 0.0,
  },
];

const MODEL_WEIGHTS = [
  { model: "gpt-4o", provider: "openai", weight: 0.42 },
  { model: "claude-3-7-sonnet-latest", provider: "anthropic", weight: 0.28 },
  { model: "gpt-4o-mini", provider: "openai", weight: 0.18 },
  { model: "deepseek-chat", provider: "deepseek", weight: 0.12 },
];

function pickWeighted<T extends { weight: number }>(items: T[], rand: () => number): T {
  const r = rand();
  let acc = 0;
  for (const item of items) {
    acc += item.weight;
    if (r <= acc) return item;
  }
  return items[items.length - 1];
}

function getPricing(model: string) {
  const found = pricingConfig.models.find((m) => m.modelPattern === model);
  return (
    found ?? {
      modelPattern: model,
      displayName: model,
      provider: "openai",
      inputCostPer1M: 2.5,
      outputCostPer1M: 10.0,
    }
  );
}

export async function generateSeedDatabaseState(
  nowMs: number = Date.now()
): Promise<LocalDatabaseState> {
  const demoKeyHash = await sha256Hex(DEMO_RAW_API_KEY);
  const createdAt = new Date(nowMs - 32 * 24 * 3600 * 1000).toISOString();

  const users: UserRecord[] = [
    {
      id: DEMO_USER_ID,
      email: "alex@acme.dev",
      name: "Alex Rivera",
      passwordHash: null,
      plan: "free",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      createdAt,
    },
  ];

  const projects: ProjectRecord[] = [
    {
      id: DEMO_PROJECT_ID,
      userId: DEMO_USER_ID,
      name: "Production RAG Pipeline",
      slug: "production-rag-pipeline",
      encryptedProviderKey: null,
      defaultProvider: "openai",
      monthlyRequestLimit: 10000,
      createdAt,
    },
  ];

  const apiKeys: ApiKeyRecord[] = [
    {
      id: DEMO_API_KEY_ID,
      projectId: DEMO_PROJECT_ID,
      name: "Production Proxy Key",
      keyPrefix: "ts_live_demo_",
      keyHash: demoKeyHash,
      rawKeyPreview: "ts_live_demo...1b0c",
      isActive: true,
      lastUsedAt: new Date(nowMs - 3 * 60 * 1000).toISOString(),
      createdAt,
    },
    {
      id: "key_demo_staging_02",
      projectId: DEMO_PROJECT_ID,
      name: "CI Evaluation Runner",
      keyPrefix: "ts_live_ci8a",
      keyHash: await sha256Hex("ts_live_ci8a71e092bc41f009214e3a"),
      rawKeyPreview: "ts_live_ci8a...4e3a",
      isActive: true,
      lastUsedAt: new Date(nowMs - 4 * 3600 * 1000).toISOString(),
      createdAt: new Date(nowMs - 14 * 24 * 3600 * 1000).toISOString(),
    },
  ];

  const rand = createPrng(42026);
  const requestLogs: RequestLogRecord[] = [];
  const totalLogs = 185;

  for (let i = 0; i < totalLogs; i++) {
    // 45 logs in last 24h, 65 in last 2-7d, 75 in 8-30d so every filter window feels rich
    let ageMs: number;
    if (i < 45) {
      ageMs = Math.floor((i / 45) * 24 * 3600 * 1000 + rand() * 900_000);
    } else if (i < 110) {
      const idx = i - 45;
      ageMs = 24 * 3600 * 1000 + Math.floor((idx / 65) * 6 * 24 * 3600 * 1000);
    } else {
      const idx = i - 110;
      ageMs = 7 * 24 * 3600 * 1000 + Math.floor((idx / 75) * 23 * 24 * 3600 * 1000);
    }

    const strategy = pickWeighted(STRATEGIES, rand);
    const modelChoice = pickWeighted(MODEL_WEIGHTS, rand);
    const pricing = getPricing(modelChoice.model);

    const baselineTokens = Math.round(
      strategy.minBaseTokens + rand() * (strategy.maxBaseTokens - strategy.minBaseTokens)
    );
    const ratio =
      strategy.minRatio + rand() * (strategy.maxRatio - strategy.minRatio);
    const actualPromptTokens = Math.max(
      120,
      Math.round(baselineTokens * (1 - ratio))
    );
    const completionTokens = Math.round(180 + rand() * 520);
    const tokensSaved = Math.max(0, baselineTokens - actualPromptTokens);
    const compressionRatio =
      baselineTokens > 0
        ? Number(((tokensSaved / baselineTokens) * 100).toFixed(2))
        : 0;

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

    const isError = rand() < strategy.errorRate;
    const isStreaming = rand() > 0.35;
    const proxyOverheadMs = Math.round(2 + rand() * 6);
    const latencyMs = Math.round(420 + rand() * 1450);

    requestLogs.push({
      id: `log_seed_${String(i + 1).padStart(4, "0")}`,
      projectId: DEMO_PROJECT_ID,
      apiKeyId: i % 5 === 0 ? "key_demo_staging_02" : DEMO_API_KEY_ID,
      model: modelChoice.model,
      provider: modelChoice.provider,
      optimizationTag: strategy.tag,
      baselineTokens,
      actualPromptTokens,
      completionTokens,
      tokensSaved,
      compressionRatio,
      baselineCostUsd,
      actualCostUsd,
      usdSaved,
      latencyMs,
      proxyOverheadMs,
      isStreaming,
      statusCode: isError ? 502 : 200,
      createdAt: new Date(nowMs - ageMs).toISOString(),
    });
  }

  requestLogs.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    users,
    projects,
    apiKeys,
    requestLogs,
  };
}
