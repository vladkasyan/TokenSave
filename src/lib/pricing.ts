import pricingConfig from "@/config/model-pricing.json";
import type { ModelPricingEntry, UpstreamProvider } from "@/lib/types";

const DEFAULT_PRICING: ModelPricingEntry = {
  modelPattern: "default",
  displayName: "Unknown Model",
  provider: "openai",
  inputCostPer1M: 0,
  outputCostPer1M: 0,
};

const ALIAS_PATTERNS: Array<{ match: RegExp; target: string }> = [
  { match: /^gpt-4o-mini.*/i, target: "gpt-4o-mini" },
  { match: /^gpt-4o.*/i, target: "gpt-4o" },
  { match: /^gpt-4\.1-mini.*/i, target: "gpt-4.1-mini" },
  { match: /^gpt-4\.1.*/i, target: "gpt-4.1" },
  { match: /^o3-mini.*/i, target: "o3-mini" },
  { match: /^claude-3-7-sonnet.*/i, target: "claude-3-7-sonnet-latest" },
  { match: /^claude-3-5-sonnet.*/i, target: "claude-3-5-sonnet-latest" },
  { match: /^claude-3-5-haiku.*/i, target: "claude-3-5-haiku-latest" },
  { match: /^claude-(opus-4|4-opus).*/i, target: "claude-opus-4" },
  { match: /^deepseek-(chat|v3).*/i, target: "deepseek-chat" },
  { match: /^deepseek-(reasoner|r1).*/i, target: "deepseek-reasoner" },
  { match: /^gemini-2\.5-pro.*/i, target: "gemini-2.5-pro" },
  { match: /^gemini-2\.5-flash.*/i, target: "gemini-2.5-flash" },
];

export function normalizeModelName(rawModel: string | null | undefined): string {
  if (!rawModel || typeof rawModel !== "string") return "";
  let normalized = rawModel.trim().toLowerCase();
  if (!normalized) return "";
  // Strip OpenRouter-style provider prefix e.g. "anthropic/claude-3.7-sonnet:beta" -> "claude-3.7-sonnet:beta"
  const slashIdx = normalized.indexOf("/");
  if (slashIdx !== -1) {
    normalized = normalized.slice(slashIdx + 1);
  }
  // Strip colon variant suffix e.g. ":beta", ":free"
  normalized = normalized.replace(/:[^:]+$/, "");
  // Normalize dotted Claude versions e.g. "claude-3.7-sonnet" -> "claude-3-7-sonnet"
  normalized = normalized.replace(/claude-(\d+)\.(\d+)/g, "claude-$1-$2");
  return normalized;
}

export function lookupModelPricing(
  rawModel: string | null | undefined
): ModelPricingEntry {
  const normalized = normalizeModelName(rawModel);
  if (!normalized) {
    return { ...DEFAULT_PRICING };
  }

  const models = pricingConfig.models as ModelPricingEntry[];

  const exact = models.find((m) => m.modelPattern.toLowerCase() === normalized);
  if (exact) return exact;

  for (const alias of ALIAS_PATTERNS) {
    if (alias.match.test(normalized)) {
      const target = models.find((m) => m.modelPattern === alias.target);
      if (target) return target;
    }
  }

  const sortedByLength = [...models].sort(
    (a, b) => b.modelPattern.length - a.modelPattern.length
  );
  const prefixMatch = sortedByLength.find((m) =>
    normalized.startsWith(m.modelPattern.toLowerCase())
  );
  if (prefixMatch) return prefixMatch;

  return {
    ...DEFAULT_PRICING,
    modelPattern: normalized,
    displayName: rawModel || "Unknown Model",
  };
}

export const ALLOWED_UPSTREAM_HOSTS = new Set([
  "api.openai.com",
  "api.anthropic.com",
  "openrouter.ai",
  "api.deepseek.com",
  "generativelanguage.googleapis.com",
]);

export class UpstreamSsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamSsrfError";
  }
}

function isPrivateOrIpHost(host: string): boolean {
  const lower = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "::" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80:")
  ) {
    return true;
  }

  // Block any raw IPv4 literal or IPv6 colon literal
  if (lower.includes(":")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) return true;

  return false;
}

export function validateUpstreamUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new UpstreamSsrfError("Invalid upstream URL.");
  }

  if (parsed.protocol !== "https:") {
    throw new UpstreamSsrfError(
      "Upstream URL must use HTTPS protocol (http:// is blocked)."
    );
  }

  if (parsed.username || parsed.password) {
    throw new UpstreamSsrfError(
      "Upstream URL must not contain embedded credentials."
    );
  }

  if (parsed.port && parsed.port !== "443") {
    throw new UpstreamSsrfError("Upstream URL must use default HTTPS port 443.");
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isPrivateOrIpHost(host) || !ALLOWED_UPSTREAM_HOSTS.has(host)) {
    throw new UpstreamSsrfError(
      `Upstream host "${host}" is not in the allowlist of permitted LLM providers.`
    );
  }

  return parsed.toString();
}

export function resolveUpstreamTarget(options: {
  model: string;
  overrideBaseUrl?: string | null;
  overrideProvider?: string | null;
  defaultProvider?: UpstreamProvider;
}): {
  provider: UpstreamProvider;
  endpointUrl: string;
} {
  const { model, overrideBaseUrl, overrideProvider, defaultProvider } = options;
  const lowerModel = model.trim().toLowerCase();

  let provider: UpstreamProvider = defaultProvider ?? "openai";
  if (overrideProvider) {
    const p = overrideProvider.toLowerCase();
    if (p === "openai" || p === "anthropic" || p === "openrouter" || p === "deepseek" || p === "google") {
      provider = p;
    }
  } else if (lowerModel.includes("/")) {
    provider = "openrouter";
  } else if (lowerModel.startsWith("claude")) {
    provider = "anthropic";
  } else if (lowerModel.startsWith("deepseek")) {
    provider = "deepseek";
  } else if (lowerModel.startsWith("gemini")) {
    provider = "google";
  }

  if (overrideBaseUrl && overrideBaseUrl.trim()) {
    const base = overrideBaseUrl.trim().replace(/\/+$/, "");
    const candidate = base.endsWith("/chat/completions")
      ? base
      : `${base}/chat/completions`;
    return { provider, endpointUrl: validateUpstreamUrl(candidate) };
  }

  switch (provider) {
    case "anthropic":
      // Anthropic OpenAI-compatibility endpoint
      return {
        provider,
        endpointUrl: "https://api.anthropic.com/v1/chat/completions",
      };
    case "openrouter":
      return {
        provider,
        endpointUrl: "https://openrouter.ai/api/v1/chat/completions",
      };
    case "deepseek":
      return {
        provider,
        endpointUrl: "https://api.deepseek.com/chat/completions",
      };
    case "google":
      return {
        provider,
        endpointUrl:
          "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      };
    case "openai":
    default:
      return {
        provider: "openai",
        endpointUrl: "https://api.openai.com/v1/chat/completions",
      };
  }
}
