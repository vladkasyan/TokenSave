import { describe, expect, it } from "vitest";
import {
  clampPlaygroundInput,
  compressPromptWithDiff,
  MAX_PLAYGROUND_CHARS,
  PLAYGROUND_MODELS,
  PLAYGROUND_PRESETS,
} from "@/lib/playground-compressor";

describe("Prompt Compression Playground Engine", () => {
  it("enforces the 50,000 character cap cleanly", () => {
    const oversized = "a".repeat(MAX_PLAYGROUND_CHARS + 2500);
    const result = clampPlaygroundInput(oversized);

    expect(result.truncated).toBe(true);
    expect(result.text.length).toBe(MAX_PLAYGROUND_CHARS);

    const normal = clampPlaygroundInput("hello world");
    expect(normal.truncated).toBe(false);
    expect(normal.text).toBe("hello world");
  });

  it("compresses every preset with its recommended strategy and produces positive token and USD savings", () => {
    for (const preset of PLAYGROUND_PRESETS) {
      const result = compressPromptWithDiff(
        preset.prompt,
        preset.recommendedStrategy,
        50,
        PLAYGROUND_MODELS[0].model
      );

      expect(result.baselineTokens).toBeGreaterThan(0);
      expect(result.compressedTokens).toBeLessThan(result.baselineTokens);
      expect(result.tokensSaved).toBeGreaterThan(0);
      expect(result.compressionRatio).toBeGreaterThan(0);
      expect(result.usdSaved).toBeGreaterThan(0);
      expect(result.segments.length).toBeGreaterThan(0);
      expect(result.segments.some((s) => s.removed)).toBe(true);
    }
  });

  it("handles json-to-csv transformation and ast-context-trim comment removal cleanly", () => {
    const jsonPreset = PLAYGROUND_PRESETS.find((p) => p.id === "raw-json")!;
    const csvResult = compressPromptWithDiff(
      jsonPreset.prompt,
      "json-to-csv",
      50,
      "gpt-4o"
    );
    expect(csvResult.compressedText).toContain(
      "timestamp,service,model,optimization_tag"
    );
    expect(csvResult.tokensSaved).toBeGreaterThan(50);

    const codePreset = PLAYGROUND_PRESETS.find((p) => p.id === "code-review")!;
    const astResult = compressPromptWithDiff(
      codePreset.prompt,
      "ast-context-trim",
      55,
      "claude-3-7-sonnet-latest"
    );
    expect(astResult.compressedText).not.toContain("Copyright (c) 2026");
    expect(astResult.compressedText).not.toContain("console.log(");
    expect(astResult.compressedText).toContain("verifyWebhookSignature");
  });
});
