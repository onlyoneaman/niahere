import { describe, expect, test } from "bun:test";
import { PROVIDERS, providerSpec } from "../../src/agent/providers";
import { planChain, resolveModel } from "../../src/agent/models";

const all = { available: () => true };
const shape = (refs: { provider: string; model?: string }[]) => refs.map((r) => `${r.provider}:${r.model ?? "default"}`);

describe("the provider registry", () => {
  test("every provider declares at least one way to authenticate", () => {
    for (const spec of PROVIDERS) expect(spec.lanes.length).toBeGreaterThan(0);
  });

  test("no two providers claim the same bare name", () => {
    const names = PROVIDERS.flatMap((p) => p.bareNames);
    expect(new Set(names).size).toBe(names.length);
  });

  test("a provider's id is always one of its own bare names", () => {
    for (const spec of PROVIDERS) expect(spec.bareNames).toContain(spec.id);
  });

  test("only claude runs subagents, and only gemini cannot enforce a schema", () => {
    expect(providerSpec("claude")!.capabilities).toEqual({ subagents: true, outputSchema: true });
    expect(providerSpec("codex")!.capabilities).toEqual({ subagents: false, outputSchema: true });
    expect(providerSpec("gemini")!.capabilities).toEqual({ subagents: false, outputSchema: false });
  });

  test("gemini leads with the lane that still works for individual accounts", () => {
    // The subscription lane was shut off upstream on 2026-06-18; leading with it
    // would mean a bare `gemini` entry never runs.
    expect(providerSpec("gemini")!.lanes[0]).toMatchObject({ kind: "api_key", billing: "metered" });
    expect(providerSpec("gemini")!.lanes.map((l) => l.kind)).toContain("vendor_login");
  });
});

describe("canonical provider/model refs", () => {
  test("splits a ref into its provider and model", () => {
    expect(resolveModel("gemini/gemini-3-pro")).toEqual({ provider: "gemini", model: "gemini-3-pro" });
    expect(resolveModel("codex/gpt-5.6-sol")).toEqual({ provider: "codex", model: "gpt-5.6-sol" });
  });

  test("a ref can name a provider and leave the model to it", () => {
    expect(resolveModel("gemini/")).toEqual({ provider: "gemini" });
  });

  test("the same model id belongs to whichever provider the ref names", () => {
    expect(resolveModel("claude/sonnet")).toEqual({ provider: "claude", model: "sonnet" });
    expect(resolveModel("gemini/sonnet")).toEqual({ provider: "gemini", model: "sonnet" });
  });

  test("a bare model id resolves to nothing — no provider is guessed from it", () => {
    // Inferring the provider from the id is what let one provider's model id
    // reach another; a wrong guess costs a turn to discover.
    expect(resolveModel("gemini-3-pro")).toBeNull();
    expect(resolveModel("gpt-5.6-sol")).toBeNull();
    expect(resolveModel("sonnet")).toBeNull();
  });

  test("an unknown provider prefix resolves to nothing", () => {
    expect(resolveModel("openrouter/some-model")).toBeNull();
  });

  test("\"default\" still means claude, as the shipped config says", () => {
    expect(resolveModel("default")).toEqual({ provider: "claude" });
  });
});

describe("capability-narrowed chains", () => {
  test("a schema-bearing turn never reaches a provider that cannot enforce one", () => {
    const plan = planChain("claude/sonnet", [], { ...all, requires: { outputSchema: true } });
    expect(shape(plan)).toEqual(["claude:sonnet", "codex:default"]);
  });

  test("drops a configured entry too, not just the implicit tail", () => {
    const plan = planChain("claude/sonnet", ["gemini/gemini-3-pro"], { ...all, requires: { outputSchema: true } });
    expect(shape(plan)).not.toContain("gemini:gemini-3-pro");
  });

  test("a name no provider owns is dropped rather than guessed at", () => {
    expect(shape(planChain("claude/sonnet", ["llama-3-70b"], all))).not.toContain("claude:llama-3-70b");
  });

  test("asking for nothing in particular keeps the whole chain", () => {
    const plan = planChain("claude/sonnet", [], all);
    expect(shape(plan)).toEqual(["claude:sonnet", "codex:default", "gemini:default"]);
  });

  test("a capability the turn does not need does not narrow anything", () => {
    const plan = planChain("claude/sonnet", [], { ...all, requires: { outputSchema: false } });
    expect(shape(plan)).toHaveLength(3);
  });
});
