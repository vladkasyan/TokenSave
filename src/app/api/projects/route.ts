import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  createProjectForUser,
  listUserProjects,
  sanitizeProjectName,
} from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    const data = await listUserProjects({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name,
      isDemo: session.isDemo,
    });
    return NextResponse.json(data);
  } catch (err) {
    safeErrorLog("Projects GET error", err);
    return NextResponse.json(
      { error: "Failed to load projects." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    const body = (await req.json()) as { name?: string };
    const cleanName = sanitizeProjectName(
      typeof body.name === "string" ? body.name : ""
    );

    const result = await createProjectForUser({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name,
      isDemo: session.isDemo,
      name: cleanName,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create project.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
