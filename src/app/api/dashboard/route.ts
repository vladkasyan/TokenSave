import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getDashboardData, ProjectAccessError } from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";
import type { TimeRange } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    const rangeParam = req.nextUrl.searchParams.get("range");
    const tagParam = req.nextUrl.searchParams.get("tag") || "all";
    const projectId =
      req.nextUrl.searchParams.get("project") ||
      req.nextUrl.searchParams.get("projectId") ||
      undefined;

    const range: TimeRange =
      rangeParam === "24h" || rangeParam === "7d" || rangeParam === "30d"
        ? rangeParam
        : "30d";

    const data = await getDashboardData({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name,
      isDemo: session.isDemo,
      projectId,
      strictProjectCheck: Boolean(projectId),
      range,
      tag: tagParam,
    });

    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    safeErrorLog("Dashboard GET error", err);
    return NextResponse.json(
      { error: "Failed to load dashboard telemetry." },
      { status: 500 }
    );
  }
}
