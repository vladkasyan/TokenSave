import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  getDashboardData,
  ProjectAccessError,
  saveProjectProviderKey,
} from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";
import type { UpstreamProvider } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    const body = (await req.json()) as {
      projectId?: string;
      providerKey?: string;
      defaultProvider?: UpstreamProvider;
    };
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

    const provider: UpstreamProvider =
      body.defaultProvider === "anthropic" ||
      body.defaultProvider === "openrouter" ||
      body.defaultProvider === "deepseek" ||
      body.defaultProvider === "google"
        ? body.defaultProvider
        : "openai";

    await saveProjectProviderKey(
      dashboard.project.id,
      typeof body.providerKey === "string" ? body.providerKey : "",
      provider
    );

    return NextResponse.json({
      ok: true,
      hasProviderKey: Boolean(body.providerKey?.trim()),
      defaultProvider: provider,
    });
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    safeErrorLog("Project settings error", err);
    return NextResponse.json(
      { error: "Failed to update project settings." },
      { status: 500 }
    );
  }
}
