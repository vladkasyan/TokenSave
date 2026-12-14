"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

type TabId = "python" | "node" | "curl";

const ENV_ORIGIN = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");

export function DocsQuickstartTabs() {
  const [tab, setTab] = useState<TabId>("python");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState(
    ENV_ORIGIN || "https://tokensave.vercel.app"
  );

  useEffect(() => {
    setOrigin(ENV_ORIGIN || window.location.origin);
  }, []);

  const snippets: Record<TabId, string> = {
    python: `from openai import OpenAI

client = OpenAI(
    base_url="${origin}/api/v1",  # 1. Point base_url to TokenSave
    api_key="ts_live_YOUR_API_KEY",
)

response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": compressed_prompt}],
    extra_headers={
        "X-Provider-Key": "sk-proj-YOUR_OPENAI_KEY",  # or save in Vault
        "X-Baseline-Tokens": str(unoptimized_tokens),  # 2. Report baseline
        "X-Optimization-Tag": "llmlingua-v2",
    },
)`,
    node: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${origin}/api/v1", // 1. Point baseURL to TokenSave
  apiKey: "ts_live_YOUR_API_KEY",
});

const completion = await client.chat.completions.create(
  {
    model: "gpt-4o",
    messages: [{ role: "user", content: compressedPrompt }],
  },
  {
    headers: {
      "X-Provider-Key": process.env.OPENAI_API_KEY!,
      "X-Baseline-Tokens": String(unoptimizedTokens), // 2. Report baseline
      "X-Optimization-Tag": "rag-prune",
    },
  }
);`,
    curl: `curl -i -X POST "${origin}/api/v1/chat/completions" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ts_live_YOUR_API_KEY" \\
  -H "X-Provider-Key: sk-proj-YOUR_OPENAI_KEY" \\
  -H "X-Baseline-Tokens: 4200" \\
  -H "X-Optimization-Tag: llmlingua-v2" \\
  -d '{
    "model": "gpt-4o",
    "messages": [{"role": "user", "content": "Summarize pruned context"}]
  }'`,
  };

  const activeCode = snippets[tab];

  async function handleCopy() {
    await navigator.clipboard.writeText(activeCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/80 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/90 px-3.5 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
          {(
            [
              { id: "python", label: "Python" },
              { id: "node", label: "Node.js / TypeScript" },
              { id: "curl", label: "cURL" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                tab === item.id
                  ? "bg-zinc-800 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy
            </>
          )}
        </button>
      </div>

      <div className="flex items-center gap-2 border-b border-zinc-800/70 bg-zinc-950/50 px-4 py-2 font-mono text-[11px] text-zinc-400">
        <Terminal className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
        <span className="truncate">
          Endpoint: <span className="text-zinc-200">{origin}/api/v1/chat/completions</span>
        </span>
      </div>

      <pre className="w-full max-w-full overflow-x-auto bg-zinc-950 p-4 font-mono text-[11px] leading-relaxed text-zinc-200 sm:text-xs">
        <code>{activeCode}</code>
      </pre>
    </div>
  );
}
