import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEMO_RAW_API_KEY, DEMO_USER_ID } from "@/lib/db/seed-data";
import {
  createApiKey,
  createProjectForUser,
  findOrCreateUserByEmail,
  getDashboardData,
  insertRequestLog,
  listUserProjects,
  ProjectAccessError,
  resetAndSeedLocalDb,
  verifyApiKey,
} from "@/lib/db/store";

describe("Workspace Isolation & Active API Key Sync", () => {
  let tempDir = "";

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "tokensave-test-"));
    process.env.TOKENSAVE_DB_PATH = path.join(tempDir, "db.json");
    await resetAndSeedLocalDb();
  });

  afterEach(async () => {
    delete process.env.TOKENSAVE_DB_PATH;
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("returns 185 seeded logs and demo key strictly for the Demo Workspace", async () => {
    const demoData = await getDashboardData({
      userId: DEMO_USER_ID,
      userEmail: "alex@acme.dev",
      isDemo: true,
      range: "30d",
    });

    expect(demoData.isDemoWorkspace).toBe(true);
    expect(demoData.kpis.totalRequests).toBe(185);
    expect(demoData.demoApiKey).toBe(DEMO_RAW_API_KEY);
    expect(demoData.activeApiKey).toBe(DEMO_RAW_API_KEY);
  });

  it("initializes an empty workspace with unique key for custom email users", async () => {
    const { user } = await findOrCreateUserByEmail(
      "dev@company.io",
      "Dev User"
    );

    const customData = await getDashboardData({
      userId: user.id,
      userEmail: user.email,
      isDemo: false,
      range: "30d",
    });

    expect(customData.isDemoWorkspace).toBe(false);
    expect(customData.demoApiKey).toBeNull();
    expect(customData.kpis.totalRequests).toBe(0);
    expect(customData.kpis.totalUsdSaved).toBe(0);
    expect(customData.recentLogs).toHaveLength(0);
    // Raw keys are strictly one-time: DB stores only SHA-256 hash & masked preview
    expect(customData.activeApiKey).toBeNull();
    expect(customData.apiKeys[0]?.rawKeyPreview).toMatch(/^ts_live_/);
  });

  it("hashes newly created API keys without storing raw keys and verifies via SHA-256", async () => {
    const { user, project } = await findOrCreateUserByEmail("lead@ai.dev");
    const { rawKey } = await createApiKey(project.id, "Staging Key");

    const updated = await getDashboardData({
      userId: user.id,
      userEmail: user.email,
      isDemo: false,
      range: "30d",
    });

    expect(updated.activeApiKey).toBeNull();
    expect(updated.apiKeys[0]?.name).toBe("Staging Key");
    const verified = await verifyApiKey(rawKey);
    expect(verified.valid).toBe(true);
    expect(verified.projectId).toBe(project.id);
  });

  it("isolates telemetry, API keys, and cross-user project access across multiple projects", async () => {
    const { user: userA, project: projA1 } = await findOrCreateUserByEmail("alice@multi.dev");
    const { project: projA2, rawApiKey: keyA2 } = await createProjectForUser({
      userId: userA.id,
      userEmail: userA.email,
      isDemo: false,
      name: "Customer Support RAG",
    });

    expect(projA2.name).toBe("Customer Support RAG");
    expect(keyA2).toMatch(/^ts_live_/);

    // Key resolves strictly to Project A2
    const verified = await verifyApiKey(keyA2);
    expect(verified.valid).toBe(true);
    expect(verified.projectId).toBe(projA2.id);

    // Log a request strictly into Project A2
    await insertRequestLog({
      projectId: projA2.id,
      apiKeyId: verified.apiKeyId ?? null,
      model: "gpt-4o",
      provider: "openai",
      optimizationTag: "llmlingua-v2",
      baselineTokens: 5000,
      actualPromptTokens: 2000,
      completionTokens: 200,
      tokensSaved: 3000,
      compressionRatio: 60,
      baselineCostUsd: 0.0145,
      actualCostUsd: 0.007,
      usdSaved: 0.0075,
      latencyMs: 320,
      proxyOverheadMs: 3,
      isStreaming: false,
      statusCode: 200,
    });

    const dashA1 = await getDashboardData({
      userId: userA.id,
      userEmail: userA.email,
      isDemo: false,
      projectId: projA1.id,
    });
    const dashA2 = await getDashboardData({
      userId: userA.id,
      userEmail: userA.email,
      isDemo: false,
      projectId: projA2.id,
    });

    expect(dashA1.project.id).toBe(projA1.id);
    expect(dashA1.kpis.totalRequests).toBe(0);
    expect(dashA2.project.id).toBe(projA2.id);
    expect(dashA2.kpis.totalRequests).toBe(1);
    expect(dashA2.kpis.totalTokensSaved).toBe(3000);
    expect(dashA2.activeApiKey).toBeNull();

    const listed = await listUserProjects({
      userId: userA.id,
      userEmail: userA.email,
      isDemo: false,
    });
    expect(listed.projects).toHaveLength(2);
    expect(listed.projects.find((p) => p.id === projA2.id)?.totalRequests).toBe(1);

    // Cross-user isolation: strict check throws 403 ProjectAccessError
    const { user: userB } = await findOrCreateUserByEmail("bob@other.dev");
    await expect(
      getDashboardData({
        userId: userB.id,
        userEmail: userB.email,
        isDemo: false,
        projectId: projA2.id,
        strictProjectCheck: true,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Non-existent project throws 404 ProjectAccessError
    await expect(
      getDashboardData({
        userId: userB.id,
        userEmail: userB.email,
        isDemo: false,
        projectId: "proj_does_not_exist",
        strictProjectCheck: true,
      })
    ).rejects.toBeInstanceOf(ProjectAccessError);
  });
});
