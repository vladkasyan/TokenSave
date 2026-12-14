import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { calculateTokenSavings, evaluateMonthlyQuota } from "@/lib/calculator";
import {
  getDashboardData,
  insertRequestLog,
  ProjectAccessError,
} from "@/lib/db/store";
import { safeErrorLog } from "@/lib/redact";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    const body = (await req.json()) as {
      projectId?: string;
      model?: string;
      optimizationTag?: string;
      baselineTokens?: number;
      actualPromptTokens?: number;
    };

    const dashboard = await getDashboardData({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name,
      isDemo: session.isDemo,
      projectId: body.projectId,
      strictProjectCheck: Boolean(body.projectId),
    });

    const quota = evaluateMonthlyQuota({
      plan: dashboard.user.plan,
      monthlyCount: dashboard.kpis.monthlyRequestsUsed,
      monthlyLimit: dashboard.project.monthlyRequestLimit,
    });

    const model =
      typeof body.model === "string" && body.model.trim()
        ? body.model.trim()
        : "gpt-4o";
    const actualPromptTokens =
      typeof body.actualPromptTokens === "number" &&
      Number.isFinite(body.actualPromptTokens)
        ? Math.max(100, Math.floor(body.actualPromptTokens))
        : 1650;
    const baselineTokens =
      typeof body.baselineTokens === "number" &&
      Number.isFinite(body.baselineTokens)
        ? Math.max(actualPromptTokens, Math.floor(body.baselineTokens))
        : 4500;

    const savings = calculateTokenSavings({
      model,
      baselineTokensInput: baselineTokens,
      actualPromptTokens,
      completionTokens: 44,
      optimizationTag: body.optimizationTag || "llmlingua-v2",
    });

    if (!quota.exceeded) {
      await insertRequestLog({
        projectId: dashboard.project.id,
        apiKeyId: dashboard.apiKeys.find((k) => k.isActive)?.id ?? null,
        model,
        provider: savings.provider,
        optimizationTag: savings.optimizationTag,
        baselineTokens: savings.baselineTokens,
        actualPromptTokens: savings.actualPromptTokens,
        completionTokens: savings.completionTokens,
        tokensSaved: savings.tokensSaved,
        compressionRatio: savings.compressionRatio,
        baselineCostUsd: savings.baselineCostUsd,
        actualCostUsd: savings.actualCostUsd,
        usdSaved: savings.usdSaved,
        latencyMs: 21,
        proxyOverheadMs: 3,
        isStreaming: false,
        statusCode: 200,
      });
    }

    return NextResponse.json({
      tokensave: {
        optimization_tag: savings.optimizationTag,
        baseline_tokens: savings.baselineTokens,
        actual_prompt_tokens: savings.actualPromptTokens,
        tokens_saved: savings.tokensSaved,
        compression_ratio: savings.compressionRatio,
        usd_saved: savings.usdSaved,
        proxy_overhead_ms: 3,
      },
      quotaExceeded: quota.exceeded,
    });
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    safeErrorLog("Test request simulator error", err);
    return NextResponse.json(
      { error: "Failed to simulate proxy request." },
      { status: 500 }
    );
  }
}
