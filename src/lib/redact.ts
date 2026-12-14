export function redactSensitiveText(input: string): string {
  if (!input) return "";
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/ts_live_[A-Za-z0-9_]+/g, "ts_live_[REDACTED]")
    .replace(/sk-[A-Za-z0-9_-]+/g, "sk-[REDACTED]")
    .replace(/"messages"\s*:\s*\[[\s\S]*?\]/gi, '"messages":[REDACTED]')
    .replace(/"providerKey"\s*:\s*"[^"]*"/gi, '"providerKey":"[REDACTED]"')
    .replace(/"x-provider-key"\s*:\s*"[^"]*"/gi, '"x-provider-key":"[REDACTED]"');
}

export function safeErrorLog(context: string, err: unknown): void {
  const raw = err instanceof Error ? err.message : String(err);
  console.error(`${context}: ${redactSensitiveText(raw)}`);
}
