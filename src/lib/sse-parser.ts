export interface ExtractedUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  estimatedCompletionChars: number;
}

/**
 * Incremental Server-Sent Events (SSE) parser for OpenAI / OpenRouter / Anthropic
 * streaming responses. Buffers partial lines across chunk boundaries without delaying
 * downstream flushing.
 */
export class SseUsageExtractor {
  private buffer = "";
  private promptTokens: number | null = null;
  private completionTokens: number | null = null;
  private estimatedCompletionChars = 0;

  feed(chunkText: string): void {
    try {
      this.buffer += chunkText;
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? "";

      for (const line of lines) {
        this.processLine(line);
      }
    } catch {
      // Resilience against malformed or aborted stream chunks
    }
  }

  flush(): ExtractedUsage {
    try {
      if (this.buffer.trim()) {
        this.processLine(this.buffer);
        this.buffer = "";
      }
    } catch {
      this.buffer = "";
    }

    const fallbackCompletionTokens =
      this.estimatedCompletionChars > 0
        ? Math.max(1, Math.ceil(this.estimatedCompletionChars / 4))
        : 0;

    return {
      promptTokens: this.promptTokens,
      completionTokens: this.completionTokens ?? fallbackCompletionTokens,
      estimatedCompletionChars: this.estimatedCompletionChars,
    };
  }

  private processLine(rawLine: string): void {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith("data:")) return;

    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;

    try {
      const parsed = JSON.parse(payload) as {
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          input_tokens?: number;
          output_tokens?: number;
        };
        choices?: Array<{
          delta?: {
            content?: string;
            reasoning_content?: string;
          };
        }>;
      };

      if (parsed.usage) {
        const prompt =
          parsed.usage.prompt_tokens ?? parsed.usage.input_tokens ?? null;
        const completion =
          parsed.usage.completion_tokens ?? parsed.usage.output_tokens ?? null;
        if (typeof prompt === "number" && prompt >= 0) {
          this.promptTokens = prompt;
        }
        if (typeof completion === "number" && completion >= 0) {
          this.completionTokens = completion;
        }
      }

      const delta = parsed.choices?.[0]?.delta;
      if (delta) {
        if (typeof delta.content === "string") {
          this.estimatedCompletionChars += delta.content.length;
        }
        if (typeof delta.reasoning_content === "string") {
          this.estimatedCompletionChars += delta.reasoning_content.length;
        }
      }
    } catch {
      // Ignore partial or non-JSON SSE comments/keepalives
    }
  }
}
