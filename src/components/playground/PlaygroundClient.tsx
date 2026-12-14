"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  Check,
  Clock,
  Copy,
  DollarSign,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Play,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DEMO_RAW_API_KEY } from "@/lib/db/seed-data";
import {
  buildSimulatedCompletion,
  clampPlaygroundInput,
  compressPromptWithDiff,
  MAX_PLAYGROUND_CHARS,
  PLAYGROUND_MODELS,
  PLAYGROUND_PRESETS,
  PLAYGROUND_STRATEGIES,
  type PlaygroundStrategy,
} from "@/lib/playground-compressor";
import { formatNumber } from "@/lib/utils";

const ENV_ORIGIN = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");

function parseHeaderNumber(val: string | null): number | null {
  if (val === null || val.trim() === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

interface ExecutionSnapshot {
  mode: "demo" | "live";
  latencyMs: number;
  proxyOverheadMs: number | null;
  tokensSaved: number;
  usdSaved: number;
  compressionRatio: number;
  actualPromptTokens: number;
  responseText: string;
  errorText: string | null;
  statusCode: number;
}

export function PlaygroundClient() {
  const [selectedModelId, setSelectedModelId] = useState(
    PLAYGROUND_MODELS[0].id
  );
  const [demoMode, setDemoMode] = useState(true);
  // Strictly in-memory React state — never persisted to localStorage, sessionStorage, or telemetry
  const [providerKey, setProviderKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [prompt, setPrompt] = useState(PLAYGROUND_PRESETS[0].prompt);
  const [activePresetId, setActivePresetId] = useState<string | null>(
    PLAYGROUND_PRESETS[0].id
  );
  const [strategy, setStrategy] = useState<PlaygroundStrategy>(
    PLAYGROUND_PRESETS[0].recommendedStrategy
  );
  const [targetCompression, setTargetCompression] = useState(45);

  const [previewTab, setPreviewTab] = useState<"diff" | "compressed">("diff");
  const [snippetTab, setSnippetTab] = useState<"python" | "node" | "curl">(
    "python"
  );
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedCompressed, setCopiedCompressed] = useState(false);
  const [fileNotice, setFileNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [running, setRunning] = useState(false);
  const [snapshot, setSnapshot] = useState<ExecutionSnapshot | null>(null);
  const [origin, setOrigin] = useState(
    ENV_ORIGIN || "https://tokensave.vercel.app"
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOrigin(ENV_ORIGIN || window.location.origin);
  }, []);

  const selectedModel =
    PLAYGROUND_MODELS.find((m) => m.id === selectedModelId) ??
    PLAYGROUND_MODELS[0];

  const compression = useMemo(
    () =>
      compressPromptWithDiff(
        prompt,
        strategy,
        targetCompression,
        selectedModel.model
      ),
    [prompt, strategy, targetCompression, selectedModel.model]
  );

  function handleSelectPreset(presetId: string) {
    const preset = PLAYGROUND_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setPrompt(preset.prompt);
    setStrategy(preset.recommendedStrategy);
    setFileNotice(null);
    setSnapshot(null);
  }

  function handlePromptChange(nextValue: string) {
    const clamped = clampPlaygroundInput(nextValue);
    setPrompt(clamped.text);
    setActivePresetId(null);
    if (clamped.truncated) {
      setFileNotice(
        `Input capped at ${formatNumber(MAX_PLAYGROUND_CHARS)} characters.`
      );
    } else {
      setFileNotice(null);
    }
  }

  function handleFileRead(file: File | null | undefined) {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["txt", "md", "json"].includes(ext)) {
      setFileNotice("Unsupported file type. Please drop a .txt, .md, or .json file.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      const clamped = clampPlaygroundInput(content);
      setPrompt(clamped.text);
      setActivePresetId(null);
      if (ext === "json") {
        setStrategy("json-to-csv");
      }
      setFileNotice(
        clamped.truncated
          ? `Loaded ${file.name} (truncated to ${formatNumber(MAX_PLAYGROUND_CHARS)} chars).`
          : `Loaded ${file.name} (${formatNumber(clamped.text.length)} chars).`
      );
      setSnapshot(null);
    };
    reader.onerror = () => {
      setFileNotice(`Could not read ${file.name}.`);
    };
    reader.readAsText(file);
  }

  async function handleRunProxy() {
    if (!compression.compressedText.trim()) return;
    const trimmedKey = providerKey.trim();
    const useDemo = demoMode || !trimmedKey;

    if (
      !useDemo &&
      typeof window !== "undefined" &&
      window.location.protocol !== "https:" &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      setSnapshot({
        mode: "live",
        latencyMs: 0,
        proxyOverheadMs: null,
        tokensSaved: compression.tokensSaved,
        usdSaved: compression.usdSaved,
        compressionRatio: compression.compressionRatio,
        actualPromptTokens: compression.compressedTokens,
        responseText: "",
        errorText:
          "Refused to send X-Provider-Key over non-HTTPS origin. Switch to HTTPS or enable Simulated Demo Mode.",
        statusCode: 400,
      });
      return;
    }

    setRunning(true);
    const startMs = performance.now();

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${DEMO_RAW_API_KEY}`,
        "X-Baseline-Tokens": String(compression.baselineTokens),
        "X-Optimization-Tag": strategy,
      };

      if (useDemo) {
        headers["X-Mock-Upstream"] = "true";
        headers["X-Mock-Prompt-Tokens"] = String(compression.compressedTokens);
      } else {
        headers["X-Provider-Key"] = trimmedKey;
      }

      const res = await fetch("/api/v1/chat/completions", {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: selectedModel.model,
          messages: [
            {
              role: "user",
              content: compression.compressedText,
            },
          ],
        }),
      });

      const roundTripMs = Math.max(1, Math.round(performance.now() - startMs));
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; input_tokens?: number };
        error?: string | { message?: string };
        tokensave?: {
          tokens_saved?: number;
          usd_saved?: number;
          compression_ratio?: number;
          proxy_overhead_ms?: number;
        };
      };

      if (!res.ok) {
        const errMessage =
          typeof payload.error === "string"
            ? payload.error
            : payload.error?.message || `Upstream returned HTTP ${res.status}`;
        setSnapshot({
          mode: useDemo ? "demo" : "live",
          latencyMs: roundTripMs,
          proxyOverheadMs: null,
          tokensSaved: 0,
          usdSaved: 0,
          compressionRatio: 0,
          actualPromptTokens: compression.compressedTokens,
          responseText: "",
          errorText: errMessage,
          statusCode: res.status,
        });
        return;
      }

      const headerTokensSaved = parseHeaderNumber(
        res.headers.get("X-TokenSave-Tokens-Saved")
      );
      const headerUsdSaved = parseHeaderNumber(
        res.headers.get("X-TokenSave-USD-Saved")
      );
      const headerRatio = parseHeaderNumber(
        res.headers.get("X-TokenSave-Compression-Ratio")
      );
      const headerOverhead = parseHeaderNumber(
        res.headers.get("X-TokenSave-Proxy-Overhead-Ms")
      );

      const tokensSaved =
        payload.tokensave?.tokens_saved ??
        headerTokensSaved ??
        compression.tokensSaved;
      const usdSaved =
        payload.tokensave?.usd_saved ??
        headerUsdSaved ??
        compression.usdSaved;
      const compressionRatio =
        payload.tokensave?.compression_ratio ??
        headerRatio ??
        compression.compressionRatio;
      const proxyOverheadMs =
        payload.tokensave?.proxy_overhead_ms ?? headerOverhead;

      const actualPromptTokens =
        payload.usage?.prompt_tokens ??
        payload.usage?.input_tokens ??
        compression.compressedTokens;

      const responseText = useDemo
        ? buildSimulatedCompletion({
            prompt: compression.baselineText,
            modelLabel: selectedModel.label,
            strategy,
            tokensSaved,
            compressionRatio,
          })
        : payload.choices?.[0]?.message?.content ||
          JSON.stringify(payload, null, 2);

      setSnapshot({
        mode: useDemo ? "demo" : "live",
        latencyMs: roundTripMs,
        proxyOverheadMs,
        tokensSaved,
        usdSaved,
        compressionRatio,
        actualPromptTokens,
        responseText,
        errorText: null,
        statusCode: res.status,
      });
    } catch (err) {
      setSnapshot({
        mode: useDemo ? "demo" : "live",
        latencyMs: Math.max(1, Math.round(performance.now() - startMs)),
        proxyOverheadMs: null,
        tokensSaved: 0,
        usdSaved: 0,
        compressionRatio: 0,
        actualPromptTokens: compression.compressedTokens,
        responseText: "",
        errorText:
          err instanceof Error
            ? err.message
            : "Failed to reach /api/v1/chat/completions.",
        statusCode: 502,
      });
    } finally {
      setRunning(false);
    }
  }

  const sdkSnippets = {
    python: `from openai import OpenAI

client = OpenAI(
    base_url="${origin}/api/v1",
    api_key="ts_live_YOUR_API_KEY",
)

response = client.chat.completions.create(
    model="${selectedModel.model}",
    messages=[{"role": "user", "content": compressed_prompt}],
    extra_headers={
        "X-Provider-Key": "YOUR_PROVIDER_KEY",
        "X-Baseline-Tokens": "${compression.baselineTokens}",
        "X-Optimization-Tag": "${strategy}",
    },
)`,
    node: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${origin}/api/v1",
  apiKey: "ts_live_YOUR_API_KEY",
});

const res = await client.chat.completions.create(
  {
    model: "${selectedModel.model}",
    messages: [{ role: "user", content: compressedPrompt }],
  },
  {
    headers: {
      "X-Provider-Key": process.env.PROVIDER_API_KEY!,
      "X-Baseline-Tokens": "${compression.baselineTokens}",
      "X-Optimization-Tag": "${strategy}",
    },
  }
);`,
    curl: `curl -i -X POST "${origin}/api/v1/chat/completions" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ts_live_YOUR_API_KEY" \\
  -H "X-Provider-Key: YOUR_PROVIDER_KEY" \\
  -H "X-Baseline-Tokens: ${compression.baselineTokens}" \\
  -H "X-Optimization-Tag: ${strategy}" \\
  -d '{"model":"${selectedModel.model}","messages":[{"role":"user","content":"..."}]}'`,
  };

  async function handleCopySdkSnippet() {
    await navigator.clipboard.writeText(sdkSnippets[snippetTab]);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1800);
  }

  async function handleCopyCompressed() {
    if (!compression.compressedText) return;
    await navigator.clipboard.writeText(compression.compressedText);
    setCopiedCompressed(true);
    setTimeout(() => setCopiedCompressed(false), 1800);
  }

  const displayTokensSaved = snapshot
    ? snapshot.tokensSaved
    : compression.tokensSaved;
  const displayUsdSaved = snapshot ? snapshot.usdSaved : compression.usdSaved;
  const displayRatio = snapshot
    ? snapshot.compressionRatio
    : compression.compressionRatio;
  const displayActualTokens = snapshot
    ? snapshot.actualPromptTokens
    : compression.compressedTokens;
  const projectedPer100k = displayUsdSaved * 100_000;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Badge variant="emerald">
            <Sparkles className="h-3 w-3 shrink-0" />
            Zero-Friction Prompt Compression Playground
          </Badge>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Test prompt compression &amp; proxy telemetry live
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-400">
            Paste a verbose prompt or drop a file, tune your target reduction,
            and inspect exact token &amp; USD savings through{" "}
            <code className="text-zinc-200">/api/v1/chat/completions</code>.
          </p>
        </div>

        <Button
          onClick={handleRunProxy}
          disabled={running || !compression.compressedText.trim()}
          size="lg"
          className="w-full shrink-0 sm:w-auto"
        >
          <Play className="h-4 w-4" />
          {running
            ? "Running Proxy..."
            : demoMode || !providerKey.trim()
              ? "Run Simulated Proxy Test"
              : "Run Live Upstream Proxy"}
        </Button>
      </div>

      {/* Split-Pane Workspace */}
      <div className="grid w-full max-w-full min-w-0 grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT PANE: Input & Optimization Simulator */}
        <div className="min-w-0 space-y-5 lg:col-span-6">
          {/* Model & Provider Key Card */}
          <Card className="border-zinc-800/90 bg-zinc-900/70">
            <CardHeader className="pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    1. Model &amp; Execution Mode
                  </CardTitle>
                  <CardDescription>
                    Choose your target LLM or test instantly without a key.
                  </CardDescription>
                </div>
                <Badge variant={demoMode ? "emerald" : "amber"}>
                  {demoMode ? "Demo Mode" : "Live Key Mode"}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div>
                <label
                  htmlFor="playground-model"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Provider &amp; Model
                </label>
                <select
                  id="playground-model"
                  value={selectedModel.id}
                  onChange={(e) => {
                    setSelectedModelId(e.target.value);
                    setSnapshot(null);
                  }}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-emerald-500/60 focus:outline-none sm:text-sm"
                >
                  {PLAYGROUND_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — ${m.inputCostPer1M.toFixed(2)} / 1M input
                      tokens
                    </option>
                  ))}
                </select>
              </div>

              {/* Simulated Demo Toggle */}
              <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/80 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">
                    Simulated Demo Mode (No Key Required)
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Routes through <code className="text-zinc-300">/api/v1/chat/completions</code>{" "}
                    with <code className="text-zinc-300">X-Mock-Upstream: true</code>.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={demoMode}
                  aria-label="Simulated Demo Mode (No Key Required)"
                  onClick={() => setDemoMode((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    demoMode
                      ? "border-emerald-500/60 bg-emerald-500"
                      : "border-zinc-700 bg-zinc-800"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-zinc-950 transition-transform ${
                      demoMode ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {/* Ephemeral X-Provider-Key Input */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="playground-provider-key"
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                  >
                    <Lock className="h-3.5 w-3.5 text-emerald-400" />
                    Optional <code className="text-zinc-200">X-Provider-Key</code>
                  </label>
                  {providerKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setProviderKey("");
                        setDemoMode(true);
                      }}
                      className="text-[11px] text-zinc-400 hover:text-zinc-200"
                    >
                      Clear key
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    id="playground-provider-key"
                    type={showKey ? "text" : "password"}
                    value={providerKey}
                    autoComplete="off"
                    spellCheck={false}
                    data-1p-ignore="true"
                    placeholder={`Optional (${selectedModel.keyPlaceholder}) — overrides Demo Mode`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProviderKey(val);
                      if (val.trim().length > 0 && demoMode) {
                        setDemoMode(false);
                      } else if (!val.trim()) {
                        setDemoMode(true);
                      }
                    }}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-3 pr-10 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    aria-label={showKey ? "Hide API key" : "Show API key"}
                    className="absolute right-2.5 text-zinc-500 hover:text-zinc-200"
                  >
                    {showKey ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  Kept strictly in browser React memory (<code>useState</code>) —
                  never saved to <code>localStorage</code>, cookies, or logs.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Prompt Input, Presets & File Dropzone */}
          <Card className="border-zinc-800/90 bg-zinc-900/70">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    2. Unoptimized Input Prompt
                  </CardTitle>
                  <CardDescription>
                    Load a preset, paste text, or drop a{" "}
                    <code>.txt</code> / <code>.md</code> / <code>.json</code> file.
                  </CardDescription>
                </div>
                <span className="font-mono text-[11px] text-zinc-400">
                  {formatNumber(prompt.length)} /{" "}
                  {formatNumber(MAX_PLAYGROUND_CHARS)} chars
                </span>
              </div>

              {/* Presets */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {PLAYGROUND_PRESETS.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                          : "border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700 hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="relative">
                <textarea
                  aria-label="Unoptimized prompt input"
                  value={prompt}
                  onChange={(e) => handlePromptChange(e.target.value)}
                  rows={10}
                  placeholder="Paste your RAG context, system prompt, JSON payload, or source file here..."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
                />
                {prompt && (
                  <button
                    type="button"
                    onClick={() => handlePromptChange("")}
                    aria-label="Clear prompt"
                    className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900/90 px-2 py-1 text-[10px] text-zinc-400 hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>

              {/* File Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFileRead(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3.5 py-2.5 text-xs transition-colors ${
                  isDragging
                    ? "border-emerald-400 bg-emerald-500/10 text-emerald-200"
                    : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>
                    Drop <code className="text-zinc-300">.txt</code>,{" "}
                    <code className="text-zinc-300">.md</code>, or{" "}
                    <code className="text-zinc-300">.json</code> or click to browse
                  </span>
                </span>
                <span className="font-mono text-[11px] text-zinc-500">
                  Max 50k chars
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.json,text/plain,application/json,text/markdown"
                  className="hidden"
                  onChange={(e) => {
                    handleFileRead(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>

              {fileNotice && (
                <p className="text-[11px] text-emerald-300">{fileNotice}</p>
              )}
            </CardContent>
          </Card>

          {/* Strategy & Compression Slider */}
          <Card className="border-zinc-800/90 bg-zinc-900/70">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sliders className="h-4 w-4 text-emerald-400" />
                3. Optimization Strategy &amp; Compression Target
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PLAYGROUND_STRATEGIES.map((item) => {
                  const selected = strategy === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setStrategy(item.id);
                        setSnapshot(null);
                      }}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? "border-emerald-500/50 bg-emerald-500/10"
                          : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                      }`}
                    >
                      <div className="font-mono text-xs font-semibold text-white">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {item.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-300">
                    Target Compression Aggressiveness
                  </span>
                  <span className="font-mono font-semibold text-emerald-400">
                    {targetCompression}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={70}
                  step={5}
                  value={targetCompression}
                  aria-label="Target compression percentage"
                  onChange={(e) => {
                    setTargetCompression(Number(e.target.value));
                    setSnapshot(null);
                  }}
                  className="w-full accent-emerald-500"
                />
                <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-500">
                  <span>20% Conservative</span>
                  <span>45% Balanced</span>
                  <span>70% Aggressive</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* RIGHT PANE: Live Telemetry & Response Inspector */}
        <div className="min-w-0 space-y-5 lg:col-span-6">
          {/* Telemetry KPI Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Tokens Saved</span>
                <FileText className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-white">
                {formatNumber(displayTokensSaved)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                {formatNumber(compression.baselineTokens)} →{" "}
                {formatNumber(displayActualTokens)}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>USD Saved</span>
                <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-emerald-400">
                ${displayUsdSaved.toFixed(5)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                ~${projectedPer100k.toFixed(2)} / 100k calls
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Compression</span>
                <Activity className="h-3.5 w-3.5 text-cyan-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-cyan-300">
                {displayRatio.toFixed(1)}%
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                tag: {strategy}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Latency</span>
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-white">
                {snapshot ? `${snapshot.latencyMs}ms` : "Ready"}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                {snapshot?.proxyOverheadMs
                  ? `${snapshot.proxyOverheadMs}ms proxy overhead`
                  : "Click Run to benchmark"}
              </div>
            </div>
          </div>

          {/* Compressed Prompt Diff & Text Preview */}
          <Card className="min-w-0 max-w-full overflow-hidden border-zinc-800/90 bg-zinc-900/70">
            <CardHeader className="flex flex-col gap-3 border-b border-zinc-800/80 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Compressed Prompt Inspector
                </CardTitle>
                <CardDescription>
                  Baseline <code className="text-zinc-300">{formatNumber(compression.baselineTokens)}</code>{" "}
                  toks → Compressed{" "}
                  <code className="text-emerald-300">{formatNumber(compression.compressedTokens)}</code>{" "}
                  toks
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-1">
                  <button
                    type="button"
                    onClick={() => setPreviewTab("diff")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      previewTab === "diff"
                        ? "bg-zinc-800 text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Diff Highlight
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab("compressed")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      previewTab === "compressed"
                        ? "bg-zinc-800 text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Compressed Text
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyCompressed}
                  aria-label="Copy compressed prompt"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
                >
                  {copiedCompressed ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {previewTab === "diff" ? (
                <div className="max-h-64 w-full max-w-full overflow-auto bg-zinc-950 p-4 font-mono text-xs leading-relaxed">
                  {compression.segments.length === 0 ? (
                    <span className="text-zinc-500">
                      Enter a prompt on the left to preview removed filler and
                      token savings.
                    </span>
                  ) : (
                    <div className="whitespace-pre-wrap break-words">
                      {compression.segments.map((seg, i) =>
                        seg.removed ? (
                          <span
                            key={i}
                            className="rounded bg-red-500/15 px-0.5 text-red-300/90 line-through decoration-red-400/70"
                          >
                            {seg.text}
                          </span>
                        ) : (
                          <span key={i} className="text-zinc-200">
                            {seg.text}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <pre className="max-h-64 w-full max-w-full overflow-auto whitespace-pre-wrap break-words bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-emerald-200/90">
                  <code>
                    {compression.compressedText ||
                      "Compressed prompt output will appear here."}
                  </code>
                </pre>
              )}
            </CardContent>
          </Card>

          {/* LLM Response Inspector */}
          <Card className="min-w-0 max-w-full overflow-hidden border-zinc-800/90 bg-zinc-900/70">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
              <CardTitle className="text-base">
                Proxy &amp; LLM Response Inspector
              </CardTitle>
              {snapshot ? (
                <Badge
                  variant={
                    snapshot.errorText
                      ? "red"
                      : snapshot.mode === "demo"
                        ? "emerald"
                        : "amber"
                  }
                >
                  {snapshot.errorText
                    ? `HTTP ${snapshot.statusCode}`
                    : snapshot.mode === "demo"
                      ? "200 OK · Simulated Demo Response"
                      : "200 OK · Live Upstream Response"}
                </Badge>
              ) : (
                <Badge variant="zinc">Not Executed</Badge>
              )}
            </CardHeader>

            <CardContent className="space-y-3 pt-4">
              {snapshot?.errorText ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{snapshot.errorText}</span>
                </div>
              ) : snapshot ? (
                <>
                  <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                    <span className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-300">
                      X-TokenSave-Tag:{" "}
                      <span className="text-emerald-300">{strategy}</span>
                    </span>
                    <span className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-300">
                      X-TokenSave-Tokens-Saved:{" "}
                      <span className="text-emerald-300">
                        {snapshot.tokensSaved}
                      </span>
                    </span>
                    <span className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-300">
                      X-TokenSave-USD-Saved:{" "}
                      <span className="text-emerald-300">
                        {snapshot.usdSaved.toFixed(6)}
                      </span>
                    </span>
                  </div>
                  <pre className="max-h-56 w-full max-w-full overflow-auto whitespace-pre-wrap break-words rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-200">
                    <code>{snapshot.responseText}</code>
                  </pre>
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 p-4 text-xs text-zinc-400">
                  Click{" "}
                  <span className="font-semibold text-white">
                    Run Simulated Proxy Test
                  </span>{" "}
                  above to execute a real Edge proxy pass through{" "}
                  <code className="text-zinc-300">/api/v1/chat/completions</code>{" "}
                  and inspect response headers &amp; latency.
                </div>
              )}
            </CardContent>
          </Card>

          {/* 2-Line SDK Snippet Card */}
          <Card className="min-w-0 max-w-full overflow-hidden border-zinc-800/90 bg-zinc-900/70">
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 shrink-0 text-emerald-400" />
                <CardTitle className="text-sm font-semibold">
                  Pre-filled Integration Snippet
                </CardTitle>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-1">
                  {(["python", "node", "curl"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSnippetTab(t)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        snippetTab === t
                          ? "bg-zinc-800 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t === "node" ? "Node.js" : t === "curl" ? "cURL" : "Python"}
                    </button>
                  ))}
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCopySdkSnippet}
                >
                  {copiedSnippet ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy 2-Line SDK Snippet
                    </>
                  )}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="pt-0">
              <pre className="w-full max-w-full overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
                <code>{sdkSnippets[snippetTab]}</code>
              </pre>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
