export type UserPlan = "free" | "pro";
export type UpstreamProvider = "openai" | "anthropic" | "openrouter" | "deepseek" | "google";
export type TimeRange = "24h" | "7d" | "30d";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string | null;
  plan: UserPlan;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  userId: string;
  name: string;
  slug: string;
  encryptedProviderKey: string | null;
  defaultProvider: UpstreamProvider;
  monthlyRequestLimit: number;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  projectId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  rawKeyPreview: string;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface RequestLogRecord {
  id: string;
  projectId: string;
  apiKeyId: string | null;
  model: string;
  provider: string;
  optimizationTag: string;
  baselineTokens: number;
  actualPromptTokens: number;
  completionTokens: number;
  tokensSaved: number;
  compressionRatio: number;
  baselineCostUsd: number;
  actualCostUsd: number;
  usdSaved: number;
  latencyMs: number;
  proxyOverheadMs: number;
  isStreaming: boolean;
  statusCode: number;
  createdAt: string;
}

export interface ModelPricingEntry {
  modelPattern: string;
  displayName: string;
  provider: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
}

export interface DashboardKpis {
  totalTokensSaved: number;
  totalBaselineTokens: number;
  totalActualPromptTokens: number;
  totalUsdSaved: number;
  totalBaselineCostUsd: number;
  totalActualCostUsd: number;
  avgCompressionRatio: number;
  totalRequests: number;
  avgProxyOverheadMs: number;
  monthlyRequestsUsed: number;
  monthlyRequestLimit: number;
}

export interface TimeSeriesPoint {
  bucket: string;
  label: string;
  baselineCostUsd: number;
  actualCostUsd: number;
  usdSaved: number;
  cumulativeUsdSaved: number;
  tokensSaved: number;
  requests: number;
}

export interface TagBreakdownRow {
  tag: string;
  requests: number;
  totalBaselineTokens: number;
  totalActualTokens: number;
  tokensSaved: number;
  avgCompressionRatio: number;
  totalUsdSaved: number;
  successRate: number;
  avgOverheadMs: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  defaultProvider: UpstreamProvider;
  activeApiKeyCount: number;
  totalRequests: number;
  totalTokensSaved: number;
  totalUsdSaved: number;
}

export interface DashboardResponse {
  user: {
    id: string;
    email: string;
    name: string;
    plan: UserPlan;
  };
  project: {
    id: string;
    name: string;
    slug: string;
    defaultProvider: UpstreamProvider;
    hasProviderKey: boolean;
    monthlyRequestLimit: number;
  };
  projects: ProjectSummary[];
  range: TimeRange;
  selectedTag: string;
  availableTags: string[];
  kpis: DashboardKpis;
  timeSeries: TimeSeriesPoint[];
  tagBreakdown: TagBreakdownRow[];
  recentLogs: RequestLogRecord[];
  apiKeys: Array<{
    id: string;
    name: string;
    keyPrefix: string;
    rawKeyPreview: string;
    isActive: boolean;
    lastUsedAt: string | null;
    createdAt: string;
  }>;
  isDemoWorkspace: boolean;
  activeApiKey: string | null;
  demoApiKey: string | null;
}
