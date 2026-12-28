import type { AgentEvent, Normalizer } from "../types";
import { truncate } from "../../utils/format-activity";
import { scopeOf, parseFailure } from "../failure";

/**
 * Pure reducer: `gemini --output-format stream-json` JSONL events → normalized
 * `AgentEvent`s. No I/O — the session that drives it owns process lifecycle.
 *
 * Unlike codex, Gemini streams: an assistant message arrives as many
 * `delta: true` chunks, so text is emitted as it lands and accumulated for the
 * final result. Its `error` events carry a `severity`, so a warning does not
 * have to be guessed apart from a failure the way the codex stream requires.
 *
 * Nia reports no cost estimate here. `pricing.ts` publishes rates only for the
 * models it has verified, and a model with no rate stays unpriced.
 */
export class GeminiNormalizer implements Normalizer {
  constructor(private readonly configuredModel?: string) {}

  private sessionId = "";
  private model = "";
  private text = "";
  /** A tool call ends the message in front of it, so the next chunk starts a
   *  new one instead of concatenating across the call. */
  private messageClosed = false;
  private failed = false;

  get backendSessionId(): string {
    return this.sessionId;
  }

  consume(message: unknown): AgentEvent[] {
    const e = message as Record<string, any>;
    switch (e.type) {
      case "init":
        this.sessionId = typeof e.session_id === "string" ? e.session_id : "";
        if (typeof e.model === "string") this.model = e.model;
        return this.sessionId ? [{ type: "session", backendSessionId: this.sessionId }] : [];

      case "message": {
        if (e.role !== "assistant" || typeof e.content !== "string" || !e.content) return [];
        if (e.delta === true && !this.messageClosed) this.text += e.content;
        else this.text = e.content;
        this.messageClosed = false;
        return [{ type: "text", delta: e.content }];
      }

      case "tool_use": {
        this.messageClosed = true;
        const name = typeof e.tool_name === "string" && e.tool_name ? e.tool_name : "tool";
        const params = e.parameters && typeof e.parameters === "object" ? JSON.stringify(e.parameters) : "";
        return [{ type: "tool", name, ...(params ? { summary: truncate(params, 70) } : {}) }];
      }

      case "tool_result":
        // Nia's vocabulary has no event for a tool's output; the activity line
        // was already emitted when the call started.
        return [];

      case "error":
        // `severity` is the CLI's own judgement. A warning is not the end of the
        // turn, and reporting it as one would fail runs that went on to succeed.
        if (e.severity !== "error") return [];
        return this.fail(typeof e.message === "string" ? e.message : "");

      case "result": {
        if (e.status === "error") return this.fail(typeof e.error?.message === "string" ? e.error.message : "");
        const stats = (e.stats ?? {}) as Record<string, any>;
        // `input_tokens` is the whole prompt; `cached` and `input` are its
        // breakdown, so the uncached half is read rather than subtracted.
        const cacheRead = num(stats.cached);
        const input = "input" in stats ? num(stats.input) : Math.max(0, num(stats.input_tokens) - cacheRead);
        const output = num(stats.output_tokens);
        return [
          {
            type: "result",
            text: this.text,
            usage: { tokens: { input, output } },
            backendSessionId: this.sessionId,
            metadata: { model_usage: this.modelUsage(stats, input, output, cacheRead) },
          },
        ];
      }

      default:
        return [];
    }
  }

  /** Gemini reports its own per-model breakdown, so the turn is attributable
   *  even when routing sent it somewhere other than the configured model. */
  private modelUsage(stats: Record<string, any>, input: number, output: number, cacheRead: number) {
    const models = stats.models && typeof stats.models === "object" ? (stats.models as Record<string, any>) : null;
    const entries = models ? Object.entries(models) : [];
    if (entries.length === 0) {
      return {
        [this.model || this.configuredModel || "default"]: {
          provider: "gemini",
          inputTokens: input,
          outputTokens: output,
          cacheReadInputTokens: cacheRead,
          cacheCreationInputTokens: 0,
        },
      };
    }
    return Object.fromEntries(
      entries.map(([name, m]) => [
        name,
        {
          provider: "gemini",
          inputTokens: "input" in m ? num(m.input) : Math.max(0, num(m.input_tokens) - num(m.cached)),
          outputTokens: num(m.output_tokens),
          cacheReadInputTokens: num(m.cached),
          cacheCreationInputTokens: 0,
        },
      ]),
    );
  }

  /** A failure can arrive as an `error` event and again on `result`; only the
   *  first ends the turn. */
  private fail(raw: string): AgentEvent[] {
    if (this.failed) return [];
    this.failed = true;
    const failure = parseFailure(raw);
    return [{ type: "error", message: failure.message, retryable: false, failover: scopeOf(failure) }];
  }
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
