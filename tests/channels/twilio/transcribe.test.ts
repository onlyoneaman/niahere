import { afterEach, expect, mock, test } from "bun:test";
import { transcribeAudio } from "../../../src/channels/twilio/transcribe";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("sends the voice note with its expected language", async () => {
  let form: FormData | undefined;
  globalThis.fetch = mock(async (_url: string, init: RequestInit) => {
    form = init.body as FormData;
    return Response.json({ text: " hello " });
  }) as unknown as typeof fetch;

  const text = await transcribeAudio({
    apiKey: "k",
    data: Buffer.from("x"),
    mime: "audio/ogg",
    language: "en",
  });

  expect(text).toBe("hello");
  expect(form?.get("model")).toBe("gpt-transcribe");
  expect(form?.getAll("languages[]")).toEqual(["en"]);
  expect(form?.has("language")).toBe(false);
});
