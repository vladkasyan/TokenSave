"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FolderKanban,
  KeyRound,
  Plus,
  Sparkles,
  Zap,
} from "lucide-react";
import { CreateProjectModal } from "@/components/dashboard/CreateProjectModal";
import { UserMenu } from "@/components/dashboard/UserMenu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ProjectSummary, UserPlan } from "@/lib/types";
import { formatCompactNumber, formatNumber, formatUsd } from "@/lib/utils";

interface ProjectsOverviewClientProps {
  user: {
    id: string;
    email: string;
    name: string;
    plan: UserPlan;
  };
  isDemoWorkspace: boolean;
  initialProjects: ProjectSummary[];
}

export function ProjectsOverviewClient({
  user,
  isDemoWorkspace,
  initialProjects,
}: ProjectsOverviewClientProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>(initialProjects);
  const [createOpen, setCreateOpen] = useState(false);
  const [newlyCreated, setNewlyCreated] = useState<{
    project: ProjectSummary;
    rawApiKey: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-zinc-950 bg-grid-pattern">
      <header className="sticky top-0 z-50 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-white transition-colors hover:text-emerald-400"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                <Zap className="h-4 w-4" />
              </span>
              TokenSave
            </Link>
            <span className="text-zinc-700">/</span>
            <span className="text-sm font-medium text-zinc-200">Projects</span>
            <div className="hidden items-center gap-2 sm:flex">
              <Badge variant={user.plan === "pro" ? "emerald" : "zinc"}>
                {user.plan === "pro" ? "Pro · Unlimited" : "Free · 10k/mo"}
              </Badge>
              {isDemoWorkspace && <Badge variant="amber">Demo Workspace</Badge>}
            </div>
          </div>

          <UserMenu
            name={user.name}
            email={user.email}
            isDemoWorkspace={isDemoWorkspace}
          />
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Dashboard
            </Link>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">
              Your Projects
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Isolate LLM prompt optimization pipelines, API keys, and cost
              savings telemetry by project.
            </p>
          </div>

          <Button
            onClick={() => setCreateOpen(true)}
            className="w-full shrink-0 sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            Create Project
          </Button>
        </div>

        {newlyCreated && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  Created &ldquo;{newlyCreated.project.name}&rdquo; with a new
                  API key
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="max-w-full overflow-x-auto rounded bg-zinc-950 px-2.5 py-1 font-mono text-xs text-emerald-200">
                    {newlyCreated.rawApiKey}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        newlyCreated.rawApiKey
                      );
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-zinc-900"
                  >
                    {copiedKey ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey ? "Copied" : "Copy Key"}
                  </button>
                </div>
              </div>

              <Link
                href={`/dashboard?project=${encodeURIComponent(newlyCreated.project.id)}`}
                className="shrink-0"
              >
                <Button size="sm">
                  Open Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <Card
              key={project.id}
              className="flex flex-col justify-between border-zinc-800/90 bg-zinc-900/70 transition-colors hover:border-zinc-700"
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                      <FolderKanban className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">
                        {project.name}
                      </CardTitle>
                      <CardDescription className="truncate font-mono text-[11px]">
                        {project.slug}
                      </CardDescription>
                    </div>
                  </div>

                  <Badge variant="emerald" className="shrink-0">
                    <KeyRound className="h-3 w-3" />
                    {project.activeApiKeyCount}{" "}
                    {project.activeApiKeyCount === 1 ? "key" : "keys"}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Requests
                    </p>
                    <p className="mt-1 font-mono text-sm font-semibold text-white">
                      {formatNumber(project.totalRequests)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Tokens Saved
                    </p>
                    <p className="mt-1 font-mono text-sm font-semibold text-zinc-200">
                      {formatCompactNumber(project.totalTokensSaved)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                      USD Saved
                    </p>
                    <p className="mt-1 font-mono text-sm font-semibold text-emerald-400">
                      {formatUsd(project.totalUsdSaved)}
                    </p>
                  </div>
                </div>

                <Link
                  href={`/dashboard?project=${encodeURIComponent(project.id)}`}
                  className="block"
                >
                  <Button variant="outline" className="w-full justify-between">
                    <span>Open Dashboard</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(project, rawApiKey) => {
          setProjects((prev) => [...prev, project]);
          setNewlyCreated({ project, rawApiKey });
        }}
      />
    </div>
  );
}
