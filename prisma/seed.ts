import crypto from "node:crypto";
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";

const DEMO_USER_ID = "user_demo_tokensave";
const DEMO_PROJECT_ID = "proj_demo_rag_prod";
const DEMO_API_KEY_ID = "key_demo_live_01";
const DEMO_RAW_API_KEY = "ts_live_demo_9f8a7b6c5d4e3f2a1b0c";

interface PricingModelRow {
  modelPattern: string;
  displayName: string;
  provider: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function loadEnvFileIfExists(filePath: string): void {
  if (!existsSync(filePath)) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const raw = require("node:fs").readFileSync(filePath, "utf8") as string;
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable optional env files
  }
}

function createPrng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function pickWeighted<T extends { weight: number }>(
  items: T[],
  rand: () => number
): T {
  const r = rand();
  let acc = 0;
  for (const item of items) {
    acc += item.weight;
    if (r <= acc) return item;
  }
  return items[items.length - 1];
}

async function buildSeedPayload(models: PricingModelRow[]) {
  const nowMs = Date.now();
  const createdAt = new Date(nowMs - 32 * 24 * 3600 * 1000).toISOString();

  const strategies = [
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

  const modelWeights = [
    { model: "gpt-4o", provider: "openai", weight: 0.42 },
    { model: "claude-3-7-sonnet-latest", provider: "anthropic", weight: 0.28 },
    { model: "gpt-4o-mini", provider: "openai", weight: 0.18 },
    { model: "deepseek-chat", provider: "deepseek", weight: 0.12 },
  ];

  const rand = createPrng(42026);
  const requestLogs = [];
  const totalLogs = 185;

  for (let i = 0; i < totalLogs; i++) {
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

    const strategy = pickWeighted(strategies, rand);
    const modelChoice = pickWeighted(modelWeights, rand);
    const pricing = models.find((m) => m.modelPattern === modelChoice.model) ?? {
      inputCostPer1M: 2.5,
      outputCostPer1M: 10.0,
    };

    const baselineTokens = Math.round(
      strategy.minBaseTokens +
        rand() * (strategy.maxBaseTokens - strategy.minBaseTokens)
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
    const usdSaved = Number(
      Math.max(0, baselineCostUsd - actualCostUsd).toFixed(6)
    );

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
      latencyMs: Math.round(420 + rand() * 1450),
      proxyOverheadMs: Math.round(2 + rand() * 6),
      isStreaming: rand() > 0.35,
      statusCode: rand() < strategy.errorRate ? 502 : 200,
      createdAt: new Date(nowMs - ageMs).toISOString(),
    });
  }

  requestLogs.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    users: [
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
    ],
    projects: [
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
    ],
    apiKeys: [
      {
        id: DEMO_API_KEY_ID,
        projectId: DEMO_PROJECT_ID,
        name: "Production Proxy Key",
        keyPrefix: "ts_live_demo_",
        keyHash: sha256Hex(DEMO_RAW_API_KEY),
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
        keyHash: sha256Hex("ts_live_ci8a71e092bc41f009214e3a"),
        rawKeyPreview: "ts_live_ci8a...4e3a",
        isActive: true,
        lastUsedAt: new Date(nowMs - 4 * 3600 * 1000).toISOString(),
        createdAt: new Date(nowMs - 14 * 24 * 3600 * 1000).toISOString(),
      },
    ],
    requestLogs,
  };
}

async function main() {
  loadEnvFileIfExists(path.join(process.cwd(), ".env"));
  loadEnvFileIfExists(path.join(process.cwd(), ".env.local"));

  const pricingPath = path.join(
    process.cwd(),
    "src",
    "config",
    "model-pricing.json"
  );
  const pricingJson = JSON.parse(await fs.readFile(pricingPath, "utf8")) as {
    models: PricingModelRow[];
  };
  const state = await buildSeedPayload(pricingJson.models);

  // Always refresh local zero-config JSON store as well
  const dbDir = path.join(process.cwd(), ".tokensave");
  await fs.mkdir(dbDir, { recursive: true });
  await fs.writeFile(
    path.join(dbDir, "db.json"),
    JSON.stringify(state, null, 2),
    "utf8"
  );
  console.log(
    `Seeded local JSON store with ${state.requestLogs.length} request logs.`
  );

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
    try {
      for (const m of pricingJson.models) {
        await prisma.modelPricing.upsert({
          where: { modelPattern: m.modelPattern },
          update: {
            displayName: m.displayName,
            provider: m.provider,
            inputCostPer1M: m.inputCostPer1M,
            outputCostPer1M: m.outputCostPer1M,
          },
          create: {
            modelPattern: m.modelPattern,
            displayName: m.displayName,
            provider: m.provider,
            inputCostPer1M: m.inputCostPer1M,
            outputCostPer1M: m.outputCostPer1M,
          },
        });
      }

      const demoUserSeed = state.users[0];
      let userRow =
        (await prisma.user.findUnique({ where: { id: DEMO_USER_ID } })) ??
        (await prisma.user.findUnique({ where: { email: demoUserSeed.email } }));
      if (!userRow) {
        userRow = await prisma.user.create({
          data: {
            id: demoUserSeed.id,
            email: demoUserSeed.email,
            name: demoUserSeed.name,
            passwordHash: demoUserSeed.passwordHash,
            plan: demoUserSeed.plan,
            createdAt: new Date(demoUserSeed.createdAt),
          },
        });
      }

      const demoProjectSeed = state.projects[0];
      let projectRow =
        (await prisma.project.findUnique({ where: { id: DEMO_PROJECT_ID } })) ??
        (await prisma.project.findFirst({
          where: { userId: userRow.id, slug: demoProjectSeed.slug },
        })) ??
        (await prisma.project.findFirst({
          where: { userId: userRow.id },
          orderBy: { createdAt: "asc" },
        }));
      if (!projectRow) {
        projectRow = await prisma.project.create({
          data: {
            id: demoProjectSeed.id,
            userId: userRow.id,
            name: demoProjectSeed.name,
            slug: demoProjectSeed.slug,
            defaultProvider: demoProjectSeed.defaultProvider,
            monthlyRequestLimit: demoProjectSeed.monthlyRequestLimit,
            createdAt: new Date(demoProjectSeed.createdAt),
          },
        });
      }

      const primaryKey = state.apiKeys[0];
      const upsertedPrimary = await prisma.apiKey.upsert({
        where: { keyHash: primaryKey.keyHash },
        update: { isActive: true, projectId: projectRow.id },
        create: {
          id: primaryKey.id,
          projectId: projectRow.id,
          name: primaryKey.name,
          keyPrefix: primaryKey.keyPrefix,
          keyHash: primaryKey.keyHash,
          rawKeyPreview: primaryKey.rawKeyPreview,
          isActive: true,
          lastUsedAt: primaryKey.lastUsedAt
            ? new Date(primaryKey.lastUsedAt)
            : new Date(),
          createdAt: new Date(primaryKey.createdAt),
        },
      });

      const stagingKey = state.apiKeys[1];
      await prisma.apiKey.upsert({
        where: { keyHash: stagingKey.keyHash },
        update: {},
        create: {
          id: stagingKey.id,
          projectId: projectRow.id,
          name: stagingKey.name,
          keyPrefix: stagingKey.keyPrefix,
          keyHash: stagingKey.keyHash,
          rawKeyPreview: stagingKey.rawKeyPreview,
          isActive: stagingKey.isActive,
          lastUsedAt: stagingKey.lastUsedAt
            ? new Date(stagingKey.lastUsedAt)
            : null,
          createdAt: new Date(stagingKey.createdAt),
        },
      });

      const logCount = await prisma.requestLog.count({
        where: { projectId: projectRow.id },
      });
      if (logCount === 0) {
        await prisma.requestLog.createMany({
          data: state.requestLogs.map((l) => ({
            id: l.id,
            projectId: projectRow.id,
            apiKeyId: l.apiKeyId === DEMO_API_KEY_ID ? upsertedPrimary.id : null,
            model: l.model,
            provider: l.provider,
            optimizationTag: l.optimizationTag,
            baselineTokens: l.baselineTokens,
            actualPromptTokens: l.actualPromptTokens,
            completionTokens: l.completionTokens,
            tokensSaved: l.tokensSaved,
            compressionRatio: l.compressionRatio,
            baselineCostUsd: l.baselineCostUsd,
            actualCostUsd: l.actualCostUsd,
            usdSaved: l.usdSaved,
            latencyMs: l.latencyMs,
            proxyOverheadMs: l.proxyOverheadMs,
            isStreaming: l.isStreaming,
            statusCode: l.statusCode,
            createdAt: new Date(l.createdAt),
          })),
          skipDuplicates: true,
        });
      }

      console.log(
        `Seeded PostgreSQL (Prisma) demo workspace (${demoUserSeed.email}) and active demo key hash.`
      );
      return;
    } finally {
      await prisma.$disconnect();
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (supabaseUrl && supabaseServiceKey) {
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const demoUserSeed = state.users[0];
    await supabase.from("users").upsert(
      {
        id: demoUserSeed.id,
        email: demoUserSeed.email,
        name: demoUserSeed.name,
        password_hash: demoUserSeed.passwordHash,
        plan: demoUserSeed.plan,
        created_at: demoUserSeed.createdAt,
      },
      { onConflict: "email", ignoreDuplicates: true }
    );

    const { data: userRow } = await supabase
      .from("users")
      .select("id")
      .eq("email", demoUserSeed.email)
      .maybeSingle();
    const userId = String(userRow?.id ?? demoUserSeed.id);

    const demoProjectSeed = state.projects[0];
    await supabase.from("projects").upsert(
      {
        id: demoProjectSeed.id,
        user_id: userId,
        name: demoProjectSeed.name,
        slug: demoProjectSeed.slug,
        default_provider: demoProjectSeed.defaultProvider,
        monthly_request_limit: demoProjectSeed.monthlyRequestLimit,
        created_at: demoProjectSeed.createdAt,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );

    const { data: projRows } = await supabase
      .from("projects")
      .select("id")
      .eq("user_id", userId)
      .limit(1);
    const projectId = String(projRows?.[0]?.id ?? demoProjectSeed.id);

    const primaryKey = state.apiKeys[0];
    await supabase.from("api_keys").upsert(
      {
        id: primaryKey.id,
        project_id: projectId,
        name: primaryKey.name,
        key_prefix: primaryKey.keyPrefix,
        key_hash: primaryKey.keyHash,
        raw_key_preview: primaryKey.rawKeyPreview,
        is_active: true,
        last_used_at: primaryKey.lastUsedAt,
        created_at: primaryKey.createdAt,
      },
      { onConflict: "key_hash" }
    );

    const { count } = await supabase
      .from("request_logs")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId);

    if (!count) {
      await supabase.from("request_logs").upsert(
        state.requestLogs.map((l) => ({
          id: l.id,
          project_id: projectId,
          api_key_id: l.apiKeyId === DEMO_API_KEY_ID ? primaryKey.id : null,
          model: l.model,
          provider: l.provider,
          optimization_tag: l.optimizationTag,
          baseline_tokens: l.baselineTokens,
          actual_prompt_tokens: l.actualPromptTokens,
          completion_tokens: l.completionTokens,
          tokens_saved: l.tokensSaved,
          compression_ratio: l.compressionRatio,
          baseline_cost_usd: l.baselineCostUsd,
          actual_cost_usd: l.actualCostUsd,
          usd_saved: l.usdSaved,
          latency_ms: l.latencyMs,
          proxy_overhead_ms: l.proxyOverheadMs,
          is_streaming: l.isStreaming,
          status_code: l.statusCode,
          created_at: l.createdAt,
        })),
        { onConflict: "id", ignoreDuplicates: true }
      );
    }

    console.log(
      `Seeded Supabase REST demo workspace (${demoUserSeed.email}) and active demo key hash.`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
