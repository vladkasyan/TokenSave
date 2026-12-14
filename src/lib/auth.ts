import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";
import { DEMO_USER_ID } from "@/lib/db/seed-data";

const SESSION_COOKIE = "tokensave_session";
const DEFAULT_AUTH_SECRET =
  "tokensave-dev-auth-secret-change-in-production-32chars";

function getAuthSecret(): Uint8Array {
  const raw = (process.env.AUTH_SECRET || "").trim();
  if (
    process.env.NODE_ENV === "production" &&
    (!raw || raw === DEFAULT_AUTH_SECRET || raw.length < 16)
  ) {
    throw new Error(
      "AUTH_SECRET is required in production (min 16 characters)."
    );
  }
  return new TextEncoder().encode(raw || DEFAULT_AUTH_SECRET);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name?: string;
  isDemo?: boolean;
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    name: payload.name,
    isDemo: Boolean(payload.isDemo),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getAuthSecret());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecret());
    if (!payload.sub) return null;
    return {
      userId: payload.sub,
      email: typeof payload.email === "string" ? payload.email : "alex@acme.dev",
      name: typeof payload.name === "string" ? payload.name : undefined,
      isDemo: Boolean(payload.isDemo),
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (token) {
      const verified = await verifySessionToken(token);
      if (verified) {
        return {
          userId: verified.userId,
          email: verified.email,
          name: verified.name,
          isDemo: Boolean(verified.isDemo),
        };
      }
    }
  } catch {
    // Fallback to demo user when called outside request cookie context
  }
  return {
    userId: DEMO_USER_ID,
    email: "alex@acme.dev",
    name: "Alex Rivera",
    isDemo: true,
  };
}

export async function getSessionUserId(): Promise<string> {
  const session = await getSession();
  return session.userId;
}

export { SESSION_COOKIE };
