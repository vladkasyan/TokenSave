import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  createApiKey,
  getDashboardData,
  ProjectAccessError,
  revokeApiKey,
} from "@/lib/db/store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorLog } from "@/lib/redact";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`keys:${session.userId}:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many API key operations. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        }
      );
    }

    const body = (await req.json()) as { name?: string; projectId?: string };
    const projectId =
      body.projectId ||
      req.nextUrl.searchParams.get("project") ||
      req.nextUrl.searchParams.get("projectId") ||
      undefined;

    const dashboard = await getDashboardData({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name,
      isDemo: session.isDemo,
      projectId,
      strictProjectCheck: Boolean(projectId),
    });

    const { record, rawKey } = await createApiKey(
      dashboard.project.id,
      body.name || "New Proxy Key"
    );

    return NextResponse.json({
      key: {
        id: record.id,
        name: record.name,
        keyPrefix: record.keyPrefix,
        rawKeyPreview: record.rawKeyPreview,
        isActive: record.isActive,
        lastUsedAt: record.lastUsedAt,
        createdAt: record.createdAt,
      },
      rawKey,
    });
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    safeErrorLog("Create key error", err);
    return NextResponse.json(
      { error: "Failed to create API key." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`keys:${session.userId}:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many API key operations. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        }
      );
    }

    const projectId =
      req.nextUrl.searchParams.get("project") ||
      req.nextUrl.searchParams.get("projectId") ||
      undefined;

    const dashboard = await getDashboardData({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name,
      isDemo: session.isDemo,
      projectId,
      strictProjectCheck: Boolean(projectId),
    });

    const keyId = req.nextUrl.searchParams.get("id");
    if (!keyId) {
      return NextResponse.json({ error: "Missing key id" }, { status: 400 });
    }

    const ok = await revokeApiKey(dashboard.project.id, keyId);
    return NextResponse.json({ ok });
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    safeErrorLog("Revoke key error", err);
    return NextResponse.json(
      { error: "Failed to revoke API key." },
      { status: 500 }
    );
  }
}
