import { describe, expect, test } from "bun:test";
import {
  consultClaude,
  type MessagesApi,
} from "../../src/channels/phone/consult";

function fakeApi(content: unknown[]) {
  const requests: any[] = [];
  const api = {
    messages: {
      create: async (request: any) => {
        requests.push(request);
        return { content };
      },
    },
  } as unknown as MessagesApi;
  return { api, requests };
}

describe("consultClaude", () => {
  test("speaks the answer when a thinking block comes first", async () => {
    const { api } = fakeApi([
      { type: "thinking", thinking: "", signature: "s" },
      { type: "text", text: " Your flight is at nine. " },
    ]);
    expect(await consultClaude("When is my flight?", "Aman", api)).toBe(
      "Your flight is at nine.",
    );
  });

  test("leaves room for thinking and keeps it short", async () => {
    const { api, requests } = fakeApi([{ type: "text", text: "ok" }]);
    await consultClaude("hi", "Aman", api);
    expect(requests[0].output_config).toEqual({ effort: "low" });
    expect(requests[0].max_tokens).toBeGreaterThanOrEqual(1424);
  });

  test("says so when there is no answer", async () => {
    const { api } = fakeApi([
      { type: "thinking", thinking: "", signature: "s" },
    ]);
    expect(await consultClaude("hi", "Aman", api)).toBe("(no answer)");
  });
});
