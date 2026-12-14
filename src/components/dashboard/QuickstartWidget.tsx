"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface QuickstartWidgetProps {
  apiKey: string;
  keyPreview?: string | null;
}

export function QuickstartWidget({ apiKey, keyPreview }: QuickstartWidgetProps) {
  const [tab, setTab] = useState<"python" | "node" | "curl">("python");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const maskedActiveKey =
    apiKey === "ts_live_YOUR_API_KEY" && keyPreview
      ? keyPreview
      : apiKey.length > 16
        ? `${apiKey.slice(0, 12)}...${apiKey.slice(-4)}`
        : apiKey;

  const snippets = {
    python: `from openai import OpenAI

client = OpenAI(
    base_url="${origin}/api/v1",  # 1. Point base_url to TokenSave
    api_key="${apiKey}",
)

response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": compressed_prompt}],
    extra_headers={
        "X-Provider-Key": "sk-proj-YOUR_OPENAI_KEY",  # or save in Settings
        "X-Baseline-Tokens": str(original_token_count),  # 2. Send baseline count
        "X-Optimization-Tag": "llmlingua-v2",
    },
)`,
    node: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${origin}/api/v1", // 1. Point baseURL to TokenSave
  apiKey: "${apiKey}",
});

const completion = await client.chat.completions.create(
  {
    model: "gpt-4o",
    messages: [{ role: "user", content: compressedPrompt }],
  },
  {
    headers: {
      "X-Provider-Key": process.env.OPENAI_API_KEY!,
      "X-Baseline-Tokens": String(originalTokenCount), // 2. Send baseline
      "X-Optimization-Tag": "rag-prune",
    },
  }
);`,
    curl: `curl -X POST "${origin}/api/v1/chat/completions" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "X-Baseline-Tokens: 4200" \\
  -H "X-Optimization-Tag: llmlingua-v2" \\
  -H "X-Mock-Upstream: true" \\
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
    <Card className="min-w-0 max-w-full overflow-hidden border-zinc-800/90 bg-zinc-900/70">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Terminal className="h-4 w-4 shrink-0 text-emerald-400" />
            2-Line SDK Quickstart
            <Badge variant="emerald">{maskedActiveKey}</Badge>
          </CardTitle>
          <CardDescription>
            Drop-in replacement for the OpenAI SDK. Works with OpenAI,
            Anthropic, DeepSeek &amp; OpenRouter.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950/80 p-1">
            {(["python", "node", "curl"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                  tab === t
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t === "node" ? "Node.js" : t === "curl" ? "cURL" : "Python"}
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
      </CardHeader>

      <CardContent>
        <pre className="max-w-full overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200 sm:p-4 sm:text-xs">
          <code>{activeCode}</code>
        </pre>
      </CardContent>
    </Card>
  );
}
