import { describe, expect, test } from "bun:test";
import { resolveModel, providerDefault, PROVIDER_ORDER } from "../../src/agent/models";

// Ref parsing itself is covered in providers.test.ts, alongside the registry
// the resolution now reads from.

describe("resolveModel", () => {
  test("a bare provider name means that provider's own default model", () => {
    expect(resolveModel("claude")).toEqual({ provider: "claude" });
    expect(resolveModel("codex")).toEqual({ provider: "codex" });
    expect(resolveModel("gemini")).toEqual({ provider: "gemini" });
  });

  test('"default" keeps meaning Claude with no explicit model', () => {
    expect(resolveModel("default")).toEqual({ provider: "claude" });
  });

  test("resolution ignores case and surrounding whitespace", () => {
    expect(resolveModel("  CODEX/GPT-5-Codex ")).toEqual({ provider: "codex", model: "GPT-5-Codex" });
  });
});

describe("providerDefault", () => {
  test("gives each provider an entry with no explicit model", () => {
    expect(providerDefault("codex")).toEqual({ provider: "codex" });
  });

  test("Claude leads the provider order", () => {
    expect(PROVIDER_ORDER[0]).toBe("claude");
    expect(PROVIDER_ORDER).toContain("codex");
  });
});
