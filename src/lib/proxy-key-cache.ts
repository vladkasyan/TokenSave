import type { UpstreamProvider, UserPlan } from "@/lib/types";

export interface VerifiedKeyCacheEntry {
  expiresAt: number;
  valid: boolean;
  projectId?: string;
  apiKeyId?: string;
  plan?: UserPlan;
  monthlyCount?: number;
  monthlyLimit?: number;
  decryptedProviderKey?: string | null;
  defaultProvider?: UpstreamProvider;
}

export const PROXY_KEY_CACHE = new Map<string, VerifiedKeyCacheEntry>();

export function clearProxyKeyCache(): void {
  PROXY_KEY_CACHE.clear();
}
