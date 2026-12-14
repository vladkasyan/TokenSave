import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as authPost } from "@/app/api/auth/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { SESSION_COOKIE } from "@/lib/auth";
import { resetAndSeedLocalDb } from "@/lib/db/store";
import { hashPassword, verifyPassword } from "@/lib/password";

function jsonReq(url: string, body: Record<string, unknown>): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Auth Flow & Scrypt Password Verification", () => {
  let tempDir = "";

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "tokensave-auth-"));
    process.env.TOKENSAVE_DB_PATH = path.join(tempDir, "db.json");
    await resetAndSeedLocalDb();
  });

  afterEach(async () => {
    delete process.env.TOKENSAVE_DB_PATH;
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("hashes passwords with scrypt and verifies valid vs invalid passwords", async () => {
    const hash = await hashPassword("super-secret-pass");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(await verifyPassword("super-secret-pass", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
    expect(await verifyPassword("super-secret-pass", null)).toBe(false);
  });

  it("rejects empty password in Sign In and invalid inputs in Create Account", async () => {
    const emptySignin = await authPost(
      jsonReq("http://localhost:3000/api/auth", {
        mode: "signin",
        email: "alex@acme.dev",
        password: "",
      })
    );
    expect(emptySignin.status).toBe(400);
    expect((await emptySignin.json()).error).toMatch(/Password is required/i);

    const missingNameSignup = await authPost(
      jsonReq("http://localhost:3000/api/auth", {
        mode: "signup",
        email: "new@dev.io",
        name: "   ",
        password: "validpassword123",
      })
    );
    expect(missingNameSignup.status).toBe(400);
    expect((await missingNameSignup.json()).error).toMatch(/Full name is required/i);

    const shortPassSignup = await authPost(
      jsonReq("http://localhost:3000/api/auth", {
        mode: "signup",
        email: "new@dev.io",
        name: "New Dev",
        password: "short",
      })
    );
    expect(shortPassSignup.status).toBe(400);
    expect((await shortPassSignup.json()).error).toMatch(/at least 8 characters/i);
  });

  it("creates an account, prevents duplicate email, and verifies credentials on sign in", async () => {
    const signupRes = await authPost(
      jsonReq("http://localhost:3000/api/auth", {
        mode: "signup",
        email: "jane@startup.dev",
        name: "Jane Doe",
        password: "strong-password-99",
      })
    );
    expect(signupRes.status).toBe(201);
    const signupJson = await signupRes.json();
    expect(signupJson.user.name).toBe("Jane Doe");
    expect(signupRes.cookies.get(SESSION_COOKIE)?.value).toBeTruthy();

    const duplicateRes = await authPost(
      jsonReq("http://localhost:3000/api/auth", {
        mode: "signup",
        email: "jane@startup.dev",
        name: "Jane Clone",
        password: "another-password-99",
      })
    );
    expect(duplicateRes.status).toBe(409);

    const badPassRes = await authPost(
      jsonReq("http://localhost:3000/api/auth", {
        mode: "signin",
        email: "jane@startup.dev",
        password: "wrong-password",
      })
    );
    expect(badPassRes.status).toBe(401);
    expect((await badPassRes.json()).error).toBe("Invalid email or password");

    const okSigninRes = await authPost(
      jsonReq("http://localhost:3000/api/auth", {
        mode: "signin",
        email: "jane@startup.dev",
        password: "strong-password-99",
      })
    );
    expect(okSigninRes.status).toBe(200);
    expect((await okSigninRes.json()).user.name).toBe("Jane Doe");
    expect(okSigninRes.cookies.get(SESSION_COOKIE)?.value).toBeTruthy();
  });

  it("clears the session cookie on POST /api/auth/logout", async () => {
    const res = await logoutPost();
    expect(res.status).toBe(200);
    const cookie = res.cookies.get(SESSION_COOKIE);
    expect(cookie?.value).toBe("");
    expect(cookie?.maxAge).toBe(0);
  });
});
