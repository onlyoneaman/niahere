import { describe, expect, test } from "bun:test";
import { resolveModel } from "../../src/agent/models";
import { canonicalModelName } from "../../src/utils/model-name";

describe("canonicalModelName", () => {
  test.each([
    ["sonnet", "claude/sonnet"],
    ["haiku", "claude/haiku"],
    ["claude-sonnet-5", "claude/claude-sonnet-5"],
    ["gpt-5.6-sol", "codex/gpt-5.6-sol"],
    ["gemini-3-pro", "gemini/gemini-3-pro"],
  ])("%s, written before 0.6.0, still reaches its provider", (old, ref) => {
    expect(canonicalModelName(old)).toBe(ref);
    expect(resolveModel(ref)).not.toBeNull();
  });

  test.each(["claude/sonnet", "gemini/", "default", "codex", "llama-3-70b"])("%s is left as written", (name) => {
    expect(canonicalModelName(name)).toBe(name);
  });
});
