"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CreditCard,
  KeyRound,
  Menu,
  Play,
  RefreshCw,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { ApiKeysModal } from "@/components/dashboard/ApiKeysModal";
import { CreateProjectModal } from "@/components/dashboard/CreateProjectModal";
import { KpiCards } from "@/components/dashboard/KpiCards";
import { LiveRequestLog } from "@/components/dashboard/LiveRequestLog";
import { ProjectSwitcher } from "@/components/dashboard/ProjectSwitcher";
import { QuickstartWidget } from "@/components/dashboard/QuickstartWidget";
import { SavingsChart } from "@/components/dashboard/SavingsChart";
import { TagBreakdownTable } from "@/components/dashboard/TagBreakdownTable";
import { UserMenu } from "@/components/dashboard/UserMenu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DEMO_RAW_API_KEY } from "@/lib/db/seed-data";
import type { DashboardResponse, ProjectSummary, TimeRange } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

interface DashboardClientProps {
  initialData: DashboardResponse;
  billingNotice?: string | null;
}

export function DashboardClient({
  initialData,
  billingNotice,
}: DashboardClientProps) {
  const router = useRouter();
  const [data, setData] = useState<DashboardResponse>(initialData);
  const [activeApiKey, setActiveApiKey] = useState<string | null>(
    initialData.activeApiKey
  );
  const [range, setRange] = useState<TimeRange>(initialData.range);
  const [tag, setTag] = useState<string>(initialData.selectedTag);
  const [loading, setLoading] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [keysModalOpen, setKeysModalOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const testCounterRef = useRef(0);
  const sessionKeysByProjectRef = useRef<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(
    billingNotice === "success" || billingNotice === "demo_upgraded"
      ? "TokenSave Pro ($19/mo) activated — unlimited tracked requests unlocked."
      : null
  );

  const snippetApiKey =
    activeApiKey ??
    (data.isDemoWorkspace && data.demoApiKey
      ? data.demoApiKey
      : "ts_live_YOUR_API_KEY");

  const activeKeyPreview =
    data.apiKeys.find((k) => k.isActive)?.rawKeyPreview ?? null;

  const fetchDashboard = useCallback(
    async (
      nextRange: TimeRange,
      nextTag: string,
      targetProjectId: string = data.project.id
    ) => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/dashboard?project=${encodeURIComponent(targetProjectId)}&range=${nextRange}&tag=${encodeURIComponent(nextTag)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const nextData = (await res.json()) as DashboardResponse;
          setData(nextData);
          const rememberedKey =
            sessionKeysByProjectRef.current[nextData.project.id] ?? null;
          setActiveApiKey(rememberedKey ?? nextData.activeApiKey ?? null);
        }
      } finally {
        setLoading(false);
      }
    },
    [data.project.id]
  );

  async function handleSelectProject(nextProjectId: string) {
    setTag("all");
    router.replace(`/dashboard?project=${encodeURIComponent(nextProjectId)}`, {
      scroll: false,
    });
    await fetchDashboard(range, "all", nextProjectId);
  }

  async function handleProjectCreated(
    newProject: ProjectSummary,
    rawApiKey: string
  ) {
    sessionKeysByProjectRef.current[newProject.id] = rawApiKey;
    setActiveApiKey(rawApiKey);
    setTag("all");
    setToast(
      `Created project "${newProject.name}" — copy your one-time key: ${rawApiKey}`
    );
    router.replace(
      `/dashboard?project=${encodeURIComponent(newProject.id)}`,
      { scroll: false }
    );
    await fetchDashboard(range, "all", newProject.id);
  }

  async function handleRangeChange(nextRange: TimeRange) {
    setRange(nextRange);
    await fetchDashboard(nextRange, tag);
  }

  async function handleTagChange(nextTag: string) {
    setTag(nextTag);
    await fetchDashboard(range, nextTag);
  }

  async function handleSendTestRequest() {
    const isDefaultDemoProject =
      data.isDemoWorkspace &&
      (Boolean(data.demoApiKey) ||
        data.project.slug === "production-rag-pipeline");
    const keyToUse =
      activeApiKey ||
      (isDefaultDemoProject ? data.demoApiKey || DEMO_RAW_API_KEY : null);

    setSendingTest(true);
    setToast(null);
    try {
      const tags = ["llmlingua-v2", "rag-prune", "ast-context-trim"];
      const models = ["gpt-4o", "claude-3-7-sonnet-latest", "deepseek-chat"];
      const idx = testCounterRef.current++;
      const currentTag = tags[idx % tags.length];
      const currentModel = models[idx % models.length];
      const baselineTokens = Math.floor(3500 + Math.random() * 3001);
      const optimizedTokens = Math.floor(1400 + Math.random() * 801);

      const res = keyToUse
        ? await fetch("/api/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${keyToUse}`,
              "X-Baseline-Tokens": String(baselineTokens),
              "X-Mock-Prompt-Tokens": String(optimizedTokens),
              "X-Optimization-Tag": currentTag,
              "X-Mock-Upstream": "true",
            },
            body: JSON.stringify({
              model: currentModel,
              messages: [
                {
                  role: "user",
                  content:
                    "Synthesize the compressed RAG context snippets into a concise technical answer.",
                },
              ],
            }),
          })
        : await fetch("/api/dashboard/test-request", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              projectId: data.project.id,
              model: currentModel,
              optimizationTag: currentTag,
              baselineTokens,
              actualPromptTokens: optimizedTokens,
            }),
          });

      const payload = (await res.json()) as {
        error?: string | { message?: string };
        tokensave?: {
          tokens_saved?: number;
          usd_saved?: number;
          proxy_overhead_ms?: number;
        };
      };

      if (!res.ok) {
        const errMsg =
          typeof payload.error === "string"
            ? payload.error
            : payload.error?.message || "Check API key status.";
        setToast(`Proxy test failed (${res.status}): ${errMsg}`);
        return;
      }

      const savedTokens =
        payload.tokensave?.tokens_saved ??
        Number(res.headers.get("X-TokenSave-Tokens-Saved") || 0);
      const savedUsd =
        payload.tokensave?.usd_saved ??
        Number(res.headers.get("X-TokenSave-USD-Saved") || 0);
      const overhead =
        payload.tokensave?.proxy_overhead_ms ??
        Number(res.headers.get("X-TokenSave-Proxy-Overhead-Ms") || 2);

      setToast(
        `Live proxy test (${currentTag} · ${currentModel}): saved ${formatNumber(savedTokens)} tokens ($${savedUsd.toFixed(4)}) in ${overhead}ms proxy overhead`
      );
      await fetchDashboard(range, tag, data.project.id);
    } finally {
      setSendingTest(false);
    }
  }

  async function handleUpgradePro() {
    setUpgrading(true);
    try {
      const res = await fetch("/api/stripe/checkout", { method: "POST" });
      const payload = (await res.json()) as { url?: string; mode?: string };
      if (payload.mode === "demo") {
        setToast(
          "Demo Mode: Upgraded workspace to TokenSave Pro ($19/mo Unlimited). Configure STRIPE_SECRET_KEY in .env for live Stripe Checkout."
        );
        await fetchDashboard(range, tag);
      } else if (payload.url) {
        window.location.href = payload.url;
      }
    } finally {
      setUpgrading(false);
    }
  }

  const isFreeQuotaExceeded =
    data.user.plan === "free" &&
    data.kpis.monthlyRequestsUsed >= data.kpis.monthlyRequestLimit;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-zinc-950 bg-grid-pattern">
      {/* Top Bar */}
      <header className="sticky top-0 z-50 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-white hover:text-emerald-400 transition-colors"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <Zap className="h-4 w-4" />
              </span>
              <span className="hidden sm:inline">TokenSave</span>
            </Link>
            <span className="hidden text-zinc-700 sm:inline">/</span>
            <ProjectSwitcher
              projects={data.projects}
              activeProjectId={data.project.id}
              onSelectProject={handleSelectProject}
              onNewProject={() => setCreateProjectOpen(true)}
            />
            <div className="hidden min-w-0 items-center gap-2 lg:flex">
              <Badge variant={data.user.plan === "pro" ? "emerald" : "zinc"}>
                {data.user.plan === "pro" ? "Pro · Unlimited" : "Free · 10k/mo"}
              </Badge>
              {data.isDemoWorkspace && (
                <Badge variant="amber">Demo Workspace</Badge>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-2 md:flex">
              <Link href="/playground">
                <Button variant="ghost" size="sm">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                  Playground
                </Button>
              </Link>
              <Link href="/docs">
                <Button variant="ghost" size="sm">
                  <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
                  Docs
                </Button>
              </Link>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleSendTestRequest}
                disabled={sendingTest}
              >
                <Play className="h-3.5 w-3.5 text-emerald-400" />
                {sendingTest ? "Proxying..." : "Send Test Request"}
              </Button>

              {data.user.plan === "free" && (
                <Button size="sm" onClick={handleUpgradePro} disabled={upgrading}>
                  <CreditCard className="h-3.5 w-3.5" />
                  {upgrading ? "Redirecting..." : "Upgrade Pro — $19/mo"}
                </Button>
              )}
            </div>

            <UserMenu
              name={data.user.name}
              email={data.user.email}
              isDemoWorkspace={data.isDemoWorkspace}
              onOpenSettings={() => setKeysModalOpen(true)}
            />

            <button
              type="button"
              onClick={() => setMobileActionsOpen((prev) => !prev)}
              aria-label="Toggle workspace actions"
              aria-expanded={mobileActionsOpen}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:bg-zinc-800 hover:text-white md:hidden"
            >
              {mobileActionsOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Action Drawer */}
        {mobileActionsOpen && (
          <div className="border-t border-zinc-800/80 bg-zinc-950/95 px-4 py-3 md:hidden">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-200">
                {data.project.name}
              </span>
              <Badge variant={data.user.plan === "pro" ? "emerald" : "zinc"}>
                {data.user.plan === "pro" ? "Pro · Unlimited" : "Free · 10k/mo"}
              </Badge>
              {data.isDemoWorkspace && (
                <Badge variant="amber">Demo Workspace</Badge>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-center sm:w-auto"
                onClick={() => {
                  setMobileActionsOpen(false);
                  void handleSendTestRequest();
                }}
                disabled={sendingTest}
              >
                <Play className="h-3.5 w-3.5 text-emerald-400" />
                {sendingTest ? "Proxying..." : "Send Test Request"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-center sm:w-auto"
                onClick={() => {
                  setMobileActionsOpen(false);
                  setKeysModalOpen(true);
                }}
              >
                <KeyRound className="h-3.5 w-3.5" />
                API Keys &amp; Settings
              </Button>
              <Link
                href="/playground"
                onClick={() => setMobileActionsOpen(false)}
                className="w-full sm:w-auto"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-center sm:w-auto"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                  Playground
                </Button>
              </Link>
              <Link
                href="/docs"
                onClick={() => setMobileActionsOpen(false)}
                className="w-full sm:w-auto"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-center sm:w-auto"
                >
                  <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
                  Docs
                </Button>
              </Link>
              {data.user.plan === "free" && (
                <Button
                  size="sm"
                  className="w-full justify-center sm:w-auto"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    void handleUpgradePro();
                  }}
                  disabled={upgrading}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {upgrading ? "Redirecting..." : "Upgrade Pro — $19/mo"}
                </Button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {isFreeQuotaExceeded && (
          <div className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 sm:items-center">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400 sm:mt-0" />
              <span>
                Free tier soft-cap reached ({formatNumber(data.kpis.monthlyRequestsUsed)} /{" "}
                {formatNumber(data.kpis.monthlyRequestLimit)} monthly requests).
                Your LLM proxy continues running with zero downtime, but new
                telemetry logging is paused until you upgrade.
              </span>
            </div>
            <Button
              size="sm"
              onClick={handleUpgradePro}
              disabled={upgrading}
              className="shrink-0"
            >
              <CreditCard className="h-3.5 w-3.5" />
              {upgrading ? "Redirecting..." : "Upgrade Pro — $19/mo"}
            </Button>
          </div>
        )}
        {toast && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{toast}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-emerald-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </Link>
            <span className="text-zinc-700">·</span>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Production Savings Telemetry
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900/80 p-1">
              {(["24h", "7d", "30d"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRangeChange(r)}
                  className={`rounded-md px-3 py-1 font-mono text-xs font-medium transition-colors ${
                    range === r
                      ? "bg-zinc-800 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by optimization tag"
              value={tag}
              onChange={(e) => handleTagChange(e.target.value)}
              className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Tags</option>
              {data.availableTags.map((t) => (
                <option key={t} value={t}>
                  Tag: {t}
                </option>
              ))}
            </select>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => fetchDashboard(range, tag)}
              disabled={loading}
              aria-label="Refresh telemetry"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
            </Button>
          </div>
        </div>

        {/* Hero KPI Cards */}
        <KpiCards kpis={data.kpis} plan={data.user.plan} />

        {/* Savings Chart + Quickstart */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <SavingsChart data={data.timeSeries} />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <QuickstartWidget
              apiKey={snippetApiKey}
              keyPreview={activeKeyPreview}
            />
          </div>
        </div>

        {/* A/B Strategy Breakdown */}
        <TagBreakdownTable
          rows={data.tagBreakdown}
          selectedTag={tag}
          onSelectTag={handleTagChange}
        />

        {/* Live Request Log */}
        <LiveRequestLog logs={data.recentLogs} />
      </main>

      <ApiKeysModal
        open={keysModalOpen}
        onClose={() => setKeysModalOpen(false)}
        projectId={data.project.id}
        apiKeys={data.apiKeys}
        hasProviderKey={data.project.hasProviderKey}
        defaultProvider={data.project.defaultProvider}
        onKeyCreated={(rawKey) => {
          sessionKeysByProjectRef.current[data.project.id] = rawKey;
          setActiveApiKey(rawKey);
        }}
        onRefresh={() => fetchDashboard(range, tag, data.project.id)}
      />

      <CreateProjectModal
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        onCreated={handleProjectCreated}
      />
    </div>
  );
}
