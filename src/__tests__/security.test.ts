import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as authPost } from "@/app/api/auth/route";
import { GET as dashboardGet } from "@/app/api/dashboard/route";
import { POST as keysPost } from "@/app/api/keys/route";
import { POST as projectsPost } from "@/app/api/projects/route";
import { POST as settingsPost } from "@/app/api/projects/settings/route";
import { POST as checkoutPost } from "@/app/api/stripe/checkout/route";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth";
import {
  decryptSecret,
  encryptSecret,
  timingSafeEqualStrings,
} from "@/lib/crypto";
import {
  createApiKey,
  findOrCreateUserByEmail,
  resetAndSeedLocalDb,
  sanitizeProjectName,
  verifyApiKey,
} from "@/lib/db/store";
import {
  resolveUpstreamTarget,
  UpstreamSsrfError,
  validateUpstreamUrl,
} from "@/lib/pricing";
import { checkRateLimit, resetRateLimits } from "@/lib/rate-limit";
import { redactSensitiveText } from "@/lib/redact";

let mockedCookieValue: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE && mockedCookieValue
        ? { value: mockedCookieValue }
        : undefined,
  }),
}));

describe("Zero-Trust Security Hardening", () => {
  let tempDir = "";
  let dbPath = "";

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "tokensave-sec-"));
    dbPath = path.join(tempDir, "db.json");
    process.env.TOKENSAVE_DB_PATH = dbPath;
    mockedCookieValue = undefined;
    resetRateLimits();
    await resetAndSeedLocalDb();
  });

  afterEach(async () => {
    delete process.env.TOKENSAVE_DB_PATH;
    vi.unstubAllEnvs();
    mockedCookieValue = undefined;
    resetRateLimits();
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("blocks cross-user IDOR access with 403 Forbidden and missing projects with 404", async () => {
    const { user: userA, project: projA } = await findOrCreateUserByEmail(
      "owner-a@sec.dev",
      "Owner A"
    );
    const { user: userB } = await findOrCreateUserByEmail(
      "attacker-b@sec.dev",
      "Attacker B"
    );

    expect(userA.id).not.toBe(userB.id);

    // Authenticate requests as Attacker B
    mockedCookieValue = await createSessionToken({
      userId: userB.id,
      email: userB.email,
      name: userB.name,
      isDemo: false,
    });

    const dashForbidden = await dashboardGet(
      new NextRequest(
        `http://localhost:3000/api/dashboard?project=${projA.id}`
      )
    );
    expect(dashForbidden.status).toBe(403);

    const keyForbidden = await keysPost(
      new NextRequest("http://localhost:3000/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: projA.id, name: "Hijack Key" }),
      })
    );
    expect(keyForbidden.status).toBe(403);

    const settingsForbidden = await settingsPost(
      new NextRequest("http://localhost:3000/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: projA.id,
          providerKey: "sk-evil",
          defaultProvider: "openai",
        }),
      })
    );
    expect(settingsForbidden.status).toBe(403);

    const checkoutForbidden = await checkoutPost(
      new NextRequest("http://localhost:3000/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: projA.id }),
      })
    );
    expect(checkoutForbidden.status).toBe(403);

    const notFoundRes = await dashboardGet(
      new NextRequest(
        "http://localhost:3000/api/dashboard?project=proj_nonexistent_999"
      )
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("stores only SHA-256 keyHash in persistence and never writes raw ts_live_ keys to disk", async () => {
    const { project } = await findOrCreateUserByEmail("hash@sec.dev");
    const { record, rawKey } = await createApiKey(project.id, "Zero Trust Key");

    const diskContents = await fs.readFile(dbPath, "utf8");
    expect(diskContents).not.toContain(rawKey);
    expect(diskContents).toContain(record.keyHash);
    expect(diskContents).toContain(record.rawKeyPreview);

    const valid = await verifyApiKey(rawKey);
    expect(valid.valid).toBe(true);
    expect(valid.projectId).toBe(project.id);

    const tamperedLastChar = rawKey.endsWith("0") ? "1" : "0";
    const invalid = await verifyApiKey(`${rawKey.slice(0, -1)}${tamperedLastChar}`);
    expect(invalid.valid).toBe(false);

    expect(timingSafeEqualStrings("abc123", "abc123")).toBe(true);
    expect(timingSafeEqualStrings("abc123", "abc124")).toBe(false);
    expect(timingSafeEqualStrings("abc123", "abc1234")).toBe(false);
  });

  it("fails closed in production when ENCRYPTION_KEY or AUTH_SECRET is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENCRYPTION_KEY", "");
    vi.stubEnv("ENCRYPTION_SECRET", "");
    vi.stubEnv("AUTH_SECRET", "");

    await expect(encryptSecret("sk-test-secret")).rejects.toThrow(
      /ENCRYPTION_KEY is required/i
    );
    await expect(
      createSessionToken({ userId: "u1", email: "a@b.com" })
    ).rejects.toThrow(/AUTH_SECRET is required/i);

    vi.stubEnv("ENCRYPTION_KEY", "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6");
    vi.stubEnv("AUTH_SECRET", "z9y8x7w6v5u4t3s2r1q0p9o8n7m6l5k4");

    const encrypted = await encryptSecret("sk-proj-real-key");
    expect(encrypted).not.toContain("sk-proj-real-key");
    expect(await decryptSecret(encrypted)).toBe("sk-proj-real-key");
  });

  it("enforces strict HTTPS SSRF allowlist on upstream LLM endpoints", () => {
    const blockedUrls = [
      "http://api.openai.com/v1/chat/completions",
      "https://localhost:3000/api/internal/ingest",
      "https://127.0.0.1/v1",
      "https://10.0.0.5/v1",
      "https://172.16.0.1/v1",
      "https://192.168.1.1/v1",
      "http://169.254.169.254/latest/meta-data/",
      "https://[::1]/v1",
      "https://user:pass@api.openai.com/v1",
      "https://api.openai.com:8443/v1",
      "https://evil.attacker.com/v1",
    ];

    for (const url of blockedUrls) {
      expect(() => validateUpstreamUrl(url)).toThrow(UpstreamSsrfError);
      expect(() =>
        resolveUpstreamTarget({ model: "gpt-4o", overrideBaseUrl: url })
      ).toThrow(UpstreamSsrfError);
    }

    const allowedUrls = [
      "https://api.openai.com/v1",
      "https://api.anthropic.com/v1",
      "https://openrouter.ai/api/v1",
      "https://api.deepseek.com",
      "https://generativelanguage.googleapis.com/v1beta/openai",
    ];
    for (const url of allowedUrls) {
      expect(() => validateUpstreamUrl(url)).not.toThrow();
    }
  });

  it("validates & sanitizes project names (2-60 chars) on POST /api/projects", async () => {
    expect(() => sanitizeProjectName("A")).toThrow();
    expect(() => sanitizeProjectName("x".repeat(61))).toThrow();
    expect(sanitizeProjectName("  <Support>  Bot  ")).toBe("Support Bot");

    const badRes = await projectsPost(
      new NextRequest("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "A" }),
      })
    );
    expect(badRes.status).toBe(400);
  });

  it("rate-limits repeated auth attempts and redacts secrets/messages from logs", async () => {
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit("test-bucket", 3, 60_000, 1000).allowed).toBe(true);
    }
    const blocked = checkRateLimit("test-bucket", 3, 60_000, 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // Auth endpoint rate limit
    for (let i = 0; i < 15; i++) {
      const r = await authPost(
        new NextRequest("http://localhost:3000/api/auth", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "203.0.113.10",
          },
          body: JSON.stringify({
            mode: "signin",
            email: "nobody@sec.dev",
            password: "wrong-password",
          }),
        })
      );
      expect(r.status).toBe(401);
    }
    const throttled = await authPost(
      new NextRequest("http://localhost:3000/api/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "203.0.113.10",
        },
        body: JSON.stringify({
          mode: "signin",
          email: "nobody@sec.dev",
          password: "wrong-password",
        }),
      })
    );
    expect(throttled.status).toBe(429);

    const scrubbed = redactSensitiveText(
      'Failed with Bearer ts_live_abc123xyz and sk-proj-secret999 payload {"messages":[{"role":"user","content":"private"}]}'
    );
    expect(scrubbed).not.toContain("ts_live_abc123xyz");
    expect(scrubbed).not.toContain("sk-proj-secret999");
    expect(scrubbed).not.toContain("private");
  });
});
