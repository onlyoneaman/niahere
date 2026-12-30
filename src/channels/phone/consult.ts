/**
 * `consult_claude` — single-shot escape hatch from the realtime voice model
 * into Claude for memory-aware or reasoning-heavy questions. Voice agents
 * use this when a turn exceeds the seeded context.
 *
 * Heavyweight (multi-second latency) by design — keep usage selective.
 */
import Anthropic from "@anthropic-ai/sdk";
import { errMsg } from "../../utils/errors";
import { loadIdentity } from "../../chat/identity";
import { log } from "../../utils/log";

export type MessagesApi = Pick<Anthropic, "messages">;

let _anthropic: Anthropic | null = null;
function client(): Anthropic {
  if (!_anthropic) _anthropic = new Anthropic();
  return _anthropic;
}

export async function consultClaude(
  question: string,
  callerLabel: string,
  api?: MessagesApi,
): Promise<string> {
  const identity = loadIdentity();
  const system = [
    identity,
    "You are answering a one-shot question from Nia's voice loop during an active phone call.",
    `Caller: ${callerLabel}.`,
    "Answer in under 60 words, conversational, no markdown. The voice model will speak your answer verbatim.",
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const resp = await (api ?? client()).messages.create({
      model: "claude-sonnet-5-6",
      // Thinking counts toward this limit and cannot be turned off on this model.
      max_tokens: 1500,
      output_config: { effort: "low" },
      system,
      messages: [{ role: "user", content: question }],
    });
    const text = resp.content
      .find((block) => block.type === "text")
      ?.text.trim();
    return text || "(no answer)";
  } catch (err) {
    log.error({ err }, "phone: consult_claude failed");
    return `error consulting Claude: ${errMsg(err)}`;
  }
}
