import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pricingConfig from "@/config/model-pricing.json";
import {
  decryptSecret,
  encryptSecret,
  generateRandomHex,
  maskApiKey,
  sha256Hex,
  timingSafeEqualStrings,
} from "@/lib/crypto";
import { getPrismaClient } from "@/lib/db/prisma";
import {
  DEMO_API_KEY_ID,
  DEMO_PROJECT_ID,
  DEMO_RAW_API_KEY,
  DEMO_USER_ID,
  generateSeedDatabaseState,
  type LocalDatabaseState,
} from "@/lib/db/seed-data";
import type {
  ApiKeyRecord,
  DashboardResponse,
  ModelPricingEntry,
  ProjectRecord,
  ProjectSummary,
  RequestLogRecord,
  TagBreakdownRow,
  TimeRange,
  TimeSeriesPoint,
  UpstreamProvider,
  UserPlan,
  UserRecord,
} from "@/lib/types";

const MEMORY_CACHE_BY_PATH = new Map<string, LocalDatabaseState>();
let writeQueue: Promise<void> = Promise.resolve();
let demoSeedPrismaInFlight: Promise<void> | null = null;
let demoSeedSupabaseInFlight: Promise<void> | null = null;

function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY
  );
}

export function getDbPaths(): { dir: string; file: string } {
  const override = process.env.TOKENSAVE_DB_PATH?.trim();
  if (override) {
    return {
      dir: path.dirname(override),
      file: override,
    };
  }
  const dir = isServerlessRuntime()
    ? path.join(os.tmpdir(), "tokensave")
    : path.join(process.cwd(), ".tokensave");
  return {
    dir,
    file: path.join(dir, "db.json"),
  };
}

export class ProjectAccessError extends Error {
  readonly statusCode: 403 | 404;
  constructor(message: string, statusCode: 403 | 404) {
    super(message);
    this.name = "ProjectAccessError";
    this.statusCode = statusCode;
  }
}

export function sanitizeProjectName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 2 || cleaned.length > 60) {
    throw new Error("Project name must be between 2 and 60 characters.");
  }
  return cleaned;
}

function getSupabaseClient(): SupabaseClient | null {
  if (process.env.TOKENSAVE_DB_PATH?.trim()) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRole) return null;
  return createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function isReadOnlyFsError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "EROFS" || code === "EACCES" || code === "EPERM";
}

async function readLocalDb(): Promise<LocalDatabaseState> {
  const { file } = getDbPaths();
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as LocalDatabaseState;
    if (
      Array.isArray(parsed.users) &&
      Array.isArray(parsed.projects) &&
      Array.isArray(parsed.apiKeys) &&
      Array.isArray(parsed.requestLogs)
    ) {
      MEMORY_CACHE_BY_PATH.set(file, parsed);
      return parsed;
    }
  } catch {
    const cached = MEMORY_CACHE_BY_PATH.get(file);
    if (cached) {
      return cached;
    }
  }

  const seeded = await generateSeedDatabaseState();
  await writeLocalDb(seeded);
  return seeded;
}

async function writeLocalDb(state: LocalDatabaseState): Promise<void> {
  const { dir, file } = getDbPaths();
  MEMORY_CACHE_BY_PATH.set(file, state);

  writeQueue = writeQueue.then(async () => {
    try {
      await fs.mkdir(dir, { recursive: true });
      const tmpFile = `${file}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), "utf8");
      await fs.rename(tmpFile, file);
    } catch (err) {
      if (isReadOnlyFsError(err)) {
        // Fallback safely to OS tmpdir if working directory is read-only
        try {
          const tmpDir = path.join(os.tmpdir(), "tokensave");
          const fallbackFile = path.join(tmpDir, "db.json");
          await fs.mkdir(tmpDir, { recursive: true });
          await fs.writeFile(fallbackFile, JSON.stringify(state, null, 2), "utf8");
          MEMORY_CACHE_BY_PATH.set(fallbackFile, state);
          return;
        } catch {
          // Keep in-memory state when all disk writes are restricted
          return;
        }
      }
      throw err;
    }
  });
  await writeQueue;
}

export async function resetAndSeedLocalDb(): Promise<LocalDatabaseState> {
  const seeded = await generateSeedDatabaseState();
  await writeLocalDb(seeded);
  return seeded;
}

function mapPrismaUser(row: {
  id: string;
  email: string;
  name: string | null;
  passwordHash: string | null;
  plan: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  createdAt: Date;
}): UserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name ?? row.email.split("@")[0] ?? "Developer",
    passwordHash: row.passwordHash ?? null,
    plan: (row.plan as UserPlan) === "pro" ? "pro" : "free",
    stripeCustomerId: row.stripeCustomerId ?? null,
    stripeSubscriptionId: row.stripeSubscriptionId ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapPrismaProject(row: {
  id: string;
  userId: string;
  name: string;
  slug: string;
  encryptedProviderKey: string | null;
  defaultProvider: string;
  monthlyRequestLimit: number;
  createdAt: Date;
}): ProjectRecord {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    slug: row.slug,
    encryptedProviderKey: row.encryptedProviderKey ?? null,
    defaultProvider: (row.defaultProvider as UpstreamProvider) ?? "openai",
    monthlyRequestLimit: row.monthlyRequestLimit ?? 10000,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapPrismaApiKey(row: {
  id: string;
  projectId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  rawKeyPreview: string;
  isActive: boolean;
  lastUsedAt: Date | null;
  createdAt: Date;
}): ApiKeyRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    keyHash: row.keyHash,
    rawKeyPreview: row.rawKeyPreview,
    isActive: row.isActive,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapPrismaRequestLog(row: {
  id: string;
  projectId: string;
  apiKeyId: string | null;
  model: string;
  provider: string;
  optimizationTag: string;
  baselineTokens: number;
  actualPromptTokens: number;
  completionTokens: number;
  tokensSaved: number;
  compressionRatio: number;
  baselineCostUsd: number;
  actualCostUsd: number;
  usdSaved: number;
  latencyMs: number;
  proxyOverheadMs: number;
  isStreaming: boolean;
  statusCode: number;
  createdAt: Date;
}): RequestLogRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    apiKeyId: row.apiKeyId ?? null,
    model: row.model,
    provider: row.provider,
    optimizationTag: row.optimizationTag,
    baselineTokens: row.baselineTokens,
    actualPromptTokens: row.actualPromptTokens,
    completionTokens: row.completionTokens,
    tokensSaved: row.tokensSaved,
    compressionRatio: row.compressionRatio,
    baselineCostUsd: row.baselineCostUsd,
    actualCostUsd: row.actualCostUsd,
    usdSaved: row.usdSaved,
    latencyMs: row.latencyMs,
    proxyOverheadMs: row.proxyOverheadMs,
    isStreaming: row.isStreaming,
    statusCode: row.statusCode,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapSupabaseUser(row: Record<string, unknown>): UserRecord {
  const email = String(row.email ?? "");
  return {
    id: String(row.id),
    email,
    name: String(row.name ?? (email.split("@")[0] || "Developer")),
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    plan: row.plan === "pro" ? "pro" : "free",
    stripeCustomerId: row.stripe_customer_id
      ? String(row.stripe_customer_id)
      : null,
    stripeSubscriptionId: row.stripe_subscription_id
      ? String(row.stripe_subscription_id)
      : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapSupabaseProject(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    slug: String(row.slug),
    encryptedProviderKey: row.encrypted_provider_key
      ? String(row.encrypted_provider_key)
      : null,
    defaultProvider: (row.default_provider as UpstreamProvider) ?? "openai",
    monthlyRequestLimit: Number(row.monthly_request_limit ?? 10000),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapSupabaseApiKey(row: Record<string, unknown>): ApiKeyRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    name: String(row.name),
    keyPrefix: String(row.key_prefix),
    keyHash: String(row.key_hash),
    rawKeyPreview: String(row.raw_key_preview),
    isActive: Boolean(row.is_active),
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapSupabaseRequestLog(row: Record<string, unknown>): RequestLogRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    apiKeyId: row.api_key_id ? String(row.api_key_id) : null,
    model: String(row.model),
    provider: String(row.provider),
    optimizationTag: String(row.optimization_tag ?? "untagged"),
    baselineTokens: Number(row.baseline_tokens ?? 0),
    actualPromptTokens: Number(row.actual_prompt_tokens ?? 0),
    completionTokens: Number(row.completion_tokens ?? 0),
    tokensSaved: Number(row.tokens_saved ?? 0),
    compressionRatio: Number(row.compression_ratio ?? 0),
    baselineCostUsd: Number(row.baseline_cost_usd ?? 0),
    actualCostUsd: Number(row.actual_cost_usd ?? 0),
    usdSaved: Number(row.usd_saved ?? 0),
    latencyMs: Number(row.latency_ms ?? 0),
    proxyOverheadMs: Number(row.proxy_overhead_ms ?? 0),
    isStreaming: Boolean(row.is_streaming),
    statusCode: Number(row.status_code ?? 200),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

async function ensureDemoWorkspacePrisma(prisma: PrismaClient): Promise<void> {
  if (demoSeedPrismaInFlight) {
    return demoSeedPrismaInFlight;
  }

  demoSeedPrismaInFlight = (async () => {
    const demoKeyHash = await sha256Hex(DEMO_RAW_API_KEY);
    const existingKey = await prisma.apiKey.findUnique({
      where: { keyHash: demoKeyHash },
      select: { id: true, isActive: true, projectId: true },
    });
    if (existingKey && existingKey.isActive) {
      const existingProject = await prisma.project.findUnique({
        where: { id: existingKey.projectId },
        select: { id: true },
      });
      if (existingProject) return;
    }

    const seeded = await generateSeedDatabaseState();
    const demoUserSeed = seeded.users[0];
    const demoProjectSeed = seeded.projects[0];

    let userRow =
      (await prisma.user.findUnique({ where: { id: DEMO_USER_ID } })) ??
      (await prisma.user.findUnique({ where: { email: "alex@acme.dev" } }));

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

    let projectRow =
      (await prisma.project.findUnique({ where: { id: DEMO_PROJECT_ID } })) ??
      (await prisma.project.findFirst({
        where: { userId: userRow.id, slug: "production-rag-pipeline" },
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

    const demoKeySeed = seeded.apiKeys[0];
    const upsertedPrimaryKey = await prisma.apiKey.upsert({
      where: { keyHash: demoKeyHash },
      update: {
        isActive: true,
        projectId: projectRow.id,
      },
      create: {
        id: demoKeySeed.id,
        projectId: projectRow.id,
        name: demoKeySeed.name,
        keyPrefix: demoKeySeed.keyPrefix,
        keyHash: demoKeyHash,
        rawKeyPreview: demoKeySeed.rawKeyPreview,
        isActive: true,
        lastUsedAt: demoKeySeed.lastUsedAt
          ? new Date(demoKeySeed.lastUsedAt)
          : new Date(),
        createdAt: new Date(demoKeySeed.createdAt),
      },
    });

    await prisma.apiKey.createMany({
      data: seeded.apiKeys.slice(1).map((k) => ({
        id: k.id,
        projectId: projectRow.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        keyHash: k.keyHash,
        rawKeyPreview: k.rawKeyPreview,
        isActive: k.isActive,
        lastUsedAt: k.lastUsedAt ? new Date(k.lastUsedAt) : null,
        createdAt: new Date(k.createdAt),
      })),
      skipDuplicates: true,
    });

    const existingLogCount = await prisma.requestLog.count({
      where: { projectId: projectRow.id },
    });
    if (existingLogCount === 0) {
      await prisma.requestLog.createMany({
        data: seeded.requestLogs.map((l) => ({
          id: l.id,
          projectId: projectRow.id,
          apiKeyId:
            l.apiKeyId === DEMO_API_KEY_ID ? upsertedPrimaryKey.id : null,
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
  })().finally(() => {
    demoSeedPrismaInFlight = null;
  });

  return demoSeedPrismaInFlight;
}

async function ensureDemoWorkspaceSupabase(
  supabase: SupabaseClient
): Promise<void> {
  if (demoSeedSupabaseInFlight) {
    return demoSeedSupabaseInFlight;
  }

  demoSeedSupabaseInFlight = (async () => {
    const demoKeyHash = await sha256Hex(DEMO_RAW_API_KEY);
    const { data: existingKey } = await supabase
      .from("api_keys")
      .select("id, project_id, is_active")
      .eq("key_hash", demoKeyHash)
      .maybeSingle();

    if (existingKey?.is_active && existingKey?.project_id) {
      return;
    }

    const seeded = await generateSeedDatabaseState();
    const demoUserSeed = seeded.users[0];
    const demoProjectSeed = seeded.projects[0];

    const { data: userById } = await supabase
      .from("users")
      .select("id")
      .eq("id", DEMO_USER_ID)
      .maybeSingle();
    const { data: userByEmail } = !userById
      ? await supabase
          .from("users")
          .select("id")
          .eq("email", "alex@acme.dev")
          .maybeSingle()
      : { data: null };

    let demoUserId = userById?.id || userByEmail?.id;
    if (!demoUserId) {
      demoUserId = demoUserSeed.id;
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
      const { data: resolvedUser } = await supabase
        .from("users")
        .select("id")
        .eq("email", "alex@acme.dev")
        .maybeSingle();
      if (resolvedUser?.id) demoUserId = String(resolvedUser.id);
    }

    const { data: existingProjects } = await supabase
      .from("projects")
      .select("id")
      .eq("user_id", demoUserId)
      .order("created_at", { ascending: true })
      .limit(1);

    let demoProjectId = existingProjects?.[0]?.id
      ? String(existingProjects[0].id)
      : null;

    if (!demoProjectId) {
      demoProjectId = demoProjectSeed.id;
      await supabase.from("projects").upsert(
        {
          id: demoProjectSeed.id,
          user_id: demoUserId,
          name: demoProjectSeed.name,
          slug: demoProjectSeed.slug,
          default_provider: demoProjectSeed.defaultProvider,
          monthly_request_limit: demoProjectSeed.monthlyRequestLimit,
          created_at: demoProjectSeed.createdAt,
        },
        { onConflict: "id", ignoreDuplicates: true }
      );
    }

    const demoKeySeed = seeded.apiKeys[0];
    await supabase.from("api_keys").upsert(
      {
        id: demoKeySeed.id,
        project_id: demoProjectId,
        name: demoKeySeed.name,
        key_prefix: demoKeySeed.keyPrefix,
        key_hash: demoKeyHash,
        raw_key_preview: demoKeySeed.rawKeyPreview,
        is_active: true,
        last_used_at: demoKeySeed.lastUsedAt,
        created_at: demoKeySeed.createdAt,
      },
      { onConflict: "key_hash" }
    );

    await supabase.from("api_keys").upsert(
      seeded.apiKeys.slice(1).map((k) => ({
        id: k.id,
        project_id: demoProjectId,
        name: k.name,
        key_prefix: k.keyPrefix,
        key_hash: k.keyHash,
        raw_key_preview: k.rawKeyPreview,
        is_active: k.isActive,
        last_used_at: k.lastUsedAt,
        created_at: k.createdAt,
      })),
      { onConflict: "key_hash", ignoreDuplicates: true }
    );

    const { count } = await supabase
      .from("request_logs")
      .select("id", { count: "exact", head: true })
      .eq("project_id", demoProjectId);

    if (!count) {
      await supabase.from("request_logs").upsert(
        seeded.requestLogs.map((l) => ({
          id: l.id,
          project_id: demoProjectId,
          api_key_id: l.apiKeyId === DEMO_API_KEY_ID ? demoKeySeed.id : null,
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
  })().finally(() => {
    demoSeedSupabaseInFlight = null;
  });

  return demoSeedSupabaseInFlight;
}

export async function ensureDemoWorkspace(): Promise<void> {
  const prisma = getPrismaClient();
  if (prisma) {
    await ensureDemoWorkspacePrisma(prisma);
    return;
  }
  const supabase = getSupabaseClient();
  if (supabase) {
    await ensureDemoWorkspaceSupabase(supabase);
    return;
  }
  const db = await readLocalDb();
  const demoKeyHash = await sha256Hex(DEMO_RAW_API_KEY);
  const existingKey = db.apiKeys.find((k) =>
    timingSafeEqualStrings(k.keyHash, demoKeyHash)
  );
  if (!existingKey || !existingKey.isActive) {
    const seeded = await generateSeedDatabaseState();
    if (!db.users.some((u) => u.id === DEMO_USER_ID || u.email === "alex@acme.dev")) {
      db.users.push(seeded.users[0]);
    }
    if (!db.projects.some((p) => p.id === DEMO_PROJECT_ID)) {
      db.projects.push(seeded.projects[0]);
    }
    if (!existingKey) {
      db.apiKeys.unshift(seeded.apiKeys[0]);
    } else {
      existingKey.isActive = true;
    }
    await writeLocalDb(db);
  }
}

export async function getUserById(
  userId: string = DEMO_USER_ID
): Promise<UserRecord | null> {
  const prisma = getPrismaClient();
  if (prisma) {
    const row = await prisma.user.findUnique({ where: { id: userId } });
    return row ? mapPrismaUser(row) : null;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    return data ? mapSupabaseUser(data as Record<string, unknown>) : null;
  }

  const db = await readLocalDb();
  return db.users.find((u) => u.id === userId) ?? null;
}

export async function getUserByEmail(
  email: string
): Promise<UserRecord | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const prisma = getPrismaClient();
  if (prisma) {
    const row = await prisma.user.findUnique({
      where: { email: normalized },
    });
    return row ? mapPrismaUser(row) : null;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data } = await supabase
      .from("users")
      .select("*")
      .eq("email", normalized)
      .maybeSingle();
    return data ? mapSupabaseUser(data as Record<string, unknown>) : null;
  }

  const db = await readLocalDb();
  return (
    db.users.find((u) => u.email.toLowerCase() === normalized) ?? null
  );
}

export async function registerUser(input: {
  email: string;
  name: string;
  passwordHash: string;
}): Promise<{ user: UserRecord; project: ProjectRecord }> {
  const normalized = input.email.trim().toLowerCase();
  const cleanName = input.name.trim();
  const now = new Date().toISOString();

  const prisma = getPrismaClient();
  if (prisma) {
    const existing = await prisma.user.findUnique({
      where: { email: normalized },
      select: { id: true },
    });
    if (existing) {
      throw new Error("EMAIL_ALREADY_EXISTS");
    }

    const userId = `user_${generateRandomHex(8)}`;
    const projectId = `proj_${generateRandomHex(8)}`;
    const rawKey = `ts_live_${generateRandomHex(16)}`;
    const keyHash = await sha256Hex(rawKey);
    const createdAt = new Date(now);

    const { user, project } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          id: userId,
          email: normalized,
          name: cleanName,
          passwordHash: input.passwordHash,
          plan: "free",
          createdAt,
        },
      });
      const createdProject = await tx.project.create({
        data: {
          id: projectId,
          userId,
          name: `${cleanName}'s Workspace`,
          slug: `workspace-${generateRandomHex(4)}`,
          defaultProvider: "openai",
          monthlyRequestLimit: 10000,
          createdAt,
        },
      });
      await tx.apiKey.create({
        data: {
          id: `key_${generateRandomHex(8)}`,
          projectId,
          name: "Default Live Key",
          keyPrefix: rawKey.slice(0, 12),
          keyHash,
          rawKeyPreview: maskApiKey(rawKey),
          isActive: true,
          createdAt,
        },
      });
      return { user: createdUser, project: createdProject };
    });

    return {
      user: mapPrismaUser(user),
      project: mapPrismaProject(project),
    };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const existing = await getUserByEmail(normalized);
    if (existing) {
      throw new Error("EMAIL_ALREADY_EXISTS");
    }

    const userId = `user_${generateRandomHex(8)}`;
    const projectId = `proj_${generateRandomHex(8)}`;
    const newUser: UserRecord = {
      id: userId,
      email: normalized,
      name: cleanName,
      passwordHash: input.passwordHash,
      plan: "free",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      createdAt: now,
    };
    const newProject: ProjectRecord = {
      id: projectId,
      userId,
      name: `${cleanName}'s Workspace`,
      slug: `workspace-${generateRandomHex(4)}`,
      encryptedProviderKey: null,
      defaultProvider: "openai",
      monthlyRequestLimit: 10000,
      createdAt: now,
    };
    const rawKey = `ts_live_${generateRandomHex(16)}`;

    const { error: userErr } = await supabase.from("users").insert({
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
      password_hash: newUser.passwordHash,
      plan: newUser.plan,
      created_at: newUser.createdAt,
    });
    if (userErr) throw new Error(userErr.message);

    const { error: projErr } = await supabase.from("projects").insert({
      id: newProject.id,
      user_id: newProject.userId,
      name: newProject.name,
      slug: newProject.slug,
      default_provider: newProject.defaultProvider,
      monthly_request_limit: newProject.monthlyRequestLimit,
      created_at: newProject.createdAt,
    });
    if (projErr) throw new Error(projErr.message);

    const { error: keyErr } = await supabase.from("api_keys").insert({
      id: `key_${generateRandomHex(8)}`,
      project_id: newProject.id,
      name: "Default Live Key",
      key_prefix: rawKey.slice(0, 12),
      key_hash: await sha256Hex(rawKey),
      raw_key_preview: maskApiKey(rawKey),
      is_active: true,
      created_at: now,
    });
    if (keyErr) throw new Error(keyErr.message);

    return { user: newUser, project: newProject };
  }

  const db = await readLocalDb();
  const existing = db.users.find((u) => u.email.toLowerCase() === normalized);
  if (existing) {
    throw new Error("EMAIL_ALREADY_EXISTS");
  }

  const userId = `user_${generateRandomHex(8)}`;
  const newUser: UserRecord = {
    id: userId,
    email: normalized,
    name: cleanName,
    passwordHash: input.passwordHash,
    plan: "free",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    createdAt: now,
  };

  db.users.push(newUser);
  const newProject = await createWorkspaceForLocalUser(db, newUser);
  await writeLocalDb(db);

  return { user: newUser, project: newProject };
}

async function createWorkspaceForLocalUser(
  db: LocalDatabaseState,
  user: UserRecord
): Promise<ProjectRecord> {
  const projectId = `proj_${generateRandomHex(8)}`;
  const now = new Date().toISOString();
  const displayName = user.name?.trim() || user.email.split("@")[0];
  const newProject: ProjectRecord = {
    id: projectId,
    userId: user.id,
    name: `${displayName}'s Workspace`,
    slug: `workspace-${generateRandomHex(4)}`,
    encryptedProviderKey: null,
    defaultProvider: "openai",
    monthlyRequestLimit: user.plan === "pro" ? 1_000_000_000 : 10000,
    createdAt: now,
  };
  const rawKey = `ts_live_${generateRandomHex(16)}`;
  const newKey: ApiKeyRecord = {
    id: `key_${generateRandomHex(8)}`,
    projectId,
    name: "Default Live Key",
    keyPrefix: rawKey.slice(0, 12),
    keyHash: await sha256Hex(rawKey),
    rawKeyPreview: maskApiKey(rawKey),
    isActive: true,
    lastUsedAt: null,
    createdAt: now,
  };

  db.projects.push(newProject);
  db.apiKeys.unshift(newKey);
  return newProject;
}

export async function findOrCreateUserByEmail(
  email: string,
  name?: string,
  passwordHash?: string | null,
  preferredUserId?: string
): Promise<{ user: UserRecord; project: ProjectRecord }> {
  const normalized = email.trim().toLowerCase();
  const displayName = name?.trim() || normalized.split("@")[0] || "Developer";

  const prisma = getPrismaClient();
  if (prisma) {
    const existingRow =
      (preferredUserId
        ? await prisma.user.findUnique({ where: { id: preferredUserId } })
        : null) ??
      (await prisma.user.findUnique({ where: { email: normalized } }));

    if (existingRow) {
      let projectRow = await prisma.project.findFirst({
        where: { userId: existingRow.id },
        orderBy: { createdAt: "asc" },
      });
      if (!projectRow) {
        const rawKey = `ts_live_${generateRandomHex(16)}`;
        const keyHash = await sha256Hex(rawKey);
        const now = new Date();
        projectRow = await prisma.$transaction(async (tx) => {
          const created = await tx.project.create({
            data: {
              id: `proj_${generateRandomHex(8)}`,
              userId: existingRow.id,
              name: `${existingRow.name || displayName}'s Workspace`,
              slug: `workspace-${generateRandomHex(4)}`,
              defaultProvider: "openai",
              monthlyRequestLimit:
                existingRow.plan === "pro" ? 1_000_000_000 : 10000,
              createdAt: now,
            },
          });
          await tx.apiKey.create({
            data: {
              id: `key_${generateRandomHex(8)}`,
              projectId: created.id,
              name: "Default Live Key",
              keyPrefix: rawKey.slice(0, 12),
              keyHash,
              rawKeyPreview: maskApiKey(rawKey),
              isActive: true,
              createdAt: now,
            },
          });
          return created;
        });
      }
      return {
        user: mapPrismaUser(existingRow),
        project: mapPrismaProject(projectRow),
      };
    }

    const userId = preferredUserId || `user_${generateRandomHex(8)}`;
    const projectId = `proj_${generateRandomHex(8)}`;
    const rawKey = `ts_live_${generateRandomHex(16)}`;
    const keyHash = await sha256Hex(rawKey);
    const now = new Date();

    const { createdUser, createdProject } = await prisma.$transaction(
      async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            id: userId,
            email: normalized,
            name: displayName,
            passwordHash: passwordHash ?? null,
            plan: "free",
            createdAt: now,
          },
        });
        const createdProject = await tx.project.create({
          data: {
            id: projectId,
            userId,
            name: `${displayName}'s Workspace`,
            slug: `workspace-${generateRandomHex(4)}`,
            defaultProvider: "openai",
            monthlyRequestLimit: 10000,
            createdAt: now,
          },
        });
        await tx.apiKey.create({
          data: {
            id: `key_${generateRandomHex(8)}`,
            projectId,
            name: "Default Live Key",
            keyPrefix: rawKey.slice(0, 12),
            keyHash,
            rawKeyPreview: maskApiKey(rawKey),
            isActive: true,
            createdAt: now,
          },
        });
        return { createdUser, createdProject };
      }
    );

    return {
      user: mapPrismaUser(createdUser),
      project: mapPrismaProject(createdProject),
    };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    let existingUser = preferredUserId
      ? await getUserById(preferredUserId)
      : null;
    if (!existingUser) {
      existingUser = await getUserByEmail(normalized);
    }

    if (existingUser) {
      const { data: projRows } = await supabase
        .from("projects")
        .select("*")
        .eq("user_id", existingUser.id)
        .order("created_at", { ascending: true })
        .limit(1);

      if (projRows?.[0]) {
        return {
          user: existingUser,
          project: mapSupabaseProject(projRows[0] as Record<string, unknown>),
        };
      }

      const now = new Date().toISOString();
      const newProject: ProjectRecord = {
        id: `proj_${generateRandomHex(8)}`,
        userId: existingUser.id,
        name: `${existingUser.name || displayName}'s Workspace`,
        slug: `workspace-${generateRandomHex(4)}`,
        encryptedProviderKey: null,
        defaultProvider: "openai",
        monthlyRequestLimit: existingUser.plan === "pro" ? 1_000_000_000 : 10000,
        createdAt: now,
      };
      const rawKey = `ts_live_${generateRandomHex(16)}`;
      await supabase.from("projects").insert({
        id: newProject.id,
        user_id: newProject.userId,
        name: newProject.name,
        slug: newProject.slug,
        default_provider: newProject.defaultProvider,
        monthly_request_limit: newProject.monthlyRequestLimit,
        created_at: newProject.createdAt,
      });
      await supabase.from("api_keys").insert({
        id: `key_${generateRandomHex(8)}`,
        project_id: newProject.id,
        name: "Default Live Key",
        key_prefix: rawKey.slice(0, 12),
        key_hash: await sha256Hex(rawKey),
        raw_key_preview: maskApiKey(rawKey),
        is_active: true,
        created_at: now,
      });
      return { user: existingUser, project: newProject };
    }

    const now = new Date().toISOString();
    const userId = preferredUserId || `user_${generateRandomHex(8)}`;
    const projectId = `proj_${generateRandomHex(8)}`;
    const newUser: UserRecord = {
      id: userId,
      email: normalized,
      name: displayName,
      passwordHash: passwordHash ?? null,
      plan: "free",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      createdAt: now,
    };
    const newProject: ProjectRecord = {
      id: projectId,
      userId,
      name: `${displayName}'s Workspace`,
      slug: `workspace-${generateRandomHex(4)}`,
      encryptedProviderKey: null,
      defaultProvider: "openai",
      monthlyRequestLimit: 10000,
      createdAt: now,
    };
    const rawKey = `ts_live_${generateRandomHex(16)}`;

    await supabase.from("users").insert({
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
      password_hash: newUser.passwordHash,
      plan: newUser.plan,
      created_at: newUser.createdAt,
    });
    await supabase.from("projects").insert({
      id: newProject.id,
      user_id: newProject.userId,
      name: newProject.name,
      slug: newProject.slug,
      default_provider: newProject.defaultProvider,
      monthly_request_limit: newProject.monthlyRequestLimit,
      created_at: newProject.createdAt,
    });
    await supabase.from("api_keys").insert({
      id: `key_${generateRandomHex(8)}`,
      project_id: newProject.id,
      name: "Default Live Key",
      key_prefix: rawKey.slice(0, 12),
      key_hash: await sha256Hex(rawKey),
      raw_key_preview: maskApiKey(rawKey),
      is_active: true,
      created_at: now,
    });

    return { user: newUser, project: newProject };
  }

  const db = await readLocalDb();
  const existing = db.users.find(
    (u) =>
      u.email.toLowerCase() === normalized ||
      (preferredUserId ? u.id === preferredUserId : false)
  );
  if (existing) {
    let proj = db.projects.find((p) => p.userId === existing.id);
    if (!proj) {
      if (existing.id === DEMO_USER_ID) {
        proj = db.projects.find((p) => p.id === DEMO_PROJECT_ID) ?? db.projects[0];
      } else {
        proj = await createWorkspaceForLocalUser(db, existing);
        await writeLocalDb(db);
      }
    }
    return { user: existing, project: proj };
  }

  const userId = preferredUserId || `user_${generateRandomHex(8)}`;
  const now = new Date().toISOString();
  const newUser: UserRecord = {
    id: userId,
    email: normalized,
    name: displayName,
    passwordHash: passwordHash ?? null,
    plan: "free",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    createdAt: now,
  };

  db.users.push(newUser);
  const newProject = await createWorkspaceForLocalUser(db, newUser);
  await writeLocalDb(db);

  return { user: newUser, project: newProject };
}

export async function verifyApiKey(rawKey: string): Promise<{
  valid: boolean;
  projectId?: string;
  apiKeyId?: string;
  userId?: string;
  plan?: UserPlan;
  monthlyCount?: number;
  monthlyLimit?: number;
  decryptedProviderKey?: string | null;
  defaultProvider?: UpstreamProvider;
}> {
  if (!rawKey || !rawKey.startsWith("ts_live_")) {
    return { valid: false };
  }

  const keyHash = await sha256Hex(rawKey);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const prisma = getPrismaClient();
  if (prisma) {
    if (rawKey === DEMO_RAW_API_KEY) {
      await ensureDemoWorkspacePrisma(prisma);
    }

    const keyRow = await prisma.apiKey.findUnique({
      where: { keyHash },
      include: {
        project: {
          include: {
            user: { select: { id: true, plan: true } },
          },
        },
      },
    });

    if (
      !keyRow ||
      !keyRow.isActive ||
      !timingSafeEqualStrings(keyRow.keyHash, keyHash)
    ) {
      return { valid: false };
    }

    const monthlyCount = await prisma.requestLog.count({
      where: {
        projectId: keyRow.project.id,
        createdAt: { gte: monthStart },
      },
    });

    const decryptedProviderKey = keyRow.project.encryptedProviderKey
      ? await decryptSecret(keyRow.project.encryptedProviderKey)
      : null;

    return {
      valid: true,
      projectId: keyRow.project.id,
      apiKeyId: keyRow.id,
      userId: keyRow.project.userId,
      plan: keyRow.project.user.plan === "pro" ? "pro" : "free",
      monthlyCount,
      monthlyLimit: keyRow.project.monthlyRequestLimit ?? 10000,
      decryptedProviderKey,
      defaultProvider:
        (keyRow.project.defaultProvider as UpstreamProvider) ?? "openai",
    };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    if (rawKey === DEMO_RAW_API_KEY) {
      await ensureDemoWorkspaceSupabase(supabase);
    }

    const { data: keyRow } = await supabase
      .from("api_keys")
      .select("id, project_id, key_hash, is_active")
      .eq("key_hash", keyHash)
      .maybeSingle();

    if (
      !keyRow ||
      !keyRow.is_active ||
      !timingSafeEqualStrings(String(keyRow.key_hash), keyHash)
    ) {
      return { valid: false };
    }

    const { data: project } = await supabase
      .from("projects")
      .select("id, user_id, encrypted_provider_key, default_provider, monthly_request_limit")
      .eq("id", keyRow.project_id)
      .maybeSingle();

    if (!project) return { valid: false };

    const { data: user } = await supabase
      .from("users")
      .select("id, plan")
      .eq("id", project.user_id)
      .maybeSingle();

    const { count } = await supabase
      .from("request_logs")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id)
      .gte("created_at", monthStart.toISOString());

    const decryptedProviderKey = project.encrypted_provider_key
      ? await decryptSecret(project.encrypted_provider_key)
      : null;

    return {
      valid: true,
      projectId: project.id,
      apiKeyId: keyRow.id,
      userId: project.user_id,
      plan: (user?.plan as UserPlan) ?? "free",
      monthlyCount: count ?? 0,
      monthlyLimit: project.monthly_request_limit ?? 10000,
      decryptedProviderKey,
      defaultProvider: (project.default_provider as UpstreamProvider) ?? "openai",
    };
  }

  const db = await readLocalDb();
  let keyRow = db.apiKeys.find(
    (k) => k.isActive && timingSafeEqualStrings(k.keyHash, keyHash)
  );
  if (!keyRow && rawKey === DEMO_RAW_API_KEY) {
    await ensureDemoWorkspace();
    const refreshedDb = await readLocalDb();
    keyRow = refreshedDb.apiKeys.find(
      (k) => k.isActive && timingSafeEqualStrings(k.keyHash, keyHash)
    );
    if (!keyRow) return { valid: false };
    const project = refreshedDb.projects.find((p) => p.id === keyRow!.projectId);
    if (!project) return { valid: false };
    const user = refreshedDb.users.find((u) => u.id === project.userId);
    const monthlyCount = refreshedDb.requestLogs.filter(
      (l) =>
        l.projectId === project.id &&
        new Date(l.createdAt).getTime() >= monthStart.getTime()
    ).length;
    const decryptedProviderKey = project.encryptedProviderKey
      ? await decryptSecret(project.encryptedProviderKey)
      : null;
    return {
      valid: true,
      projectId: project.id,
      apiKeyId: keyRow.id,
      userId: project.userId,
      plan: user?.plan ?? "free",
      monthlyCount,
      monthlyLimit: project.monthlyRequestLimit,
      decryptedProviderKey,
      defaultProvider: project.defaultProvider,
    };
  }
  if (!keyRow) return { valid: false };

  const project = db.projects.find((p) => p.id === keyRow.projectId);
  if (!project) return { valid: false };

  const user = db.users.find((u) => u.id === project.userId);
  const monthlyCount = db.requestLogs.filter(
    (l) =>
      l.projectId === project.id &&
      new Date(l.createdAt).getTime() >= monthStart.getTime()
  ).length;

  const decryptedProviderKey = project.encryptedProviderKey
    ? await decryptSecret(project.encryptedProviderKey)
    : null;

  return {
    valid: true,
    projectId: project.id,
    apiKeyId: keyRow.id,
    userId: project.userId,
    plan: user?.plan ?? "free",
    monthlyCount,
    monthlyLimit: project.monthlyRequestLimit,
    decryptedProviderKey,
    defaultProvider: project.defaultProvider,
  };
}

export async function insertRequestLog(
  log: Omit<RequestLogRecord, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  }
): Promise<RequestLogRecord> {
  // Explicitly pick only numeric/telemetry metadata (Zero-Storage Prompt Privacy)
  const entry: RequestLogRecord = {
    id: log.id ?? `log_${generateRandomHex(10)}`,
    projectId: String(log.projectId),
    apiKeyId: log.apiKeyId ? String(log.apiKeyId) : null,
    model: String(log.model).slice(0, 120),
    provider: String(log.provider).slice(0, 64),
    optimizationTag: String(log.optimizationTag || "untagged").slice(0, 64),
    baselineTokens: Math.max(0, Math.floor(Number(log.baselineTokens) || 0)),
    actualPromptTokens: Math.max(
      0,
      Math.floor(Number(log.actualPromptTokens) || 0)
    ),
    completionTokens: Math.max(
      0,
      Math.floor(Number(log.completionTokens) || 0)
    ),
    tokensSaved: Math.max(0, Math.floor(Number(log.tokensSaved) || 0)),
    compressionRatio: Number(log.compressionRatio) || 0,
    baselineCostUsd: Number(log.baselineCostUsd) || 0,
    actualCostUsd: Number(log.actualCostUsd) || 0,
    usdSaved: Math.max(0, Number(log.usdSaved) || 0),
    latencyMs: Math.max(0, Math.floor(Number(log.latencyMs) || 0)),
    proxyOverheadMs: Math.max(0, Math.floor(Number(log.proxyOverheadMs) || 0)),
    isStreaming: Boolean(log.isStreaming),
    statusCode: Math.floor(Number(log.statusCode) || 200),
    createdAt: log.createdAt ?? new Date().toISOString(),
  };

  const prisma = getPrismaClient();
  if (prisma) {
    const createdAtDate = new Date(entry.createdAt);
    await prisma.requestLog.create({
      data: {
        id: entry.id,
        projectId: entry.projectId,
        apiKeyId: entry.apiKeyId,
        model: entry.model,
        provider: entry.provider,
        optimizationTag: entry.optimizationTag,
        baselineTokens: entry.baselineTokens,
        actualPromptTokens: entry.actualPromptTokens,
        completionTokens: entry.completionTokens,
        tokensSaved: entry.tokensSaved,
        compressionRatio: entry.compressionRatio,
        baselineCostUsd: entry.baselineCostUsd,
        actualCostUsd: entry.actualCostUsd,
        usdSaved: entry.usdSaved,
        latencyMs: entry.latencyMs,
        proxyOverheadMs: entry.proxyOverheadMs,
        isStreaming: entry.isStreaming,
        statusCode: entry.statusCode,
        createdAt: createdAtDate,
      },
    });
    if (entry.apiKeyId) {
      await prisma.apiKey
        .update({
          where: { id: entry.apiKeyId },
          data: { lastUsedAt: createdAtDate },
        })
        .catch(() => {});
    }
    return entry;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.from("request_logs").insert({
      id: entry.id,
      project_id: entry.projectId,
      api_key_id: entry.apiKeyId,
      model: entry.model,
      provider: entry.provider,
      optimization_tag: entry.optimizationTag,
      baseline_tokens: entry.baselineTokens,
      actual_prompt_tokens: entry.actualPromptTokens,
      completion_tokens: entry.completionTokens,
      tokens_saved: entry.tokensSaved,
      compression_ratio: entry.compressionRatio,
      baseline_cost_usd: entry.baselineCostUsd,
      actual_cost_usd: entry.actualCostUsd,
      usd_saved: entry.usdSaved,
      latency_ms: entry.latencyMs,
      proxy_overhead_ms: entry.proxyOverheadMs,
      is_streaming: entry.isStreaming,
      status_code: entry.statusCode,
      created_at: entry.createdAt,
    });
    if (entry.apiKeyId) {
      await supabase
        .from("api_keys")
        .update({ last_used_at: entry.createdAt })
        .eq("id", entry.apiKeyId);
    }
    return entry;
  }

  const db = await readLocalDb();
  db.requestLogs.unshift(entry);
  if (db.requestLogs.length > 5000) {
    db.requestLogs = db.requestLogs.slice(0, 5000);
  }
  if (entry.apiKeyId) {
    const key = db.apiKeys.find((k) => k.id === entry.apiKeyId);
    if (key) key.lastUsedAt = entry.createdAt;
  }
  await writeLocalDb(db);
  return entry;
}

export async function createApiKey(
  projectId: string,
  name: string
): Promise<{
  record: ApiKeyRecord;
  rawKey: string;
}> {
  const rawKey = `ts_live_${generateRandomHex(16)}`;
  const keyHash = await sha256Hex(rawKey);
  const record: ApiKeyRecord = {
    id: `key_${generateRandomHex(8)}`,
    projectId,
    name: name.trim().slice(0, 80) || "Untitled API Key",
    keyPrefix: rawKey.slice(0, 12),
    keyHash,
    rawKeyPreview: maskApiKey(rawKey),
    isActive: true,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };

  const prisma = getPrismaClient();
  if (prisma) {
    await prisma.apiKey.create({
      data: {
        id: record.id,
        projectId: record.projectId,
        name: record.name,
        keyPrefix: record.keyPrefix,
        keyHash: record.keyHash,
        rawKeyPreview: record.rawKeyPreview,
        isActive: true,
        createdAt: new Date(record.createdAt),
      },
    });
    return { record, rawKey };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.from("api_keys").insert({
      id: record.id,
      project_id: record.projectId,
      name: record.name,
      key_prefix: record.keyPrefix,
      key_hash: record.keyHash,
      raw_key_preview: record.rawKeyPreview,
      is_active: true,
      created_at: record.createdAt,
    });
    return { record, rawKey };
  }

  const db = await readLocalDb();
  db.apiKeys.unshift(record);
  await writeLocalDb(db);
  return { record, rawKey };
}

export async function revokeApiKey(
  projectId: string,
  keyId: string
): Promise<boolean> {
  const prisma = getPrismaClient();
  if (prisma) {
    const key = await prisma.apiKey.findUnique({
      where: { id: keyId },
      select: { id: true, projectId: true },
    });
    if (!key) {
      throw new ProjectAccessError("API key not found.", 404);
    }
    if (key.projectId !== projectId) {
      throw new ProjectAccessError(
        "Forbidden: API key belongs to another project.",
        403
      );
    }
    await prisma.apiKey.update({
      where: { id: keyId },
      data: { isActive: false },
    });
    return true;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: key } = await supabase
      .from("api_keys")
      .select("id, project_id")
      .eq("id", keyId)
      .maybeSingle();

    if (!key) {
      throw new ProjectAccessError("API key not found.", 404);
    }
    if (key.project_id !== projectId) {
      throw new ProjectAccessError(
        "Forbidden: API key belongs to another project.",
        403
      );
    }
    const { error } = await supabase
      .from("api_keys")
      .update({ is_active: false })
      .eq("id", keyId)
      .eq("project_id", projectId);
    return !error;
  }

  const db = await readLocalDb();
  const key = db.apiKeys.find((k) => k.id === keyId);
  if (!key) {
    throw new ProjectAccessError("API key not found.", 404);
  }
  if (key.projectId !== projectId) {
    throw new ProjectAccessError(
      "Forbidden: API key belongs to another project.",
      403
    );
  }
  key.isActive = false;
  await writeLocalDb(db);
  return true;
}

export async function saveProjectProviderKey(
  projectId: string,
  providerKey: string,
  defaultProvider: UpstreamProvider
): Promise<void> {
  const trimmed = providerKey.trim();
  const encrypted = trimmed ? await encryptSecret(trimmed) : null;

  const prisma = getPrismaClient();
  if (prisma) {
    await prisma.project.update({
      where: { id: projectId },
      data: {
        encryptedProviderKey: encrypted,
        defaultProvider,
      },
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase
      .from("projects")
      .update({
        encrypted_provider_key: encrypted,
        default_provider: defaultProvider,
      })
      .eq("id", projectId);
    return;
  }

  const db = await readLocalDb();
  const project = db.projects.find((p) => p.id === projectId);
  if (project) {
    project.encryptedProviderKey = encrypted;
    project.defaultProvider = defaultProvider;
    await writeLocalDb(db);
  }
}

export async function upgradeUserPlan(
  userId: string,
  plan: UserPlan,
  stripeCustomerId?: string | null,
  stripeSubscriptionId?: string | null
): Promise<void> {
  const monthlyLimit = plan === "pro" ? 1_000_000_000 : 10_000;

  const prisma = getPrismaClient();
  if (prisma) {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          plan,
          ...(stripeCustomerId !== undefined ? { stripeCustomerId } : {}),
          ...(stripeSubscriptionId !== undefined ? { stripeSubscriptionId } : {}),
        },
      }),
      prisma.project.updateMany({
        where: { userId },
        data: { monthlyRequestLimit: monthlyLimit },
      }),
    ]);
    return;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase
      .from("users")
      .update({
        plan,
        stripe_customer_id: stripeCustomerId ?? undefined,
        stripe_subscription_id: stripeSubscriptionId ?? undefined,
      })
      .eq("id", userId);
    await supabase
      .from("projects")
      .update({ monthly_request_limit: monthlyLimit })
      .eq("user_id", userId);
    return;
  }

  const db = await readLocalDb();
  const user = db.users.find((u) => u.id === userId) ?? db.users[0];
  if (user) {
    user.plan = plan;
    if (stripeCustomerId !== undefined) user.stripeCustomerId = stripeCustomerId;
    if (stripeSubscriptionId !== undefined) {
      user.stripeSubscriptionId = stripeSubscriptionId;
    }
    for (const p of db.projects) {
      if (p.userId === user.id) {
        p.monthlyRequestLimit = monthlyLimit;
      }
    }
    await writeLocalDb(db);
  }
}

function buildTimeSeries(
  logs: RequestLogRecord[],
  range: TimeRange,
  nowMs: number
): TimeSeriesPoint[] {
  const buckets: {
    key: string;
    label: string;
    startMs: number;
    endMs: number;
  }[] = [];

  if (range === "24h") {
    for (let i = 23; i >= 0; i--) {
      const endMs = nowMs - i * 3600 * 1000;
      const startMs = endMs - 3600 * 1000;
      const dt = new Date(endMs);
      const label = `${String(dt.getHours()).padStart(2, "0")}:00`;
      buckets.push({ key: `h-${i}`, label, startMs, endMs });
    }
  } else {
    const days = range === "7d" ? 7 : 30;
    for (let i = days - 1; i >= 0; i--) {
      const endMs = nowMs - i * 24 * 3600 * 1000;
      const startMs = endMs - 24 * 3600 * 1000;
      const dt = new Date(endMs);
      const label = dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
      buckets.push({ key: `d-${i}`, label, startMs, endMs });
    }
  }

  let cumulativeUsd = 0;
  return buckets.map((b) => {
    const inBucket = logs.filter((l) => {
      const t = new Date(l.createdAt).getTime();
      return t >= b.startMs && t < b.endMs;
    });
    const baselineCostUsd = inBucket.reduce((s, l) => s + l.baselineCostUsd, 0);
    const actualCostUsd = inBucket.reduce((s, l) => s + l.actualCostUsd, 0);
    const usdSaved = inBucket.reduce((s, l) => s + l.usdSaved, 0);
    const tokensSaved = inBucket.reduce((s, l) => s + l.tokensSaved, 0);
    cumulativeUsd += usdSaved;

    return {
      bucket: b.key,
      label: b.label,
      baselineCostUsd: Number(baselineCostUsd.toFixed(5)),
      actualCostUsd: Number(actualCostUsd.toFixed(5)),
      usdSaved: Number(usdSaved.toFixed(5)),
      cumulativeUsdSaved: Number(cumulativeUsd.toFixed(5)),
      tokensSaved,
      requests: inBucket.length,
    };
  });
}

function buildTagBreakdown(logs: RequestLogRecord[]): TagBreakdownRow[] {
  const byTag = new Map<string, RequestLogRecord[]>();
  for (const log of logs) {
    const arr = byTag.get(log.optimizationTag) ?? [];
    arr.push(log);
    byTag.set(log.optimizationTag, arr);
  }

  const rows: TagBreakdownRow[] = [];
  for (const [tag, group] of byTag.entries()) {
    const totalBaselineTokens = group.reduce((s, l) => s + l.baselineTokens, 0);
    const totalActualTokens = group.reduce((s, l) => s + l.actualPromptTokens, 0);
    const tokensSaved = group.reduce((s, l) => s + l.tokensSaved, 0);
    const totalUsdSaved = group.reduce((s, l) => s + l.usdSaved, 0);
    const avgCompressionRatio =
      totalBaselineTokens > 0
        ? Number(((tokensSaved / totalBaselineTokens) * 100).toFixed(1))
        : 0;
    const okCount = group.filter((l) => l.statusCode >= 200 && l.statusCode < 400).length;
    const successRate = Number(((okCount / group.length) * 100).toFixed(1));
    const avgOverheadMs = Math.round(
      group.reduce((s, l) => s + l.proxyOverheadMs, 0) / group.length
    );

    rows.push({
      tag,
      requests: group.length,
      totalBaselineTokens,
      totalActualTokens,
      tokensSaved,
      avgCompressionRatio,
      totalUsdSaved: Number(totalUsdSaved.toFixed(4)),
      successRate,
      avgOverheadMs,
    });
  }

  return rows.sort((a, b) => b.totalUsdSaved - a.totalUsdSaved);
}

function slugifyProjectName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return `${base || "project"}-${generateRandomHex(3)}`;
}

function summarizeProjects(
  projects: ProjectRecord[],
  apiKeys: ApiKeyRecord[],
  requestLogs: RequestLogRecord[]
): ProjectSummary[] {
  return [...projects]
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )
    .map((p) => {
      const pKeys = apiKeys.filter((k) => k.projectId === p.id && k.isActive);
      const pLogs = requestLogs.filter((l) => l.projectId === p.id);
      const totalTokensSaved = pLogs.reduce((s, l) => s + l.tokensSaved, 0);
      const totalUsdSaved = pLogs.reduce((s, l) => s + l.usdSaved, 0);
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        createdAt: p.createdAt,
        defaultProvider: p.defaultProvider,
        activeApiKeyCount: pKeys.length,
        totalRequests: pLogs.length,
        totalTokensSaved,
        totalUsdSaved: Number(totalUsdSaved.toFixed(4)),
      };
    });
}

function buildDashboardResponse(params: {
  user: UserRecord;
  project: ProjectRecord;
  projectSummaries: ProjectSummary[];
  range: TimeRange;
  selectedTag: string;
  nowMs: number;
  rangeLogs: RequestLogRecord[];
  availableTags: string[];
  monthlyRequestsUsed: number;
  projectKeys: ApiKeyRecord[];
}): DashboardResponse {
  const {
    user,
    project,
    projectSummaries,
    range,
    selectedTag,
    nowMs,
    rangeLogs,
    availableTags,
    monthlyRequestsUsed,
    projectKeys,
  } = params;

  const filteredLogs =
    selectedTag === "all"
      ? rangeLogs
      : rangeLogs.filter((l) => l.optimizationTag === selectedTag);

  const totalTokensSaved = filteredLogs.reduce((s, l) => s + l.tokensSaved, 0);
  const totalBaselineTokens = filteredLogs.reduce(
    (s, l) => s + l.baselineTokens,
    0
  );
  const totalActualPromptTokens = filteredLogs.reduce(
    (s, l) => s + l.actualPromptTokens,
    0
  );
  const totalUsdSaved = filteredLogs.reduce((s, l) => s + l.usdSaved, 0);
  const totalBaselineCostUsd = filteredLogs.reduce(
    (s, l) => s + l.baselineCostUsd,
    0
  );
  const totalActualCostUsd = filteredLogs.reduce(
    (s, l) => s + l.actualCostUsd,
    0
  );
  const avgCompressionRatio =
    totalBaselineTokens > 0
      ? Number(((totalTokensSaved / totalBaselineTokens) * 100).toFixed(1))
      : 0;
  const avgProxyOverheadMs =
    filteredLogs.length > 0
      ? Math.round(
          filteredLogs.reduce((s, l) => s + l.proxyOverheadMs, 0) /
            filteredLogs.length
        )
      : 0;

  const isDemoWorkspace =
    user.id === DEMO_USER_ID || user.email.toLowerCase() === "alex@acme.dev";
  const sortedKeys = [...projectKeys].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const hasActiveDemoKey = sortedKeys.some(
    (k) =>
      (k.id === DEMO_API_KEY_ID || k.keyPrefix === "ts_live_demo_") &&
      k.isActive
  );
  const isDefaultDemoProject =
    isDemoWorkspace &&
    (project.id === DEMO_PROJECT_ID ||
      project.slug === "production-rag-pipeline" ||
      hasActiveDemoKey);

  const activeApiKey = isDefaultDemoProject ? DEMO_RAW_API_KEY : null;

  const apiKeys = sortedKeys.map((k) => ({
    id: k.id,
    name: k.name,
    keyPrefix: k.keyPrefix,
    rawKeyPreview: k.rawKeyPreview,
    isActive: k.isActive,
    lastUsedAt: k.lastUsedAt,
    createdAt: k.createdAt,
  }));

  const sortedRecent = [...filteredLogs]
    .sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    .slice(0, 30);

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan,
    },
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      defaultProvider: project.defaultProvider,
      hasProviderKey: Boolean(project.encryptedProviderKey),
      monthlyRequestLimit: project.monthlyRequestLimit,
    },
    projects: projectSummaries,
    range,
    selectedTag,
    availableTags,
    kpis: {
      totalTokensSaved,
      totalBaselineTokens,
      totalActualPromptTokens,
      totalUsdSaved: Number(totalUsdSaved.toFixed(4)),
      totalBaselineCostUsd: Number(totalBaselineCostUsd.toFixed(4)),
      totalActualCostUsd: Number(totalActualCostUsd.toFixed(4)),
      avgCompressionRatio,
      totalRequests: filteredLogs.length,
      avgProxyOverheadMs,
      monthlyRequestsUsed,
      monthlyRequestLimit: project.monthlyRequestLimit,
    },
    timeSeries: buildTimeSeries(filteredLogs, range, nowMs),
    tagBreakdown: buildTagBreakdown(rangeLogs),
    recentLogs: sortedRecent,
    apiKeys,
    isDemoWorkspace,
    activeApiKey,
    demoApiKey: isDefaultDemoProject ? DEMO_RAW_API_KEY : null,
  };
}

interface WorkspaceOptions {
  userId?: string;
  userEmail?: string;
  userName?: string;
  isDemo?: boolean;
}

async function resolveWorkspaceUserPrisma(
  prisma: PrismaClient,
  options?: WorkspaceOptions
): Promise<{ user: UserRecord; userProjects: ProjectRecord[] }> {
  const normalizedEmail = options?.userEmail?.trim().toLowerCase();
  const isCustomSession =
    options?.isDemo === false &&
    Boolean(normalizedEmail) &&
    normalizedEmail !== "alex@acme.dev";

  let user: UserRecord;
  if (isCustomSession && normalizedEmail) {
    const resolved = await findOrCreateUserByEmail(
      normalizedEmail,
      options?.userName,
      null,
      options?.userId
    );
    user = resolved.user;
  } else {
    await ensureDemoWorkspacePrisma(prisma);
    const targetId = options?.userId || DEMO_USER_ID;
    const row =
      (await prisma.user.findUnique({ where: { id: targetId } })) ??
      (await prisma.user.findUnique({ where: { id: DEMO_USER_ID } })) ??
      (await prisma.user.findUnique({ where: { email: "alex@acme.dev" } })) ??
      (await prisma.user.findFirst({ orderBy: { createdAt: "asc" } }));
    if (!row) {
      throw new Error("Failed to resolve workspace user.");
    }
    user = mapPrismaUser(row);
  }

  let projectRows = await prisma.project.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
  });

  if (projectRows.length === 0) {
    const rawKey = `ts_live_${generateRandomHex(16)}`;
    const keyHash = await sha256Hex(rawKey);
    const now = new Date();
    const created = await prisma.$transaction(async (tx) => {
      const p = await tx.project.create({
        data: {
          id: `proj_${generateRandomHex(8)}`,
          userId: user.id,
          name: `${user.name || user.email.split("@")[0]}'s Workspace`,
          slug: `workspace-${generateRandomHex(4)}`,
          defaultProvider: "openai",
          monthlyRequestLimit: user.plan === "pro" ? 1_000_000_000 : 10000,
          createdAt: now,
        },
      });
      await tx.apiKey.create({
        data: {
          id: `key_${generateRandomHex(8)}`,
          projectId: p.id,
          name: "Default Live Key",
          keyPrefix: rawKey.slice(0, 12),
          keyHash,
          rawKeyPreview: maskApiKey(rawKey),
          isActive: true,
          createdAt: now,
        },
      });
      return p;
    });
    projectRows = [created];
  }

  return {
    user,
    userProjects: projectRows.map(mapPrismaProject),
  };
}

async function resolveWorkspaceUserSupabase(
  supabase: SupabaseClient,
  options?: WorkspaceOptions
): Promise<{ user: UserRecord; userProjects: ProjectRecord[] }> {
  const normalizedEmail = options?.userEmail?.trim().toLowerCase();
  const isCustomSession =
    options?.isDemo === false &&
    Boolean(normalizedEmail) &&
    normalizedEmail !== "alex@acme.dev";

  let user: UserRecord;
  if (isCustomSession && normalizedEmail) {
    const resolved = await findOrCreateUserByEmail(
      normalizedEmail,
      options?.userName,
      null,
      options?.userId
    );
    user = resolved.user;
  } else {
    await ensureDemoWorkspaceSupabase(supabase);
    const resolved =
      (options?.userId ? await getUserById(options.userId) : null) ??
      (await getUserById(DEMO_USER_ID)) ??
      (await getUserByEmail("alex@acme.dev"));
    if (!resolved) {
      throw new Error("Failed to resolve workspace user.");
    }
    user = resolved;
  }

  const { data: projRows } = await supabase
    .from("projects")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  let userProjects = (projRows ?? []).map((r) =>
    mapSupabaseProject(r as Record<string, unknown>)
  );

  if (userProjects.length === 0) {
    const resolved = await findOrCreateUserByEmail(
      user.email,
      user.name,
      null,
      user.id
    );
    userProjects = [resolved.project];
  }

  return { user, userProjects };
}

async function resolveWorkspaceUserLocal(
  db: LocalDatabaseState,
  options?: WorkspaceOptions
): Promise<{
  db: LocalDatabaseState;
  user: UserRecord;
  userProjects: ProjectRecord[];
}> {
  let currentDb = db;
  const normalizedEmail = options?.userEmail?.trim().toLowerCase();
  const isCustomSession =
    options?.isDemo === false &&
    Boolean(normalizedEmail) &&
    normalizedEmail !== "alex@acme.dev";

  let user: UserRecord | undefined;

  if (isCustomSession && normalizedEmail) {
    user = currentDb.users.find(
      (u) =>
        (options?.userId && u.id === options.userId) ||
        u.email.toLowerCase() === normalizedEmail
    );
    if (!user) {
      const created = await findOrCreateUserByEmail(
        normalizedEmail,
        options?.userName,
        null,
        options?.userId
      );
      user = created.user;
      currentDb = await readLocalDb();
    }
  } else {
    user =
      (options?.userId
        ? currentDb.users.find((u) => u.id === options.userId)
        : undefined) ??
      currentDb.users.find((u) => u.id === DEMO_USER_ID) ??
      currentDb.users[0];
  }

  let userProjects = currentDb.projects.filter((p) => p.userId === user!.id);
  if (userProjects.length === 0) {
    if (user.id === DEMO_USER_ID) {
      const demoProj =
        currentDb.projects.find((p) => p.id === DEMO_PROJECT_ID) ??
        currentDb.projects[0];
      if (demoProj) {
        userProjects = [demoProj];
      }
    }
    if (userProjects.length === 0) {
      const createdProj = await createWorkspaceForLocalUser(currentDb, user);
      await writeLocalDb(currentDb);
      userProjects = [createdProj];
    }
  }

  return { db: currentDb, user, userProjects };
}

async function summarizeProjectsPrisma(
  prisma: PrismaClient,
  userProjects: ProjectRecord[]
): Promise<ProjectSummary[]> {
  if (userProjects.length === 0) return [];
  const projectIds = userProjects.map((p) => p.id);

  const [keyCounts, logStats] = await Promise.all([
    prisma.apiKey.groupBy({
      by: ["projectId"],
      where: { projectId: { in: projectIds }, isActive: true },
      _count: { _all: true },
    }),
    prisma.requestLog.groupBy({
      by: ["projectId"],
      where: { projectId: { in: projectIds } },
      _count: { _all: true },
      _sum: { tokensSaved: true, usdSaved: true },
    }),
  ]);

  const keyCountMap = new Map<string, number>();
  for (const row of keyCounts) {
    keyCountMap.set(row.projectId, row._count._all);
  }

  const logStatsMap = new Map<
    string,
    { requests: number; tokensSaved: number; usdSaved: number }
  >();
  for (const row of logStats) {
    logStatsMap.set(row.projectId, {
      requests: row._count._all,
      tokensSaved: row._sum.tokensSaved ?? 0,
      usdSaved: Number((row._sum.usdSaved ?? 0).toFixed(4)),
    });
  }

  return [...userProjects]
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )
    .map((p) => {
      const stats = logStatsMap.get(p.id);
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        createdAt: p.createdAt,
        defaultProvider: p.defaultProvider,
        activeApiKeyCount: keyCountMap.get(p.id) ?? 0,
        totalRequests: stats?.requests ?? 0,
        totalTokensSaved: stats?.tokensSaved ?? 0,
        totalUsdSaved: stats?.usdSaved ?? 0,
      };
    });
}

async function summarizeProjectsSupabase(
  supabase: SupabaseClient,
  userProjects: ProjectRecord[]
): Promise<ProjectSummary[]> {
  if (userProjects.length === 0) return [];
  const projectIds = userProjects.map((p) => p.id);

  const [{ data: keyRows }, { data: logRows }] = await Promise.all([
    supabase
      .from("api_keys")
      .select("project_id")
      .in("project_id", projectIds)
      .eq("is_active", true),
    supabase
      .from("request_logs")
      .select("project_id, tokens_saved, usd_saved")
      .in("project_id", projectIds),
  ]);

  const keyCountMap = new Map<string, number>();
  for (const k of keyRows ?? []) {
    const pid = String((k as { project_id: string }).project_id);
    keyCountMap.set(pid, (keyCountMap.get(pid) ?? 0) + 1);
  }

  const logStatsMap = new Map<
    string,
    { requests: number; tokensSaved: number; usdSaved: number }
  >();
  for (const row of logRows ?? []) {
    const r = row as {
      project_id: string;
      tokens_saved: number;
      usd_saved: number;
    };
    const prev = logStatsMap.get(r.project_id) ?? {
      requests: 0,
      tokensSaved: 0,
      usdSaved: 0,
    };
    prev.requests += 1;
    prev.tokensSaved += Number(r.tokens_saved ?? 0);
    prev.usdSaved += Number(r.usd_saved ?? 0);
    logStatsMap.set(r.project_id, prev);
  }

  return [...userProjects]
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )
    .map((p) => {
      const stats = logStatsMap.get(p.id);
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        createdAt: p.createdAt,
        defaultProvider: p.defaultProvider,
        activeApiKeyCount: keyCountMap.get(p.id) ?? 0,
        totalRequests: stats?.requests ?? 0,
        totalTokensSaved: stats?.tokensSaved ?? 0,
        totalUsdSaved: Number((stats?.usdSaved ?? 0).toFixed(4)),
      };
    });
}

export async function listUserProjects(
  options?: WorkspaceOptions
): Promise<{
  user: { id: string; email: string; name: string; plan: UserPlan };
  isDemoWorkspace: boolean;
  projects: ProjectSummary[];
}> {
  const prisma = getPrismaClient();
  if (prisma) {
    const { user, userProjects } = await resolveWorkspaceUserPrisma(
      prisma,
      options
    );
    const projects = await summarizeProjectsPrisma(prisma, userProjects);
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        plan: user.plan,
      },
      isDemoWorkspace:
        user.id === DEMO_USER_ID ||
        user.email.toLowerCase() === "alex@acme.dev",
      projects,
    };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { user, userProjects } = await resolveWorkspaceUserSupabase(
      supabase,
      options
    );
    const projects = await summarizeProjectsSupabase(supabase, userProjects);
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        plan: user.plan,
      },
      isDemoWorkspace:
        user.id === DEMO_USER_ID ||
        user.email.toLowerCase() === "alex@acme.dev",
      projects,
    };
  }

  const initialDb = await readLocalDb();
  const { db, user, userProjects } = await resolveWorkspaceUserLocal(
    initialDb,
    options
  );
  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan,
    },
    isDemoWorkspace:
      user.id === DEMO_USER_ID ||
      user.email.toLowerCase() === "alex@acme.dev",
    projects: summarizeProjects(userProjects, db.apiKeys, db.requestLogs),
  };
}

export async function createProjectForUser(
  options: WorkspaceOptions & { name: string }
): Promise<{
  project: ProjectSummary;
  rawApiKey: string;
}> {
  const cleanName = sanitizeProjectName(options.name);
  const nowIso = new Date().toISOString();
  const projectId = `proj_${generateRandomHex(8)}`;
  const slug = slugifyProjectName(cleanName);
  const rawApiKey = `ts_live_${generateRandomHex(16)}`;
  const keyHash = await sha256Hex(rawApiKey);

  const prisma = getPrismaClient();
  if (prisma) {
    const { user } = await resolveWorkspaceUserPrisma(prisma, options);
    const nowDate = new Date(nowIso);
    const createdProject = await prisma.$transaction(async (tx) => {
      const proj = await tx.project.create({
        data: {
          id: projectId,
          userId: user.id,
          name: cleanName,
          slug,
          defaultProvider: "openai",
          monthlyRequestLimit: user.plan === "pro" ? 1_000_000_000 : 10000,
          createdAt: nowDate,
        },
      });
      await tx.apiKey.create({
        data: {
          id: `key_${generateRandomHex(8)}`,
          projectId: proj.id,
          name: `${cleanName} Live Key`,
          keyPrefix: rawApiKey.slice(0, 12),
          keyHash,
          rawKeyPreview: maskApiKey(rawApiKey),
          isActive: true,
          createdAt: nowDate,
        },
      });
      return proj;
    });

    return {
      project: {
        id: createdProject.id,
        name: createdProject.name,
        slug: createdProject.slug,
        createdAt: createdProject.createdAt.toISOString(),
        defaultProvider:
          (createdProject.defaultProvider as UpstreamProvider) ?? "openai",
        activeApiKeyCount: 1,
        totalRequests: 0,
        totalTokensSaved: 0,
        totalUsdSaved: 0,
      },
      rawApiKey,
    };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { user } = await resolveWorkspaceUserSupabase(supabase, options);
    const monthlyLimit = user.plan === "pro" ? 1_000_000_000 : 10000;

    const { error: projErr } = await supabase.from("projects").insert({
      id: projectId,
      user_id: user.id,
      name: cleanName,
      slug,
      default_provider: "openai",
      monthly_request_limit: monthlyLimit,
      created_at: nowIso,
    });
    if (projErr) throw new Error(projErr.message);

    const { error: keyErr } = await supabase.from("api_keys").insert({
      id: `key_${generateRandomHex(8)}`,
      project_id: projectId,
      name: `${cleanName} Live Key`,
      key_prefix: rawApiKey.slice(0, 12),
      key_hash: keyHash,
      raw_key_preview: maskApiKey(rawApiKey),
      is_active: true,
      created_at: nowIso,
    });
    if (keyErr) throw new Error(keyErr.message);

    return {
      project: {
        id: projectId,
        name: cleanName,
        slug,
        createdAt: nowIso,
        defaultProvider: "openai",
        activeApiKeyCount: 1,
        totalRequests: 0,
        totalTokensSaved: 0,
        totalUsdSaved: 0,
      },
      rawApiKey,
    };
  }

  const initialDb = await readLocalDb();
  const { db, user } = await resolveWorkspaceUserLocal(initialDb, options);

  const newProject: ProjectRecord = {
    id: projectId,
    userId: user.id,
    name: cleanName,
    slug,
    encryptedProviderKey: null,
    defaultProvider: "openai",
    monthlyRequestLimit: user.plan === "pro" ? 1_000_000_000 : 10000,
    createdAt: nowIso,
  };

  const initialKey: ApiKeyRecord = {
    id: `key_${generateRandomHex(8)}`,
    projectId,
    name: `${cleanName} Live Key`,
    keyPrefix: rawApiKey.slice(0, 12),
    keyHash,
    rawKeyPreview: maskApiKey(rawApiKey),
    isActive: true,
    lastUsedAt: null,
    createdAt: nowIso,
  };

  db.projects.push(newProject);
  db.apiKeys.unshift(initialKey);
  await writeLocalDb(db);

  return {
    project: {
      id: newProject.id,
      name: newProject.name,
      slug: newProject.slug,
      createdAt: newProject.createdAt,
      defaultProvider: newProject.defaultProvider,
      activeApiKeyCount: 1,
      totalRequests: 0,
      totalTokensSaved: 0,
      totalUsdSaved: 0,
    },
    rawApiKey,
  };
}

export async function getDashboardData(
  options?: WorkspaceOptions & {
    projectId?: string;
    strictProjectCheck?: boolean;
    range?: TimeRange;
    tag?: string;
  }
): Promise<DashboardResponse> {
  const range: TimeRange = options?.range ?? "30d";
  const selectedTag = options?.tag?.trim() || "all";
  const nowMs = Date.now();
  const rangeMs =
    range === "24h"
      ? 24 * 3600 * 1000
      : range === "7d"
        ? 7 * 24 * 3600 * 1000
        : 30 * 24 * 3600 * 1000;
  const cutoffMs = nowMs - rangeMs;
  const cutoffDate = new Date(cutoffMs);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const prisma = getPrismaClient();
  if (prisma) {
    const { user, userProjects } = await resolveWorkspaceUserPrisma(
      prisma,
      options
    );

    const sortedUserProjects = [...userProjects].sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    let project: ProjectRecord | undefined;
    if (options?.projectId) {
      project = sortedUserProjects.find((p) => p.id === options.projectId);
      if (!project && options.strictProjectCheck) {
        const anyProject = await prisma.project.findUnique({
          where: { id: options.projectId },
          select: { id: true },
        });
        if (!anyProject) {
          throw new ProjectAccessError("Project not found.", 404);
        }
        throw new ProjectAccessError(
          "Forbidden: you do not have access to this project.",
          403
        );
      }
    }
    if (!project) {
      project = sortedUserProjects[0];
    }

    const [
      projectSummaries,
      rangeLogRows,
      distinctTagsRows,
      monthlyRequestsUsed,
      keyRows,
    ] = await Promise.all([
      summarizeProjectsPrisma(prisma, sortedUserProjects),
      prisma.requestLog.findMany({
        where: {
          projectId: project.id,
          createdAt: { gte: cutoffDate },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.requestLog.findMany({
        where: { projectId: project.id },
        distinct: ["optimizationTag"],
        select: { optimizationTag: true },
      }),
      prisma.requestLog.count({
        where: {
          projectId: project.id,
          createdAt: { gte: monthStart },
        },
      }),
      prisma.apiKey.findMany({
        where: { projectId: project.id },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return buildDashboardResponse({
      user,
      project,
      projectSummaries,
      range,
      selectedTag,
      nowMs,
      rangeLogs: rangeLogRows.map(mapPrismaRequestLog),
      availableTags: distinctTagsRows.map((r) => r.optimizationTag).sort(),
      monthlyRequestsUsed,
      projectKeys: keyRows.map(mapPrismaApiKey),
    });
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { user, userProjects } = await resolveWorkspaceUserSupabase(
      supabase,
      options
    );

    const sortedUserProjects = [...userProjects].sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    let project: ProjectRecord | undefined;
    if (options?.projectId) {
      project = sortedUserProjects.find((p) => p.id === options.projectId);
      if (!project && options.strictProjectCheck) {
        const { data: anyProject } = await supabase
          .from("projects")
          .select("id")
          .eq("id", options.projectId)
          .maybeSingle();
        if (!anyProject) {
          throw new ProjectAccessError("Project not found.", 404);
        }
        throw new ProjectAccessError(
          "Forbidden: you do not have access to this project.",
          403
        );
      }
    }
    if (!project) {
      project = sortedUserProjects[0];
    }

    const [
      projectSummaries,
      { data: logRows },
      { count: monthlyCount },
      { data: keyRows },
    ] = await Promise.all([
      summarizeProjectsSupabase(supabase, sortedUserProjects),
      supabase
        .from("request_logs")
        .select("*")
        .eq("project_id", project.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("request_logs")
        .select("id", { count: "exact", head: true })
        .eq("project_id", project.id)
        .gte("created_at", monthStart.toISOString()),
      supabase
        .from("api_keys")
        .select("*")
        .eq("project_id", project.id)
        .order("created_at", { ascending: false }),
    ]);

    const projectLogs = (logRows ?? []).map((r) =>
      mapSupabaseRequestLog(r as Record<string, unknown>)
    );
    const rangeLogs = projectLogs.filter(
      (l) => new Date(l.createdAt).getTime() >= cutoffMs
    );
    const availableTags = Array.from(
      new Set(projectLogs.map((l) => l.optimizationTag))
    ).sort();

    return buildDashboardResponse({
      user,
      project,
      projectSummaries,
      range,
      selectedTag,
      nowMs,
      rangeLogs,
      availableTags,
      monthlyRequestsUsed: monthlyCount ?? 0,
      projectKeys: (keyRows ?? []).map((r) =>
        mapSupabaseApiKey(r as Record<string, unknown>)
      ),
    });
  }

  const initialDb = await readLocalDb();
  const { db, user, userProjects } = await resolveWorkspaceUserLocal(
    initialDb,
    options
  );

  const sortedUserProjects = [...userProjects].sort(
    (a, b) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  let project: ProjectRecord | undefined;
  if (options?.projectId) {
    project = sortedUserProjects.find((p) => p.id === options.projectId);
    if (!project && options.strictProjectCheck) {
      const anyProject = db.projects.find((p) => p.id === options.projectId);
      if (!anyProject) {
        throw new ProjectAccessError("Project not found.", 404);
      }
      throw new ProjectAccessError(
        "Forbidden: you do not have access to this project.",
        403
      );
    }
  }
  if (!project) {
    project = sortedUserProjects[0];
  }

  const projectSummaries = summarizeProjects(
    sortedUserProjects,
    db.apiKeys,
    db.requestLogs
  );

  const projectLogs = db.requestLogs.filter((l) => l.projectId === project.id);
  const rangeLogs = projectLogs.filter(
    (l) => new Date(l.createdAt).getTime() >= cutoffMs
  );
  const availableTags = Array.from(
    new Set(projectLogs.map((l) => l.optimizationTag))
  ).sort();
  const monthlyRequestsUsed = projectLogs.filter(
    (l) => new Date(l.createdAt).getTime() >= monthStart.getTime()
  ).length;
  const projectKeys = db.apiKeys.filter((k) => k.projectId === project.id);

  return buildDashboardResponse({
    user,
    project,
    projectSummaries,
    range,
    selectedTag,
    nowMs,
    rangeLogs,
    availableTags,
    monthlyRequestsUsed,
    projectKeys,
  });
}

export function getModelPricingTable(): ModelPricingEntry[] {
  return pricingConfig.models;
}
