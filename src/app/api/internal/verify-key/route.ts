import { NextRequest, NextResponse } from "next/server";
import { getInternalSecret, timingSafeEqualStrings } from "@/lib/crypto";
import { verifyApiKey } from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("x-internal-secret") || "";
  if (!timingSafeEqualStrings(authHeader, getInternalSecret())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { apiKey?: string };
    const result = await verifyApiKey(body.apiKey || "");
    return NextResponse.json(result);
  } catch (err) {
    safeErrorLog("Internal verify-key error", err);
    return NextResponse.json({ valid: false }, { status: 400 });
  }
}
