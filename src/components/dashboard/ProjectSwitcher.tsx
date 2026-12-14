"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  FolderKanban,
  LayoutGrid,
  Plus,
} from "lucide-react";
import type { ProjectSummary } from "@/lib/types";
import { formatCompactNumber } from "@/lib/utils";

interface ProjectSwitcherProps {
  projects: ProjectSummary[];
  activeProjectId: string;
  onSelectProject: (projectId: string) => void;
  onNewProject: () => void;
}

export function ProjectSwitcher({
  projects,
  activeProjectId,
  onSelectProject,
  onNewProject,
}: ProjectSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0];

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative z-50">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-xs font-medium text-zinc-100 transition-colors hover:border-zinc-700 hover:bg-zinc-800/80"
      >
        <FolderKanban className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
        <span className="max-w-[125px] truncate sm:max-w-[190px]">
          {activeProject?.name ?? "Select Project"}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 p-1.5 shadow-2xl shadow-black/80"
        >
          <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Switch Project
          </div>

          <div className="max-h-60 space-y-0.5 overflow-y-auto">
            {projects.map((project) => {
              const isActive = project.id === activeProjectId;
              return (
                <button
                  key={project.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    if (!isActive) onSelectProject(project.id);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    isActive
                      ? "bg-emerald-500/10 text-emerald-300"
                      : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{project.name}</p>
                    <p className="font-mono text-[10px] text-zinc-500">
                      {formatCompactNumber(project.totalRequests)} reqs ·{" "}
                      {project.activeApiKeyCount}{" "}
                      {project.activeApiKeyCount === 1 ? "key" : "keys"}
                    </p>
                  </div>
                  {isActive && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="my-1.5 border-t border-zinc-800/80" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onNewProject();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-emerald-400 transition-colors hover:bg-emerald-500/10"
          >
            <Plus className="h-3.5 w-3.5" />
            + New Project
          </button>

          <Link
            href="/dashboard/projects"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-300 transition-colors hover:bg-zinc-900 hover:text-white"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-zinc-400" />
            All Projects
          </Link>
        </div>
      )}
    </div>
  );
}
