import { describe, expect, test } from "bun:test";
import { GeminiNormalizer } from "../../src/agent/backends/gemini-normalize";
import type { AgentEvent } from "../../src/agent/types";

/** Drive a whole stream through one normalizer, as the session does. */
function run(events: unknown[], model?: string): AgentEvent[] {
  const n = new GeminiNormalizer(model);
  return events.flatMap((e) => n.consume(e));
}

const init = { type: "init", session_id: "49dd305a-3de5-4b09-b909-fd3a5f84fbbb", model: "gemini-3-pro" };

describe("GeminiNormalizer", () => {
  test("maps a plain turn to session → text → result", () => {
    const events = run([
      init,
      { type: "message", role: "assistant", content: "hello" },
      { type: "result", status: "success", stats: { input_tokens: 10, cached: 4, input: 6, output_tokens: 2 } },
    ]);

    expect(events.map((e) => e.type)).toEqual(["session", "text", "result"]);
    const result = events.at(-1)!;
    if (result.type === "result") {
      expect(result.text).toBe("hello");
      expect(result.backendSessionId).toBe(init.session_id);
      // `input` is the uncached half the CLI already broke out, not a subtraction.
      expect(result.usage.tokens).toEqual({ input: 6, output: 2 });
    }
  });

  test("accumulates streamed deltas into one final answer", () => {
    const events = run([
      init,
      { type: "message", role: "assistant", content: "he", delta: true },
      { type: "message", role: "assistant", content: "llo", delta: true },
      { type: "result", status: "success", stats: {} },
    ]);
    const result = events.at(-1)!;
    if (result.type === "result") expect(result.text).toBe("hello");
  });

  test("ignores the user's own echoed messages", () => {
    const events = run([init, { type: "message", role: "user", content: "the question" }]);
    expect(events.map((e) => e.type)).toEqual(["session"]);
  });

  test("a tool call ends the message in front of it", () => {
    const events = run([
      init,
      { type: "message", role: "assistant", content: "thinking", delta: true },
      { type: "tool_use", tool_name: "read_file", tool_id: "t1", parameters: { path: "a.ts" } },
      { type: "message", role: "assistant", content: "the answer", delta: true },
      { type: "result", status: "success", stats: {} },
    ]);
    expect(events.map((e) => e.type)).toEqual(["session", "text", "tool", "text", "result"]);
    const result = events.at(-1)!;
    if (result.type === "result") expect(result.text).toBe("the answer");
  });

  test("names the tool and summarizes its arguments", () => {
    const events = run([{ type: "tool_use", tool_name: "run_shell_command", tool_id: "t1", parameters: { cmd: "ls" } }]);
    const tool = events[0]!;
    expect(tool.type).toBe("tool");
    if (tool.type === "tool") {
      expect(tool.name).toBe("run_shell_command");
      expect(tool.summary).toContain("ls");
    }
  });

  test("a warning is not the end of the turn", () => {
    const events = run([
      init,
      { type: "error", severity: "warning", message: "model metadata unavailable" },
      { type: "message", role: "assistant", content: "still fine" },
      { type: "result", status: "success", stats: {} },
    ]);
    expect(events.map((e) => e.type)).toEqual(["session", "text", "result"]);
  });

  test("an error-severity event ends the turn", () => {
    const events = run([init, { type: "error", severity: "error", message: "quota exceeded" }]);
    const err = events.at(-1)!;
    expect(err.type).toBe("error");
    if (err.type === "error") expect(err.failover).toBe("provider");
  });

  test("reports the same failure once, even when result repeats it", () => {
    const events = run([
      init,
      { type: "error", severity: "error", message: "not logged in" },
      { type: "result", status: "error", error: { type: "auth", message: "not logged in" } },
    ]);
    expect(events.filter((e) => e.type === "error")).toHaveLength(1);
  });

  test("a failed result with no preceding error still ends the turn", () => {
    const events = run([init, { type: "result", status: "error", error: { type: "x", message: "invalid model" } }]);
    const err = events.at(-1)!;
    expect(err.type).toBe("error");
    if (err.type === "error") expect(err.failover).toBe("model");
  });

  test("attributes usage to the models gemini says answered", () => {
    const events = run([
      init,
      {
        type: "result",
        status: "success",
        stats: {
          input_tokens: 30,
          output_tokens: 5,
          cached: 10,
          input: 20,
          models: { "gemini-3-flash": { input_tokens: 30, output_tokens: 5, cached: 10, input: 20 } },
        },
      },
    ]);
    const result = events.at(-1)!;
    if (result.type === "result") {
      const usage = (result.metadata as any).model_usage;
      expect(Object.keys(usage)).toEqual(["gemini-3-flash"]);
      expect(usage["gemini-3-flash"]).toMatchObject({ provider: "gemini", inputTokens: 20, cacheReadInputTokens: 10 });
      // Nia publishes no Gemini rate, so no cost is invented.
      expect(usage["gemini-3-flash"].estimatedCostUSD).toBeUndefined();
    }
  });

  test("falls back to the model the run was launched on when stats name none", () => {
    const events = run([{ type: "result", status: "success", stats: {} }], "gemini-3-pro");
    const result = events.at(-1)!;
    if (result.type === "result") {
      expect(Object.keys((result.metadata as any).model_usage)).toEqual(["gemini-3-pro"]);
    }
  });

  test("ignores events it has no use for", () => {
    expect(run([{ type: "tool_result", tool_id: "t1", status: "success", output: "x" }])).toEqual([]);
    expect(run([{ type: "something-new" }])).toEqual([]);
  });
});
