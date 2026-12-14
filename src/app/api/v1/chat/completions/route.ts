import { after, NextRequest, NextResponse } from "next/server";
import {
  calculateTokenSavings,
  estimateTokensFromMessages,
  evaluateMonthlyQuota,
  parseBaselineTokens,
  sanitizeOptimizationTag,
} from "@/lib/calculator";
import {
  decryptSecret,
  generateRandomHex,
  getInternalSecret,
  sha256Hex,
  timingSafeEqualStrings,
} from "@/lib/crypto";
import { DEMO_RAW_API_KEY } from "@/lib/db/seed-data";
import { resolveUpstreamTarget, UpstreamSsrfError } from "@/lib/pricing";
import {
  PROXY_KEY_CACHE,
  type VerifiedKeyCacheEntry,
} from "@/lib/proxy-key-cache";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { redactSensitiveText } from "@/lib/redact";
import { SseUsageExtractor } from "@/lib/sse-parser";
import type { UpstreamProvider, UserPlan } from "@/lib/types";

export const runtime = "edge";

const CACHE_TTL_MS = 10_000;

async function fetchInternal(
  origin: string,
  pathname: string,
  init: RequestInit
): Promise<Response> {
  const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();
  const headers = new Headers(init.headers);
  if (bypassSecret) {
    headers.set("x-vercel-protection-bypass", bypassSecret);
  }
  const requestInit: RequestInit = { ...init, headers };

  try {
    return await fetch(`${origin}${pathname}`, requestInit);
  } catch (err) {
    if (origin.includes("//localhost")) {
      const ipv4Origin = origin.replace("//localhost", "//127.0.0.1");
      return await fetch(`${ipv4Origin}${pathname}`, requestInit);
    }
    throw err;
  }
}

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Provider-Key, X-Baseline-Tokens, X-Optimization-Tag, X-Upstream-Base-Url, X-Upstream-Provider, X-Mock-Upstream, X-Mock-Prompt-Tokens, X-Strict-Quota",
    "Access-Control-Expose-Headers":
      "X-TokenSave-Tag, X-TokenSave-Baseline-Tokens, X-TokenSave-Tokens-Saved, X-TokenSave-USD-Saved, X-TokenSave-Compression-Ratio, X-TokenSave-Proxy-Overhead-Ms, X-TokenSave-Quota-Exceeded, X-TokenSave-Warning",
  };
}

function openAiError(message: string, status: number, type = "invalid_request_error") {
  return NextResponse.json(
    {
      error: {
        message,
        type,
        code: status,
      },
    },
    { status, headers: corsHeaders() }
  );
}

async function verifyProjectKeyEdge(
  rawKey: string,
  origin: string
): Promise<VerifiedKeyCacheEntry> {
  if (!rawKey || !rawKey.startsWith("ts_live_")) {
    return { valid: false, expiresAt: 0 };
  }

  const cacheKey = await sha256Hex(rawKey);
  const cached = PROXY_KEY_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  // Edge-native direct Supabase REST verification when configured
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (supabaseUrl && supabaseServiceKey) {
    try {
      const headers = {
        apikey: supabaseServiceKey,
        Authorization: `Bearer ${supabaseServiceKey}`,
      };
      const keyRes = await fetch(
        `${supabaseUrl}/rest/v1/api_keys?key_hash=eq.${cacheKey}&select=id,project_id,key_hash,is_active&limit=1`,
        { headers }
      );
      if (keyRes.ok) {
        const keyRows = (await keyRes.json()) as Array<{
          id: string;
          project_id: string;
          key_hash: string;
          is_active: boolean;
        }>;
        const keyRow = Array.isArray(keyRows) ? keyRows[0] : undefined;
        if (
          keyRow &&
          keyRow.is_active &&
          timingSafeEqualStrings(String(keyRow.key_hash), cacheKey)
        ) {
          const projRes = await fetch(
            `${supabaseUrl}/rest/v1/projects?id=eq.${encodeURIComponent(keyRow.project_id)}&select=id,user_id,encrypted_provider_key,default_provider,monthly_request_limit&limit=1`,
            { headers }
          );
          if (projRes.ok) {
            const projRows = (await projRes.json()) as Array<{
              id: string;
              user_id: string;
              encrypted_provider_key: string | null;
              default_provider: UpstreamProvider;
              monthly_request_limit: number;
            }>;
            const proj = Array.isArray(projRows) ? projRows[0] : undefined;
            if (proj) {
              const monthStart = new Date();
              monthStart.setUTCDate(1);
              monthStart.setUTCHours(0, 0, 0, 0);

              const [userRes, countRes] = await Promise.all([
                fetch(
                  `${supabaseUrl}/rest/v1/users?id=eq.${encodeURIComponent(proj.user_id)}&select=plan&limit=1`,
                  { headers }
                ),
                fetch(
                  `${supabaseUrl}/rest/v1/request_logs?project_id=eq.${encodeURIComponent(proj.id)}&created_at=gte.${encodeURIComponent(monthStart.toISOString())}&select=id`,
                  {
                    method: "HEAD",
                    headers: {
                      ...headers,
                      Prefer: "count=exact",
                    },
                  }
                ),
              ]);

              const userRows = userRes.ok
                ? ((await userRes.json()) as Array<{ plan: UserPlan }>)
                : [];
              const contentRange = countRes.headers.get("content-range") || "";
              const totalStr = contentRange.split("/")[1];
              const monthlyCount =
                totalStr && /^\d+$/.test(totalStr) ? Number(totalStr) : 0;

              const decryptedProviderKey = proj.encrypted_provider_key
                ? await decryptSecret(proj.encrypted_provider_key)
                : null;

              const entry: VerifiedKeyCacheEntry = {
                valid: true,
                projectId: proj.id,
                apiKeyId: keyRow.id,
                plan: userRows?.[0]?.plan ?? "free",
                monthlyCount,
                monthlyLimit: proj.monthly_request_limit ?? 10000,
                decryptedProviderKey,
                defaultProvider: proj.default_provider ?? "openai",
                expiresAt: Date.now() + CACHE_TTL_MS,
              };
              PROXY_KEY_CACHE.set(cacheKey, entry);
              return entry;
            }
          }
        }
      }
      // If Supabase REST returned empty, non-200, or RLS-filtered, fall through to /api/internal/verify-key
    } catch {
      // Fallback to internal verification route below
    }
  }

  const verifyRes = await fetchInternal(origin, "/api/internal/verify-key", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-secret": getInternalSecret(),
    },
    body: JSON.stringify({ apiKey: rawKey }),
  });

  if (!verifyRes.ok) {
    return { valid: false, expiresAt: 0 };
  }

  const data = (await verifyRes.json()) as VerifiedKeyCacheEntry;
  const entry: VerifiedKeyCacheEntry = {
    ...data,
    expiresAt: Date.now() + (data.valid ? CACHE_TTL_MS : 5000),
  };
  if (entry.valid || rawKey !== DEMO_RAW_API_KEY) {
    PROXY_KEY_CACHE.set(cacheKey, entry);
  }
  return entry;
}

async function persistLogAsync(
  origin: string,
  payload: Record<string, unknown>
): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (supabaseUrl && supabaseServiceKey) {
    try {
      const nowIso = new Date().toISOString();
      const insertRes = await fetch(`${supabaseUrl}/rest/v1/request_logs`, {
        method: "POST",
        headers: {
          apikey: supabaseServiceKey,
          Authorization: `Bearer ${supabaseServiceKey}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          id: `log_${generateRandomHex(10)}`,
          project_id: payload.projectId,
          api_key_id: payload.apiKeyId,
          model: payload.model,
          provider: payload.provider,
          optimization_tag: payload.optimizationTag,
          baseline_tokens: payload.baselineTokens,
          actual_prompt_tokens: payload.actualPromptTokens,
          completion_tokens: payload.completionTokens,
          tokens_saved: payload.tokensSaved,
          compression_ratio: payload.compressionRatio,
          baseline_cost_usd: payload.baselineCostUsd,
          actual_cost_usd: payload.actualCostUsd,
          usd_saved: payload.usdSaved,
          latency_ms: payload.latencyMs,
          proxy_overhead_ms: payload.proxyOverheadMs,
          is_streaming: payload.isStreaming,
          status_code: payload.statusCode,
          created_at: nowIso,
        }),
      });
      if (insertRes.ok) {
        if (typeof payload.apiKeyId === "string" && payload.apiKeyId) {
          await fetch(
            `${supabaseUrl}/rest/v1/api_keys?id=eq.${encodeURIComponent(payload.apiKeyId)}`,
            {
              method: "PATCH",
              headers: {
                apikey: supabaseServiceKey,
                Authorization: `Bearer ${supabaseServiceKey}`,
                "Content-Type": "application/json",
                Prefer: "return=minimal",
              },
              body: JSON.stringify({ last_used_at: nowIso }),
            }
          ).catch(() => {});
        }
        return;
      }
    } catch {
      // Fall back to internal ingest endpoint
    }
  }

  try {
    await fetchInternal(origin, "/api/internal/ingest", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": getInternalSecret(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking telemetry: never fail the LLM response
  }
}

function scheduleBackgroundLog(origin: string, payload: Record<string, unknown>) {
  try {
    after(async () => {
      await persistLogAsync(origin, payload);
    });
  } catch {
    void persistLogAsync(origin, payload);
  }
}

function getEnvProviderKey(provider: UpstreamProvider): string | null {
  switch (provider) {
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY || null;
    case "openrouter":
      return process.env.OPENROUTER_API_KEY || null;
    case "deepseek":
      return process.env.DEEPSEEK_API_KEY || null;
    case "google":
      return process.env.GEMINI_API_KEY || null;
    case "openai":
    default:
      return process.env.OPENAI_API_KEY || null;
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export async function POST(req: NextRequest) {
  const startTime = performance.now();
  const origin = req.nextUrl.origin;
  const clientIp = getClientIp(req.headers);

  const preAuthRate = checkRateLimit(`proxy-ip:${clientIp}`, 300, 60_000);
  if (!preAuthRate.allowed) {
    return NextResponse.json(
      {
        error: {
          message: "Rate limit exceeded. Please slow down requests.",
          type: "rate_limit_error",
          code: 429,
        },
      },
      {
        status: 429,
        headers: {
          ...corsHeaders(),
          "Retry-After": String(preAuthRate.retryAfterSec),
        },
      }
    );
  }

  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return openAiError(
      "Missing TokenSave project API key in Authorization: Bearer ts_live_... header.",
      401,
      "authentication_error"
    );
  }

  const keyInfo = await verifyProjectKeyEdge(token, origin);
  if (!keyInfo.valid || !keyInfo.projectId) {
    return openAiError(
      "Invalid or revoked TokenSave API key.",
      401,
      "authentication_error"
    );
  }

  const keyRate = checkRateLimit(
    `proxy-key:${keyInfo.apiKeyId || keyInfo.projectId}`,
    240,
    60_000
  );
  if (!keyRate.allowed) {
    return NextResponse.json(
      {
        error: {
          message: "Project API key rate limit exceeded.",
          type: "rate_limit_error",
          code: 429,
        },
      },
      {
        status: 429,
        headers: {
          ...corsHeaders(),
          "Retry-After": String(keyRate.retryAfterSec),
        },
      }
    );
  }

  const quota = evaluateMonthlyQuota({
    plan: keyInfo.plan ?? "free",
    monthlyCount: keyInfo.monthlyCount ?? 0,
    monthlyLimit: keyInfo.monthlyLimit ?? 10_000,
  });

  const quotaWarningHeaders: Record<string, string> = quota.exceeded
    ? {
        "X-TokenSave-Warning": "Free tier monthly limit reached",
        "X-TokenSave-Quota-Exceeded": "true",
      }
    : {};

  if (quota.exceeded && req.headers.get("x-strict-quota") === "true") {
    return openAiError(
      "Free tier monthly limit of 10,000 tracked requests reached. Upgrade to TokenSave Pro ($19/mo) for unlimited requests.",
      429,
      "rate_limit_error"
    );
  }

  let rawBody: Record<string, unknown>;
  try {
    rawBody = (await req.json()) as Record<string, unknown>;
  } catch {
    return openAiError("Request body must be valid JSON.", 400);
  }

  const model =
    typeof rawBody.model === "string" && rawBody.model.trim()
      ? rawBody.model.trim()
      : "gpt-4o";
  const isStreaming = Boolean(rawBody.stream);
  const messages = Array.isArray(rawBody.messages)
    ? (rawBody.messages as Array<{ role?: string; content?: unknown }>)
    : undefined;

  const baselineHeader = req.headers.get("x-baseline-tokens");
  const baselineBody =
    typeof rawBody.original_tokens === "number" ||
    typeof rawBody.original_tokens === "string"
      ? rawBody.original_tokens
      : null;
  const baselineRaw = baselineHeader ?? baselineBody;
  const optimizationTag = sanitizeOptimizationTag(
    req.headers.get("x-optimization-tag")
  );

  // Strip TokenSave-only field before forwarding upstream
  const upstreamPayload: Record<string, unknown> = { ...rawBody };
  delete upstreamPayload.original_tokens;

  let target: { provider: UpstreamProvider; endpointUrl: string };
  try {
    target = resolveUpstreamTarget({
      model,
      overrideBaseUrl: req.headers.get("x-upstream-base-url"),
      overrideProvider: req.headers.get("x-upstream-provider"),
      defaultProvider: keyInfo.defaultProvider,
    });
  } catch (err) {
    if (err instanceof UpstreamSsrfError) {
      return openAiError(err.message, 400, "invalid_request_error");
    }
    return openAiError(
      redactSensitiveText(
        err instanceof Error ? err.message : "Invalid upstream target."
      ),
      400
    );
  }

  const headerProviderKey = req.headers.get("x-provider-key")?.trim() || null;
  const upstreamKey =
    headerProviderKey ||
    keyInfo.decryptedProviderKey ||
    getEnvProviderKey(target.provider);

  const useMockUpstream =
    req.headers.get("x-mock-upstream") === "true" || upstreamKey === "mock";

  // --- MOCK UPSTREAM MODE (for zero-config testing & dashboard live test button) ---
  if (useMockUpstream) {
    const parsedBaseline = parseBaselineTokens(baselineRaw);
    const parsedMockPrompt = parseBaselineTokens(
      req.headers.get("x-mock-prompt-tokens")
    );
    const messageTokens = estimateTokensFromMessages(messages);
    const actualPromptTokens =
      parsedMockPrompt !== null && parsedMockPrompt > 0
        ? parsedMockPrompt
        : parsedBaseline !== null && parsedBaseline > 0
          ? Math.max(1, Math.round(parsedBaseline * 0.45))
          : messageTokens;
    const completionTokens = 44;

    const savings = calculateTokenSavings({
      model,
      baselineTokensInput: parsedBaseline ?? actualPromptTokens,
      actualPromptTokens,
      completionTokens,
      optimizationTag,
    });

    const proxyOverheadMs = Math.max(
      1,
      Math.round(performance.now() - startTime)
    );
    const mockId = `chatcmpl-ts-${generateRandomHex(6)}`;
    const mockReply = `TokenSave verified proxy pass-through for tag "${optimizationTag}": compressed ${savings.baselineTokens} -> ${savings.actualPromptTokens} prompt tokens (${savings.compressionRatio}% saved, $${savings.usdSaved.toFixed(5)} saved).`;

    if (!quota.exceeded) {
      await persistLogAsync(origin, {
        projectId: keyInfo.projectId,
        apiKeyId: keyInfo.apiKeyId ?? null,
        model,
        provider: target.provider,
        optimizationTag: savings.optimizationTag,
        baselineTokens: savings.baselineTokens,
        actualPromptTokens: savings.actualPromptTokens,
        completionTokens: savings.completionTokens,
        tokensSaved: savings.tokensSaved,
        compressionRatio: savings.compressionRatio,
        baselineCostUsd: savings.baselineCostUsd,
        actualCostUsd: savings.actualCostUsd,
        usdSaved: savings.usdSaved,
        latencyMs: proxyOverheadMs + 18,
        proxyOverheadMs,
        isStreaming,
        statusCode: 200,
      });
    }

    if (isStreaming) {
      const encoder = new TextEncoder();
      const chunks = mockReply.match(/.{1,24}/g) ?? [mockReply];
      const stream = new ReadableStream({
        async start(controller) {
          for (const piece of chunks) {
            const chunkObj = {
              id: mockId,
              object: "chat.completion.chunk",
              created: Math.floor(Date.now() / 1000),
              model,
              choices: [
                {
                  index: 0,
                  delta: { role: "assistant", content: piece },
                  finish_reason: null,
                },
              ],
            };
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(chunkObj)}\n\n`)
            );
          }
          const finalUsageChunk = {
            id: mockId,
            object: "chat.completion.chunk",
            created: Math.floor(Date.now() / 1000),
            model,
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: {
              prompt_tokens: actualPromptTokens,
              completion_tokens: completionTokens,
              total_tokens: actualPromptTokens + completionTokens,
            },
          };
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(finalUsageChunk)}\n\n`)
          );
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });

      return new NextResponse(stream, {
        status: 200,
        headers: {
          ...corsHeaders(),
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-TokenSave-Tag": savings.optimizationTag,
          "X-TokenSave-Baseline-Tokens": String(savings.baselineTokens),
          "X-TokenSave-Tokens-Saved": String(savings.tokensSaved),
          "X-TokenSave-USD-Saved": savings.usdSaved.toFixed(6),
          "X-TokenSave-Compression-Ratio": String(savings.compressionRatio),
          "X-TokenSave-Proxy-Overhead-Ms": String(proxyOverheadMs),
          ...quotaWarningHeaders,
        },
      });
    }

    return NextResponse.json(
      {
        id: mockId,
        object: "chat.completion",
        created: Math.floor(Date.now() / 1000),
        model,
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: mockReply,
            },
            finish_reason: "stop",
          },
        ],
        usage: {
          prompt_tokens: actualPromptTokens,
          completion_tokens: completionTokens,
          total_tokens: actualPromptTokens + completionTokens,
        },
        tokensave: {
          optimization_tag: savings.optimizationTag,
          baseline_tokens: savings.baselineTokens,
          actual_prompt_tokens: savings.actualPromptTokens,
          tokens_saved: savings.tokensSaved,
          compression_ratio: savings.compressionRatio,
          usd_saved: savings.usdSaved,
          proxy_overhead_ms: proxyOverheadMs,
        },
      },
      {
        status: 200,
        headers: {
          ...corsHeaders(),
          "X-TokenSave-Tag": savings.optimizationTag,
          "X-TokenSave-Baseline-Tokens": String(savings.baselineTokens),
          "X-TokenSave-Tokens-Saved": String(savings.tokensSaved),
          "X-TokenSave-USD-Saved": savings.usdSaved.toFixed(6),
          "X-TokenSave-Compression-Ratio": String(savings.compressionRatio),
          "X-TokenSave-Proxy-Overhead-Ms": String(proxyOverheadMs),
          ...quotaWarningHeaders,
        },
      }
    );
  }

  // --- LIVE UPSTREAM FORWARDING ---
  if (!upstreamKey) {
    return openAiError(
      `No upstream provider API key configured for ${target.provider}. Pass X-Provider-Key header, save a key in Project Settings, or use X-Mock-Upstream: true for local testing.`,
      400,
      "authentication_error"
    );
  }

  if (isStreaming && target.provider === "openai" && !upstreamPayload.stream_options) {
    upstreamPayload.stream_options = { include_usage: true };
  }

  const preUpstreamOverheadMs = Math.max(
    1,
    Math.round(performance.now() - startTime)
  );

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(target.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${upstreamKey}`,
      },
      body: JSON.stringify(upstreamPayload),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to reach upstream LLM.";
    return openAiError(`Upstream connection error: ${message}`, 502, "api_error");
  }

  if (!upstreamRes.ok || !upstreamRes.body) {
    // Pass through exact upstream status & error payload without logging false savings
    const errText = await upstreamRes.text();
    return new NextResponse(errText, {
      status: upstreamRes.status,
      headers: {
        ...corsHeaders(),
        "Content-Type":
          upstreamRes.headers.get("content-type") || "application/json",
        ...quotaWarningHeaders,
      },
    });
  }

  if (isStreaming) {
    const extractor = new SseUsageExtractor();
    const decoder = new TextDecoder();
    let streamLogged = false;

    const finalizeStreamTelemetry = () => {
      if (streamLogged || quota.exceeded) return;
      streamLogged = true;
      try {
        const usage = extractor.flush();
        const actualPromptTokens =
          usage.promptTokens ?? estimateTokensFromMessages(messages);
        const completionTokens = usage.completionTokens ?? 0;
        const totalLatencyMs = Math.round(performance.now() - startTime);

        const savings = calculateTokenSavings({
          model,
          baselineTokensInput: baselineRaw ?? actualPromptTokens,
          actualPromptTokens,
          completionTokens,
          optimizationTag,
        });

        scheduleBackgroundLog(origin, {
          projectId: keyInfo.projectId,
          apiKeyId: keyInfo.apiKeyId ?? null,
          model,
          provider: target.provider,
          optimizationTag: savings.optimizationTag,
          baselineTokens: savings.baselineTokens,
          actualPromptTokens: savings.actualPromptTokens,
          completionTokens: savings.completionTokens,
          tokensSaved: savings.tokensSaved,
          compressionRatio: savings.compressionRatio,
          baselineCostUsd: savings.baselineCostUsd,
          actualCostUsd: savings.actualCostUsd,
          usdSaved: savings.usdSaved,
          latencyMs: totalLatencyMs,
          proxyOverheadMs: preUpstreamOverheadMs,
          isStreaming: true,
          statusCode: upstreamRes.status,
        });
      } catch {
        // Ignore telemetry errors on aborted/malformed SSE streams
      }
    };

    const transformStream = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        try {
          controller.enqueue(chunk);
          extractor.feed(decoder.decode(chunk, { stream: true }));
        } catch {
          // Handle client stream abort cleanly
        }
      },
      flush() {
        finalizeStreamTelemetry();
      },
      cancel() {
        finalizeStreamTelemetry();
      },
    } as Transformer<Uint8Array, Uint8Array>);

    const passthrough = upstreamRes.body.pipeThrough(transformStream);
    return new NextResponse(passthrough, {
      status: upstreamRes.status,
      headers: {
        ...corsHeaders(),
        "Content-Type":
          upstreamRes.headers.get("content-type") ||
          "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-TokenSave-Tag": optimizationTag,
        "X-TokenSave-Proxy-Overhead-Ms": String(preUpstreamOverheadMs),
        ...quotaWarningHeaders,
      },
    });
  }

  // Non-streaming JSON response
  const responseText = await upstreamRes.text();
  const totalLatencyMs = Math.round(performance.now() - startTime);

  let promptTokens = estimateTokensFromMessages(messages);
  let completionTokens = 0;

  try {
    const parsed = JSON.parse(responseText) as {
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        input_tokens?: number;
        output_tokens?: number;
      };
    };
    if (parsed.usage) {
      promptTokens =
        parsed.usage.prompt_tokens ??
        parsed.usage.input_tokens ??
        promptTokens;
      completionTokens =
        parsed.usage.completion_tokens ?? parsed.usage.output_tokens ?? 0;
    }
  } catch {
    // Non-JSON upstream fallback
  }

  const savings = calculateTokenSavings({
    model,
    baselineTokensInput: baselineRaw ?? promptTokens,
    actualPromptTokens: promptTokens,
    completionTokens,
    optimizationTag,
  });

  if (!quota.exceeded) {
    scheduleBackgroundLog(origin, {
      projectId: keyInfo.projectId,
      apiKeyId: keyInfo.apiKeyId ?? null,
      model,
      provider: target.provider,
      optimizationTag: savings.optimizationTag,
      baselineTokens: savings.baselineTokens,
      actualPromptTokens: savings.actualPromptTokens,
      completionTokens: savings.completionTokens,
      tokensSaved: savings.tokensSaved,
      compressionRatio: savings.compressionRatio,
      baselineCostUsd: savings.baselineCostUsd,
      actualCostUsd: savings.actualCostUsd,
      usdSaved: savings.usdSaved,
      latencyMs: totalLatencyMs,
      proxyOverheadMs: preUpstreamOverheadMs,
      isStreaming: false,
      statusCode: upstreamRes.status,
    });
  }

  return new NextResponse(responseText, {
    status: upstreamRes.status,
    headers: {
      ...corsHeaders(),
      "Content-Type":
        upstreamRes.headers.get("content-type") || "application/json",
      "X-TokenSave-Tag": savings.optimizationTag,
      "X-TokenSave-Baseline-Tokens": String(savings.baselineTokens),
      "X-TokenSave-Tokens-Saved": String(savings.tokensSaved),
      "X-TokenSave-USD-Saved": savings.usdSaved.toFixed(6),
      "X-TokenSave-Compression-Ratio": String(savings.compressionRatio),
      "X-TokenSave-Proxy-Overhead-Ms": String(preUpstreamOverheadMs),
      ...quotaWarningHeaders,
    },
  });
}
