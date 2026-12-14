import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { DEMO_USER_ID } from "@/lib/db/seed-data";
import { getUserByEmail, registerUser } from "@/lib/db/store";
import { hashPassword, verifyPassword } from "@/lib/password";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorLog } from "@/lib/redact";

export const runtime = "nodejs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      mode?: "demo" | "signin" | "signup" | "logout";
      email?: string;
      name?: string;
      password?: string;
    };

    if (body.mode === "logout") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(SESSION_COOKIE, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 0,
      });
      return res;
    }

    if (body.mode === "demo") {
      const token = await createSessionToken({
        userId: DEMO_USER_ID,
        email: "alex@acme.dev",
        name: "Alex Rivera",
        isDemo: true,
      });
      const res = NextResponse.json({ ok: true, userId: DEMO_USER_ID });
      setSessionCookie(res, token);
      return res;
    }

    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`auth:${ip}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error:
            "Too many authentication attempts. Please try again shortly.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        }
      );
    }

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid work email address." },
        { status: 400 }
      );
    }

    const password = typeof body.password === "string" ? body.password : "";

    if (body.mode === "signup") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) {
        return NextResponse.json(
          { error: "Full name is required." },
          { status: 400 }
        );
      }
      if (password.length < 8) {
        return NextResponse.json(
          { error: "Password must be at least 8 characters." },
          { status: 400 }
        );
      }

      const existing = await getUserByEmail(email);
      if (existing) {
        return NextResponse.json(
          {
            error:
              "An account with this email already exists. Please sign in instead.",
          },
          { status: 409 }
        );
      }

      const passwordHash = await hashPassword(password);
      const { user } = await registerUser({ email, name, passwordHash });

      const token = await createSessionToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        isDemo: false,
      });

      const res = NextResponse.json(
        {
          ok: true,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            plan: user.plan,
          },
        },
        { status: 201 }
      );
      setSessionCookie(res, token);
      return res;
    }

    if (!password) {
      return NextResponse.json(
        { error: "Password is required." },
        { status: 400 }
      );
    }

    const user = await getUserByEmail(email);
    const valid =
      user !== null &&
      Boolean(user.passwordHash) &&
      (await verifyPassword(password, user.passwordHash));

    if (!valid || !user) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      isDemo: user.id === DEMO_USER_ID,
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        plan: user.plan,
      },
    });
    setSessionCookie(res, token);
    return res;
  } catch (err) {
    if (err instanceof Error && err.message === "EMAIL_ALREADY_EXISTS") {
      return NextResponse.json(
        {
          error:
            "An account with this email already exists. Please sign in instead.",
        },
        { status: 409 }
      );
    }
    safeErrorLog("Auth error", err);
    return NextResponse.json(
      { error: "Authentication request failed." },
      { status: 500 }
    );
  }
}
