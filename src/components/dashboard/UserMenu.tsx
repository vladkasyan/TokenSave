"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, KeyRound, LogOut, User } from "lucide-react";

interface UserMenuProps {
  name: string;
  email: string;
  isDemoWorkspace: boolean;
  onOpenSettings?: () => void;
}

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function UserMenu({
  name,
  email,
  isDemoWorkspace,
  onOpenSettings,
}: UserMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const displayName = name?.trim() || email.split("@")[0] || "Developer";
  const initials = getInitials(displayName);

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

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setOpen(false);
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div ref={containerRef} className="relative z-50">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800/80 hover:text-white"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full border border-emerald-500/35 bg-emerald-500/15 font-mono text-[11px] font-semibold text-emerald-300">
          {initials}
        </span>
        <span className="hidden max-w-[130px] truncate sm:inline">
          {displayName}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl shadow-black/80"
        >
          <div className="border-b border-zinc-800/80 px-3.5 py-3">
            <div className="flex items-center gap-2">
              <User className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <p className="truncate text-xs font-semibold text-white">
                {displayName}
              </p>
            </div>
            <p className="mt-0.5 truncate pl-5 font-mono text-[11px] text-zinc-400">
              {email}
            </p>
            {isDemoWorkspace && (
              <p className="mt-1 pl-5 text-[10px] font-medium text-amber-300/90">
                Seeded Demo Guest Session
              </p>
            )}
          </div>

          <div className="p-1.5">
            {onOpenSettings ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-300 transition-colors hover:bg-zinc-900 hover:text-white"
              >
                <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
                API Keys &amp; Settings
              </button>
            ) : (
              <Link
                href="/dashboard"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-300 transition-colors hover:bg-zinc-900 hover:text-white"
              >
                <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
                API Keys &amp; Settings
              </Link>
            )}

            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={handleSignOut}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-red-300 transition-colors hover:bg-red-500/10 hover:text-red-200 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? "Signing Out..." : "Sign Out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
