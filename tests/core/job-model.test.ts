import { describe, expect, test } from "bun:test";
import { jobModelRef } from "../../src/core/runner";
import { buildChain } from "../../src/agent";

const shape = (chain: { backend: { name: string }; model?: string }[]) =>
  chain.map((e) => `${e.backend.name}:${e.model ?? "default"}`);

describe("jobModelRef", () => {
  test("a job's own model is already a ref and is used as-is", () => {
    expect(jobModelRef("codex/gpt-5.6-sol", "opus")).toBe("codex/gpt-5.6-sol");
  });

  test("the short names in `nia job --help` still work", () => {
    expect(jobModelRef("haiku", undefined)).toBe("claude/haiku");
  });

  test("an agent's model is a Claude Agent SDK short name, so it names a claude model", () => {
    expect(jobModelRef(null, "opus")).toBe("claude/opus");
  });

  test("no override leaves the configured chain alone", () => {
    expect(jobModelRef(null, undefined)).toBeUndefined();
  });
});

describe("an override reaches the backend", () => {
  test("it leads the chain, because runEntry takes the model from the entry", () => {
    // Carried on the session context alone it was overwritten and lost, so a
    // job's --model and an agent's model: were both silently ignored.
    const chain = buildChain(jobModelRef(null, "opus")!, [], { available: () => true });
    expect(shape(chain)[0]).toBe("claude:opus");
  });

  test("failover still follows the configured fallbacks", () => {
    const chain = buildChain(jobModelRef("codex/gpt-5.6-sol")!, ["claude/opus"], { available: () => true });
    expect(shape(chain).slice(0, 2)).toEqual(["codex:gpt-5.6-sol", "claude:opus"]);
  });
});
