import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as ingestPost } from "@/app/api/internal/ingest/route";
import { POST as verifyKeyPost } from "@/app/api/internal/verify-key/route";
import {
  OPTIONS as proxyOptions,
  POST as proxyPost,
} from "@/app/api/v1/chat/completions/route";
import { getPrismaClient } from "@/lib/db/prisma";
import { DEMO_PROJECT_ID, DEMO_RAW_API_KEY } from "@/lib/db/seed-data";
import {
  getDashboardData,
  getDbPaths,
  resetAndSeedLocalDb,
} from "@/lib/db/store";
import { clearProxyKeyCache } from "@/lib/proxy-key-cache";

describe("Production Deployment & Serverless Compatibility", () => {
  let tempDir = "";
  const prevVercel = process.env.VERCEL;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSupabaseService = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(async () => {
    clearProxyKeyCache();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "tokensave-deploy-"));
    process.env.TOKENSAVE_DB_PATH = path.join(tempDir, "db.json");
    delete process.env.DATABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await resetAndSeedLocalDb();

    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const parsed = new URL(url);
        const nextReq = new NextRequest(url, {
          method: init?.method || "POST",
          headers: init?.headers,
          body: init?.body,
        });
        if (parsed.pathname === "/api/internal/verify-key") {
          return verifyKeyPost(nextReq);
        }
        if (parsed.pathname === "/api/internal/ingest") {
          return ingestPost(nextReq);
        }
        throw new Error(`Unexpected external fetch in test: ${url}`);
      }
    );
  });

  afterEach(async () => {
    clearProxyKeyCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.TOKENSAVE_DB_PATH;
    if (prevVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = prevVercel;
    }
    if (prevDbUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = prevDbUrl;
    }
    if (prevSupabaseUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupabaseUrl;
    }
    if (prevSupabaseService === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupabaseService;
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("routes local fallback storage to os.tmpdir() on Vercel serverless deployments", () => {
    delete process.env.TOKENSAVE_DB_PATH;
    process.env.VERCEL = "1";

    const paths = getDbPaths();
    const resolvedTmp = path.resolve(os.tmpdir());
    expect(path.resolve(paths.file).startsWith(resolvedTmp)).toBe(true);
    expect(paths.file.includes(process.cwd())).toBe(false);
  });

  it("returns null Prisma client when DATABASE_URL is unset and caches singleton when set", () => {
    delete process.env.TOKENSAVE_DB_PATH;
    delete process.env.DATABASE_URL;
    expect(getPrismaClient()).toBeNull();

    process.env.DATABASE_URL =
      "postgresql://postgres:postgres@localhost:5432/tokensave?schema=public";
    const clientA = getPrismaClient();
    const clientB = getPrismaClient();
    expect(clientA).not.toBeNull();
    expect(clientA).toBe(clientB);
  });

  it("responds to CORS OPTIONS preflight exposing X-TokenSave-* headers", async () => {
    const res = await proxyOptions();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-expose-headers")).toContain(
      "X-TokenSave-Tokens-Saved"
    );
    expect(res.headers.get("access-control-expose-headers")).toContain(
      "X-TokenSave-USD-Saved"
    );
    expect(res.headers.get("access-control-expose-headers")).toContain(
      "X-TokenSave-Compression-Ratio"
    );
  });

  it("handles non-streaming proxy POST and persists telemetry metrics", async () => {
    const req = new NextRequest("https://tokensave.vercel.app/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${DEMO_RAW_API_KEY}`,
        "X-Baseline-Tokens": "4800",
        "X-Mock-Prompt-Tokens": "1900",
        "X-Optimization-Tag": "llmlingua-v2",
        "X-Mock-Upstream": "true",
      },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [{ role: "user", content: "Summarize pruned context" }],
      }),
    });

    const res = await proxyPost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-tokensave-tag")).toBe("llmlingua-v2");
    expect(res.headers.get("x-tokensave-baseline-tokens")).toBe("4800");
    expect(res.headers.get("x-tokensave-tokens-saved")).toBe("2900");
    expect(res.headers.get("x-tokensave-compression-ratio")).toBe("60.42");
    expect(Number(res.headers.get("x-tokensave-usd-saved"))).toBeGreaterThan(0);

    const json = await res.json();
    expect(json.usage.prompt_tokens).toBe(1900);
    expect(json.tokensave.tokens_saved).toBe(2900);

    const dashboard = await getDashboardData({
      projectId: DEMO_PROJECT_ID,
      range: "24h",
    });
    expect(dashboard.kpis.totalRequests).toBe(46);
  });

  it("handles streaming SSE proxy POST cleanly with [DONE] terminator", async () => {
    const req = new NextRequest("https://tokensave.vercel.app/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${DEMO_RAW_API_KEY}`,
        "X-Baseline-Tokens": "3600",
        "X-Mock-Prompt-Tokens": "1500",
        "X-Optimization-Tag": "rag-prune",
        "X-Mock-Upstream": "true",
      },
      body: JSON.stringify({
        model: "gpt-4o",
        stream: true,
        messages: [{ role: "user", content: "Stream pruned summary" }],
      }),
    });

    const res = await proxyPost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("x-tokensave-tokens-saved")).toBe("2100");

    const streamText = await res.text();
    expect(streamText).toContain("data: ");
    expect(streamText).toContain("data: [DONE]");
  });

  it("falls back to internal verify-key and ingest when Supabase REST returns empty or 401 for demo key, while rejecting invalid keys", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_test_key";

    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const parsed = new URL(url);
        if (parsed.hostname === "example.supabase.co") {
          if (parsed.pathname.includes("/rest/v1/api_keys")) {
            return new Response(JSON.stringify([]), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (parsed.pathname.includes("/rest/v1/request_logs")) {
            return new Response(JSON.stringify({ message: "Unauthorized" }), {
              status: 401,
              headers: { "Content-Type": "application/json" },
            });
          }
        }

        const nextReq = new NextRequest(url, {
          method: init?.method || "POST",
          headers: init?.headers,
          body: init?.body,
        });
        if (parsed.pathname === "/api/internal/verify-key") {
          return verifyKeyPost(nextReq);
        }
        if (parsed.pathname === "/api/internal/ingest") {
          return ingestPost(nextReq);
        }
        throw new Error(`Unexpected external fetch in test: ${url}`);
      }
    );

    const demoReq = new NextRequest(
      "https://tokensave.vercel.app/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${DEMO_RAW_API_KEY}`,
          "X-Baseline-Tokens": "4200",
          "X-Mock-Prompt-Tokens": "1700",
          "X-Optimization-Tag": "llmlingua-v2",
          "X-Mock-Upstream": "true",
        },
        body: JSON.stringify({
          model: "gpt-4o",
          messages: [{ role: "user", content: "Demo fallback check" }],
        }),
      }
    );

    const demoRes = await proxyPost(demoReq);
    expect(demoRes.status).toBe(200);
    const demoJson = await demoRes.json();
    expect(demoJson.tokensave.tokens_saved).toBe(2500);

    const dashboard = await getDashboardData({
      projectId: DEMO_PROJECT_ID,
      range: "24h",
    });
    expect(dashboard.kpis.totalRequests).toBe(46);

    const invalidReq = new NextRequest(
      "https://tokensave.vercel.app/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer ts_live_invalid_000000000000",
          "X-Baseline-Tokens": "4200",
          "X-Mock-Upstream": "true",
        },
        body: JSON.stringify({
          model: "gpt-4o",
          messages: [{ role: "user", content: "Invalid key check" }],
        }),
      }
    );
    const invalidRes = await proxyPost(invalidReq);
    expect(invalidRes.status).toBe(401);
  });
});
