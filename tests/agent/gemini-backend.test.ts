import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  GeminiBackend,
  findSessionFile,
  meaningfulStderr,
  resolveGeminiBin,
  cliSettings,
  geminiCredential,
} from "../../src/agent/backends/gemini";
import { type CliProc, type SpawnFn } from "../../src/agent/backends/cli-process";
import { startMcpEndpoint, stopMcpEndpoint, liveRunCount } from "../../src/agent/mcp-endpoint";
import type { AgentEvent, AgentSessionContext } from "../../src/agent/types";

function fakeProc(lines: string[], exitCode = 0, stderrText = ""): CliProc {
  const stdout = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(lines.join("\n") + "\n"));
      controller.close();
    },
  });
  const stderr = new ReadableStream<Uint8Array>({
    start(controller) {
      if (stderrText) controller.enqueue(new TextEncoder().encode(stderrText));
      controller.close();
    },
  });
  return { stdout, stderr, exited: Promise.resolve(exitCode), kill: () => {} };
}

const CTX: AgentSessionContext = {
  room: "job/x",
  channel: "system",
  systemPrompt: "you are nia",
  cwd: "/tmp",
  resume: false,
  source: { jobName: "x", channel: "system" },
};

async function collect(stream: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const ev of stream) out.push(ev);
  return out;
}

const DONE = [
  JSON.stringify({ type: "init", session_id: "49dd305a-3de5-4b09-b909-fd3a5f84fbbb", model: "gemini-3-pro" }),
  JSON.stringify({ type: "message", role: "assistant", content: "done" }),
  JSON.stringify({ type: "result", status: "success", stats: { input_tokens: 9, cached: 0, input: 9, output_tokens: 3 } }),
];

const home = mkdtempSync(join(tmpdir(), "nia-gemini-test-"));
const savedHome = process.env.NIA_HOME;

beforeAll(async () => {
  process.env.NIA_HOME = home;
  await startMcpEndpoint();
});
afterAll(() => {
  stopMcpEndpoint();
  if (savedHome === undefined) delete process.env.NIA_HOME;
  else process.env.NIA_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("resolveGeminiBin", () => {
  test("resolves to an absolute path that exists, or the bare 'gemini' fallback", () => {
    const bin = resolveGeminiBin();
    expect(bin.length).toBeGreaterThan(0);
    if (bin !== "gemini") expect(existsSync(bin)).toBe(true);
  });
});

describe("cliSettings", () => {
  test("pins the auth lane so an interactive choice cannot redirect a run", () => {
    expect(JSON.parse(cliSettings("oauth-personal")).security.auth.selectedType).toBe("oauth-personal");
  });

  test("reaches nia's tools through the environment, so no token is written to disk", () => {
    const { nia } = JSON.parse(cliSettings("oauth-personal")).mcpServers;
    expect(nia.httpUrl).toBe("$NIA_MCP_URL");
    expect(nia.headers.Authorization).toBe("Bearer $NIA_MCP_TOKEN");
    expect(nia.trust).toBe(true);
  });
});

describe("geminiCredential", () => {
  const env = (vars: Record<string, string>) => (k: string) => vars[k];

  test("uses the key when there is one, because the sign-in lane is shut off", () => {
    const cred = geminiCredential({ gemini_api_key: "ai-key", providers: {} }, env({}));
    expect(cred).toEqual({ authType: "gemini-api-key", billing: "metered", apiKey: "ai-key" });
  });

  test("falls back to the sign-in lane only when there is no key at all", () => {
    const cred = geminiCredential({ gemini_api_key: null, providers: {} }, env({}));
    expect(cred).toEqual({ authType: "oauth-personal", billing: "subscription" });
  });

  test("an explicit pin still wins over the default", () => {
    const cred = geminiCredential({ gemini_api_key: "ai-key", providers: { gemini: { auth: "api_key" } } }, env({}));
    expect(cred).toEqual({ authType: "gemini-api-key", billing: "metered", apiKey: "ai-key" });
  });

  test("falls back to the environment for a pinned key", () => {
    const cred = geminiCredential({ gemini_api_key: null, providers: { gemini: { auth: "api_key" } } }, env({ GEMINI_API_KEY: "from-env" }));
    expect(cred.apiKey).toBe("from-env");
  });

  test("pinning vendor_login is the subscription lane spelled out", () => {
    const cred = geminiCredential({ gemini_api_key: "k", providers: { gemini: { auth: "vendor_login" } } }, env({}));
    expect(cred.authType).toBe("oauth-personal");
  });
});

describe("gemini session lookup", () => {
  const home = mkdtempSync(join(tmpdir(), "geminihome-"));
  const id = "49dd305a-3de5-4b09-b909-fd3a5f84fbbb";
  // Same 8-char filename prefix, a different session: the filename alone is not
  // proof, which is why the id inside the file is checked.
  const twin = "49dd305a-0000-0000-0000-000000000000";

  const legacy = "1f2e3d4c-3de5-4b09-b909-fd3a5f84fbbb";

  beforeAll(() => {
    const chats = join(home, "tmp", "d9229a17", "chats");
    mkdirSync(chats, { recursive: true });
    // Current gemini writes JSONL with a header record on the first line.
    writeFileSync(
      join(chats, "session-2026-09-01T12-11-49dd305a.jsonl"),
      `${JSON.stringify({ sessionId: id, projectHash: "x", kind: "chat" })}\n${JSON.stringify({ $set: {} })}\n`,
    );
    // Older files are a single JSON object.
    writeFileSync(join(chats, "session-2026-02-18T13-46-1f2e3d4c.json"), JSON.stringify({ sessionId: legacy }));
  });
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  test("finds a session through a project directory it cannot predict", () => {
    expect(findSessionFile(id, home)).toContain("49dd305a");
  });

  test("reads the id from a JSONL header record, not just a whole-file object", () => {
    // Verified against a real run: current gemini writes .jsonl, and parsing the
    // whole file throws, which the catch would swallow into "not resumable".
    expect(findSessionFile(id, home)).toEndWith(".jsonl");
    expect(findSessionFile(legacy, home)).toEndWith(".json");
  });

  test("rejects a different session that shares the filename prefix", () => {
    expect(findSessionFile(twin, home)).toBeNull();
  });

  test("an unknown session is not resumable", () => {
    expect(findSessionFile("00000000-3de5-4b09-b909-fd3a5f84fbbb", home)).toBeNull();
  });

  test("a non-uuid session id is rejected without touching the disk", () => {
    expect(findSessionFile("../../etc/passwd", home)).toBeNull();
  });
});

describe("gemini subprocess environment", () => {
  test("a subscription run never inherits an ambient key", async () => {
    // The daemon carries a GEMINI_API_KEY for image generation. Inheriting it
    // would move a subscription run onto metered billing without saying so.
    process.env.GEMINI_API_KEY = "ai-should-not-leak";
    process.env.GOOGLE_API_KEY = "g-should-not-leak";
    let env: Record<string, string> = {};
    const spawnFn: SpawnFn = (_args, opts) => {
      env = opts.env;
      return fakeProc(DONE);
    };
    const credential = () => ({ authType: "oauth-personal" as const, billing: "subscription" as const });
    const session = await new GeminiBackend({ spawnFn, credential }).openSession(CTX);
    await collect(session.send("x"));
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    expect(env.PATH).toBeDefined();
    expect(env.HOME).toBeDefined();
    expect(env.GEMINI_CLI_HOME).toBe(join(home, "gemini"));
    expect(env.NIA_MCP_TOKEN).toBeDefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.GOOGLE_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  test("hands over the key only on the lane that asked for it", async () => {
    let env: Record<string, string> = {};
    let settings = "";
    const spawnFn: SpawnFn = (_args, opts) => {
      env = opts.env;
      settings = readFileSync(join(opts.env.GEMINI_CLI_HOME!, ".gemini", "settings.json"), "utf8");
      return fakeProc(DONE);
    };
    const credential = () => ({ authType: "gemini-api-key" as const, billing: "metered" as const, apiKey: "billed" });
    const session = await new GeminiBackend({ spawnFn, credential }).openSession(CTX);
    await collect(session.send("x"));

    expect(env.GEMINI_API_KEY).toBe("billed");
    expect(JSON.parse(settings).security.auth.selectedType).toBe("gemini-api-key");
  });
});

describe("GeminiSession", () => {
  test("normalizes a run to session → text → result and revokes the token", async () => {
    const before = liveRunCount();
    const spawnFn: SpawnFn = (args) => {
      expect(args).toContain("stream-json");
      expect(args.join(" ")).toContain("--approval-mode yolo");
      // Without this the CLI overrides yolo back to "default" in any folder it
      // does not already trust, and a headless run stalls on approval.
      expect(args).toContain("--skip-trust");
      // The system prompt rides the first prompt; gemini's own --prompt flag
      // carries it rather than GEMINI_SYSTEM_MD, which would replace the CLI's
      // built-in tool instructions wholesale.
      expect(args.at(-1)).toContain("you are nia");
      return fakeProc(DONE);
    };
    const session = await new GeminiBackend({ spawnFn }).openSession(CTX);
    const events = await collect(session.send("do the thing"));

    expect(events.map((e) => e.type)).toEqual(["session", "text", "result"]);
    expect(session.backendSessionId).toBe("49dd305a-3de5-4b09-b909-fd3a5f84fbbb");
    expect(liveRunCount()).toBe(before);
    await session.close();
  });

  test("keeps its settings private and the token out of them", async () => {
    let settingsPath = "";
    let token = "";
    const spawnFn: SpawnFn = (_args, opts) => {
      settingsPath = join(opts.env.GEMINI_CLI_HOME!, ".gemini", "settings.json");
      token = opts.env.NIA_MCP_TOKEN!;
      return fakeProc(DONE);
    };
    const session = await new GeminiBackend({ spawnFn }).openSession(CTX);
    await collect(session.send("x"));
    expect(statSync(settingsPath).mode & 0o777).toBe(0o600);
    expect(readFileSync(settingsPath, "utf8")).not.toContain(token);
  });

  test("a run that failed to start moves on to the next provider when the account is out of credits", async () => {
    const spawnFn: SpawnFn = () => fakeProc([], 1, "[API Error: Your prepayment credits are depleted.]");
    const session = await new GeminiBackend({ spawnFn }).openSession(CTX);
    expect((await collect(session.send("x"))).at(-1)).toMatchObject({ type: "error", failover: "provider" });
  });

  test("passes the configured model through and omits it when unset", async () => {
    let seen: string[] = [];
    const spawnFn: SpawnFn = (args) => {
      seen = args;
      return fakeProc(DONE);
    };
    const withModel = await new GeminiBackend({ spawnFn }).openSession({ ...CTX, model: "gemini-3-pro" });
    await collect(withModel.send("x"));
    expect(seen.join(" ")).toContain("--model gemini-3-pro");

    const bare = await new GeminiBackend({ spawnFn }).openSession({ ...CTX, model: "default" });
    await collect(bare.send("x"));
    expect(seen.join(" ")).not.toContain("--model");
  });

  test("a non-zero exit with no result yields an error event", async () => {
    const spawnFn: SpawnFn = () => fakeProc([], 1, "something broke");
    const session = await new GeminiBackend({ spawnFn }).openSession(CTX);
    const events = await collect(session.send("x"));
    const err = events.at(-1)!;
    expect(err.type).toBe("error");
    if (err.type === "error") expect(err.message).toContain("something broke");
  });

  test("an expired sign-in is reported as provider-down so the chain fails over", async () => {
    const spawnFn: SpawnFn = () => fakeProc([], 1, "Failed to authenticate: credentials have expired");
    const session = await new GeminiBackend({ spawnFn }).openSession(CTX);
    const events = await collect(session.send("x"));
    const err = events.at(-1)!;
    expect(err.type).toBe("error");
    if (err.type === "error") expect(err.failover).toBe("provider");
  });

  test("names the cause of a stall when the CLI wrote one to stderr", async () => {
    // A quota 429 is retried with backoff, so the run looks wedged while the
    // reason sits unread. Verified against a real spending-cap 429.
    const spawnFn: SpawnFn = () => ({
      stdout: new ReadableStream<Uint8Array>({ start() {} }),
      stderr: new ReadableStream<Uint8Array>({
        start: (c) => {
          c.enqueue(new TextEncoder().encode("Attempt 1 failed with status 429. Retrying with backoff..."));
          c.close();
        },
      }),
      exited: new Promise<number>(() => {}),
      kill: () => {},
    });
    const session = await new GeminiBackend({ spawnFn, idleTimeoutMs: 50 }).openSession(CTX);
    const err = (await collect(session.send("x"))).at(-1)!;
    expect(err.type).toBe("error");
    if (err.type === "error") {
      expect(err.message).toContain("no output");
      expect(err.message).toContain("429");
    }
  });

  test("still reports a stall when the killed child never closes its pipe", async () => {
    // The child ignoring kill() is the case the idle timeout exists for, so the
    // diagnosis read must not be able to hang on it.
    const spawnFn: SpawnFn = () => ({
      stdout: new ReadableStream<Uint8Array>({ start() {} }),
      stderr: new ReadableStream<Uint8Array>({ start() {} }), // never closes
      exited: new Promise<number>(() => {}),
      kill: () => {},
    });
    const session = await new GeminiBackend({ spawnFn, idleTimeoutMs: 50 }).openSession(CTX);
    const err = await Promise.race([
      collect(session.send("x")).then((e) => e.at(-1)!),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("hung reading stderr")), 8000)),
    ]);
    expect(err.type).toBe("error");
    if (err.type === "error") expect(err.message).toContain("no output");
  });

  test("kills a gemini that goes silent and reports it as provider-scoped", async () => {
    let killed = false;
    const spawnFn: SpawnFn = () => ({
      stdout: new ReadableStream<Uint8Array>({ start() {} }),
      stderr: new ReadableStream<Uint8Array>({ start: (c) => c.close() }),
      exited: new Promise<number>(() => {}),
      kill: () => {
        killed = true;
      },
    });
    const session = await new GeminiBackend({ spawnFn, idleTimeoutMs: 50 }).openSession(CTX);
    const events = await collect(session.send("x"));

    expect(killed).toBe(true);
    const err = events.at(-1)!;
    expect(err.type).toBe("error");
    if (err.type === "error") {
      expect(err.message).toContain("no output");
      expect(err.failover).toBe("provider");
    }
  });

  test("says so rather than dropping attachments it cannot pass", async () => {
    const file = join(tmpdir(), `gem-att-${Date.now()}.png`);
    writeFileSync(file, "x");
    const spawnFn: SpawnFn = () => fakeProc(DONE);
    const session = await new GeminiBackend({ spawnFn }).openSession(CTX);
    const events = await collect(
      session.send("look", [{ type: "image", data: Buffer.from(""), mimeType: "image/png", sourcePath: file } as never]),
    );
    rmSync(file, { force: true });
    const note = events.find((e) => e.type === "thinking");
    expect(note).toBeDefined();
    if (note?.type === "thinking") expect(note.delta).toContain("attachment");
  });
});

describe("meaningfulStderr", () => {
  test("drops the chatter a healthy run writes", () => {
    expect(meaningfulStderr("Loaded cached credentials.\n\n")).toBe("");
  });

  test("keeps the diagnosis", () => {
    expect(meaningfulStderr("Loaded cached credentials.\nError: quota exceeded")).toBe("Error: quota exceeded");
  });
});
