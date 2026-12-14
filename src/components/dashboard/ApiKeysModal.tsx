"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { UpstreamProvider } from "@/lib/types";
import { formatRelativeTime } from "@/lib/utils";

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  rawKeyPreview: string;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

interface ApiKeysModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  apiKeys: ApiKeyItem[];
  hasProviderKey: boolean;
  defaultProvider: UpstreamProvider;
  onKeyCreated?: (rawKey: string) => void;
  onRefresh: () => Promise<void>;
}

export function ApiKeysModal({
  open,
  onClose,
  projectId,
  apiKeys,
  hasProviderKey,
  defaultProvider,
  onKeyCreated,
  onRefresh,
}: ApiKeysModalProps) {
  const [newKeyName, setNewKeyName] = useState("");
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [providerKeyInput, setProviderKeyInput] = useState("");
  const [providerSelect, setProviderSelect] =
    useState<UpstreamProvider>(defaultProvider);
  const [saving, setSaving] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  if (!open) return null;

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          name: newKeyName || "Production Key",
        }),
      });
      const data = (await res.json()) as { rawKey?: string };
      if (data.rawKey) {
        setCreatedRawKey(data.rawKey);
        setNewKeyName("");
        onKeyCreated?.(data.rawKey);
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke(id: string) {
    await fetch(
      `/api/keys?id=${encodeURIComponent(id)}&projectId=${encodeURIComponent(projectId)}`,
      {
        method: "DELETE",
      }
    );
    await onRefresh();
  }

  async function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSettingsSaved(false);
    try {
      await fetch("/api/projects/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          providerKey: providerKeyInput,
          defaultProvider: providerSelect,
        }),
      });
      setProviderKeyInput("");
      setSettingsSaved(true);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Project API Keys & Upstream Vault
              </h2>
              <p className="text-xs text-zinc-400">
                Manage <code className="text-zinc-300">ts_live_...</code> proxy
                keys and optional AES-256-GCM encrypted upstream provider key
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Create new key */}
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Generate Proxy API Key
          </h3>
          <form onSubmit={handleCreateKey} className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Key label (e.g., Production Worker)"
              className="w-full flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <Button type="submit" disabled={saving} className="w-full sm:w-auto">
              <Plus className="h-4 w-4" />
              Create Key
            </Button>
          </form>

          {createdRawKey && (
            <div className="mt-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
              <p className="text-xs font-medium text-emerald-300">
                Copy your new API key now — it will not be shown again:
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 rounded bg-zinc-950 px-3 py-2 font-mono text-xs text-emerald-200">
                <span className="truncate">{createdRawKey}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(createdRawKey);
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 1800);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 text-emerald-400 hover:text-emerald-300"
                >
                  {copiedKey ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          )}

          {/* Existing keys */}
          <div className="mt-4 space-y-2">
            {apiKeys.map((k) => (
              <div
                key={k.id}
                className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-zinc-100">
                      {k.name}
                    </span>
                    <Badge variant={k.isActive ? "emerald" : "red"}>
                      {k.isActive ? "Active" : "Revoked"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-zinc-400">
                    {k.rawKeyPreview} ·{" "}
                    {k.lastUsedAt
                      ? `Last used ${formatRelativeTime(k.lastUsedAt)}`
                      : "Never used"}
                  </p>
                </div>
                {k.isActive && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRevoke(k.id)}
                    className="text-zinc-400 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Encrypted Upstream Provider Key */}
        <div className="mt-6 border-t border-zinc-800 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Encrypted Upstream Provider Key (Optional)
            </h3>
            <Badge variant={hasProviderKey ? "emerald" : "zinc"}>
              {hasProviderKey ? "Encrypted Key Stored" : "Pass via X-Provider-Key"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Store your OpenAI / Anthropic / OpenRouter key encrypted with
            AES-256-GCM so clients do not need to send{" "}
            <code className="text-zinc-300">X-Provider-Key</code> per request.
          </p>

          <form onSubmit={handleSaveProvider} className="mt-3 space-y-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={providerSelect}
                onChange={(e) =>
                  setProviderSelect(e.target.value as UpstreamProvider)
                }
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="openrouter">OpenRouter</option>
                <option value="deepseek">DeepSeek</option>
                <option value="google">Google Gemini</option>
              </select>
              <input
                type="password"
                value={providerKeyInput}
                onChange={(e) => setProviderKeyInput(e.target.value)}
                placeholder="sk-... (leave blank to clear)"
                className="sm:col-span-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {settingsSaved ? (
                <span className="text-xs text-emerald-400">
                  Saved encrypted upstream settings.
                </span>
              ) : (
                <span />
              )}
              <Button type="submit" variant="secondary" disabled={saving} className="w-full sm:w-auto">
                Save Upstream Settings
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
