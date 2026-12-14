import { NextRequest, NextResponse } from "next/server";
import { getInternalSecret, timingSafeEqualStrings } from "@/lib/crypto";
import { insertRequestLog } from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";
import type { RequestLogRecord } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("x-internal-secret") || "";
  if (!timingSafeEqualStrings(authHeader, getInternalSecret())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as Omit<
      RequestLogRecord,
      "id" | "createdAt"
    >;
    const saved = await insertRequestLog(body);
    return NextResponse.json({ ok: true, id: saved.id });
  } catch (err) {
    safeErrorLog("Failed to ingest request log", err);
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
}
