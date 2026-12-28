import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import type { AgentBackend, AgentSession, AgentSessionContext, AgentEvent } from "../types";
import type { AuthLaneKind, Config } from "../../types/config";
import type { Attachment } from "../../types/attachment";
import type { McpSourceContext } from "../../mcp";
import { GeminiNormalizer } from "./gemini-normalize";
import { mintRun, revokeRun } from "../mcp-endpoint";
import { scopeOf, parseFailure } from "../failure";
import { ignore } from "../../utils/errors";
import { truncate } from "../../utils/format-activity";
import { getConfig } from "../../utils/config";
import { getNiaHome } from "../../utils/paths";
import {
  drainStderr,
  idleAfter,
  IDLE,
  meaningfulStderr as filterStderr,
  readLines,
  resolveCliBin,
  subprocessEnv,
  type CliProc,
  type SpawnFn,
} from "./cli-process";

export function resolveGeminiBin(): string {
  return resolveCliBin("gemini", "GEMINI_PATH");
}

/** `GEMINI_CLI_HOME` for nia's runs: its own settings and sessions, apart from
 *  the ones the user has in ~/.gemini. */
function cliHome(): string {
  return join(getNiaHome(), "gemini");
}

function geminiHome(): string {
  return join(cliHome(), ".gemini");
}

/** Where the CLI caches the "Sign in with Google" credential, written when the
 *  user signs in themselves. */
export function geminiOauthPath(): string {
  return join(homedir(), ".gemini", "oauth_creds.json");
}

/**
 * The session id a chat file records, or null.
 *
 * Current gemini writes JSONL whose first line is a header record; older files
 * are a single JSON object. Both carry `sessionId`, so try the header line
 * first and fall back to the whole file.
 */
function recordedSessionId(raw: string): string | null {
  const firstLine = raw.slice(0, raw.indexOf("\n") + 1 || undefined);
  for (const candidate of [firstLine, raw]) {
    try {
      const parsed = JSON.parse(candidate) as { sessionId?: unknown };
      if (typeof parsed.sessionId === "string") return parsed.sessionId;
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Gemini names a chat file `session-<timestamp>-<first 8 of the session id>`
 * and stores it under a project directory whose name comes from its own
 * registry — sometimes a sha256, sometimes a friendly name. Rather than
 * reproduce that scheme, narrow by the filename and confirm against the id the
 * file itself records.
 */
export function findSessionFile(sessionId: string, home: string = geminiHome()): string | null {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(sessionId)) return null;
  const prefix = sessionId.slice(0, 8).toLowerCase();
  let projects: string[];
  try {
    projects = readdirSync(join(home, "tmp"));
  } catch {
    return null;
  }
  for (const project of projects) {
    const chats = join(home, "tmp", project, "chats");
    let files: string[];
    try {
      files = readdirSync(chats);
    } catch {
      continue;
    }
    for (const file of files) {
      if (!file.startsWith("session-") || !file.toLowerCase().includes(prefix)) continue;
      const path = join(chats, file);
      try {
        if (recordedSessionId(readFileSync(path, "utf8")) === sessionId) return path;
      } catch {
        continue;
      }
    }
  }
  return null;
}

/** Chatter a healthy run writes to stderr. A stack frame is never the
 *  diagnosis, and gemini prints hundreds of them around a retried API error. */
const STDERR_NOISE = [
  /^\s*$/,
  /^at\s/,
  /^\[STARTUP\]/,
  /^loaded cached credentials/i,
  /^data collection is disabled/i,
  /^\[?\d{4}-\d{2}-\d{2}T[\d:.]+Z?\]?\s*$/,
];

export function meaningfulStderr(text: string): string {
  return filterStderr(text, STDERR_NOISE);
}

/** The auth type Gemini persists in settings. Nia pins it per run rather than
 *  inheriting whatever was last chosen interactively: leaving it unset is how a
 *  subscription run silently becomes a metered one. */
export type GeminiAuthType = "oauth-personal" | "gemini-api-key";

export interface GeminiCredential {
  authType: GeminiAuthType;
  /** Only set on the metered lane, and only then does it reach the subprocess. */
  apiKey?: string;
  billing: "subscription" | "metered";
}

/**
 * Which lane a run takes.
 *
 * The API key leads because Google shut the cached-sign-in lane off for every
 * individual tier on 18 June 2026: a `vendor_login` run now fails with
 * `UNSUPPORTED_CLIENT` and a pointer at Antigravity. The lane is kept because an
 * organisation account with a Code Assist licence is a different tier, but
 * defaulting to it would mean `fallback_models: [gemini]` never works. Pinning
 * still wins either way.
 */
export function geminiCredential(
  config: Pick<Config, "gemini_api_key" | "providers">,
  env: (key: string) => string | undefined = (k) => process.env[k],
): GeminiCredential {
  const pin: AuthLaneKind | undefined = config.providers?.gemini?.auth;
  const key = (config.gemini_api_key ?? env("GEMINI_API_KEY") ?? "").trim();
  if (pin === "vendor_login") return { authType: "oauth-personal", billing: "subscription" };
  if (pin === "api_key" || key) {
    return { authType: "gemini-api-key", billing: "metered", ...(key ? { apiKey: key } : {}) };
  }
  return { authType: "oauth-personal", billing: "subscription" };
}

/**
 * Nia's Gemini settings: the auth lane, and the way to its own tools. The CLI
 * expands `$NAME` in settings, so the per-run endpoint and token stay in the
 * environment and concurrent runs can share this file.
 *
 * System settings cannot carry this: the CLI ignores that file unless root
 * owns it.
 */
export function cliSettings(authType: GeminiAuthType): string {
  return JSON.stringify({
    security: { auth: { selectedType: authType } },
    mcpServers: {
      nia: {
        httpUrl: "$NIA_MCP_URL",
        headers: { Authorization: "Bearer $NIA_MCP_TOKEN" },
        trust: true,
      },
    },
  });
}

function prepareCliHome(authType: GeminiAuthType): void {
  const dir = geminiHome();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = join(dir, `.settings.${process.pid}.${Date.now()}.tmp`);
  writeFileSync(tmp, cliSettings(authType), { mode: 0o600 });
  renameSync(tmp, join(dir, "settings.json"));

  const signIn = join(dir, "oauth_creds.json");
  if (authType === "oauth-personal" && existsSync(geminiOauthPath()) && !existsSync(signIn)) {
    symlinkSync(geminiOauthPath(), signIn);
  }
}

function defaultSpawn(args: string[], opts: { cwd: string; env: Record<string, string> }): CliProc {
  const proc = Bun.spawn([resolveGeminiBin(), ...args], {
    cwd: opts.cwd,
    env: opts.env,
    // `--prompt` is appended to stdin when stdin has anything, so an inherited
    // descriptor would become part of the prompt.
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    stdout: proc.stdout as ReadableStream<Uint8Array>,
    stderr: proc.stderr as ReadableStream<Uint8Array>,
    exited: proc.exited,
    kill: () => proc.kill(),
  };
}

/** A gemini that emits nothing for this long is wedged, not working. */
const DEFAULT_IDLE_TIMEOUT_MS = 10 * 60 * 1000;

export class GeminiBackend implements AgentBackend {
  readonly name = "gemini" as const;
  private spawnFn: SpawnFn;
  private idleTimeoutMs: number;
  private credential: () => GeminiCredential;

  constructor(deps?: { spawnFn?: SpawnFn; idleTimeoutMs?: number; credential?: () => GeminiCredential }) {
    this.spawnFn = deps?.spawnFn ?? defaultSpawn;
    this.idleTimeoutMs = deps?.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
    // Read per send, not per construction: the registry memoizes backends, and a
    // lane frozen at first use would outlive the config that chose it.
    this.credential = deps?.credential ?? (() => geminiCredential(getConfig()));
  }

  async openSession(ctx: AgentSessionContext): Promise<AgentSession> {
    return new GeminiSession(ctx, this.spawnFn, this.idleTimeoutMs, this.credential);
  }

  async canResume(backendSessionId: string, _cwd: string): Promise<boolean> {
    return findSessionFile(backendSessionId) !== null;
  }
}

class GeminiSession implements AgentSession {
  private _sessionId: string | null;
  private aborted: string | null = null;
  private proc: CliProc | null = null;
  private idledOut = false;

  constructor(
    private ctx: AgentSessionContext,
    private spawnFn: SpawnFn,
    private idleTimeoutMs: number,
    private credential: () => GeminiCredential,
  ) {
    this._sessionId = typeof ctx.resume === "string" ? ctx.resume : null;
  }

  get backendSessionId(): string | null {
    return this._sessionId;
  }

  async *send(text: string, attachments?: Attachment[]): AsyncIterable<AgentEvent> {
    const source: McpSourceContext = this.ctx.source ?? { channel: this.ctx.channel, room: this.ctx.room };
    const { url, token } = await mintRun(source);

    // Resuming carries the system prompt with the session, so re-sending it
    // would stack a second copy on every turn.
    const resumable = this._sessionId && findSessionFile(this._sessionId);
    const prompt = resumable ? text : `${this.ctx.systemPrompt}\n\n---\n\n${text}`;

    // A minted token is a live bearer credential into Nia's tools, so it is
    // revoked even when the run never starts.
    let credential: GeminiCredential;
    try {
      credential = this.credential();
      prepareCliHome(credential.authType);
    } catch (err) {
      revokeRun(token);
      throw err;
    }

    // --skip-trust is not optional alongside yolo: an untrusted folder silently
    // downgrades the approval mode back to "default", and a headless run cannot
    // answer a prompt for approval.
    const args = ["--output-format", "stream-json", "--approval-mode", "yolo", "--skip-trust"];
    if (resumable) args.push("--resume", this._sessionId!);
    if (this.ctx.model && this.ctx.model !== "default") args.push("--model", this.ctx.model);
    args.push("--prompt", prompt);

    // gemini has no attachment flag, so every attachment is reported rather
    // than dropped without a word.
    if (attachments?.length) {
      yield {
        type: "thinking",
        delta: `${attachments.length} attachment(s) were not sent — gemini takes no attachment flag`,
      };
    }

    // GEMINI_ is deliberately not an allowed prefix: the daemon carries a
    // GEMINI_API_KEY for image generation, and inheriting it would move a
    // subscription run onto metered billing without saying so. The key reaches
    // the subprocess only when the metered lane was asked for by name.
    const proc = this.spawnFn(args, {
      cwd: this.ctx.cwd,
      env: subprocessEnv({
        GEMINI_CLI_HOME: cliHome(),
        NIA_MCP_URL: url,
        NIA_MCP_TOKEN: token,
        ...(credential.apiKey ? { GEMINI_API_KEY: credential.apiKey } : {}),
      }),
    });
    this.proc = proc;

    // Started now, not after exit: an undrained pipe blocks the child.
    const stderr = drainStderr(proc.stderr);

    const normalizer = new GeminiNormalizer(this.ctx.model);
    const stdout = proc.stdout.getReader();
    const lines = readLines(stdout)[Symbol.asyncIterator]();
    let sawTerminal = false;
    try {
      while (true) {
        // Race the read rather than trusting kill() to close the pipe — a child
        // that ignores the signal would otherwise hang the run forever.
        const idle = idleAfter(this.idleTimeoutMs);
        const next = await Promise.race([lines.next(), idle.promise]);
        idle.cancel();
        if (next === IDLE) {
          this.idledOut = true;
          proc.kill();
          break;
        }
        if (next.done) break;

        if (this.aborted) throw new Error(this.aborted);
        const trimmed = next.value.trim();
        if (!trimmed) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          continue;
        }
        for (const ev of normalizer.consume(parsed)) {
          if (ev.type === "session" || ev.type === "result") {
            this._sessionId = ev.backendSessionId || this._sessionId;
          }
          if (ev.type === "result" || ev.type === "error") sawTerminal = true;
          yield ev;
        }
      }
      if (this.idledOut) {
        // A silent stall usually is not silent: an upstream 429 is retried with
        // backoff, and the cause sits in stderr while the run looks wedged.
        // Reporting the timeout alone throws away the only diagnosis there is.
        const cause = truncate(meaningfulStderr(stderr.soFar()), 400);
        const stalled = `gemini produced no output for ${Math.round(this.idleTimeoutMs / 1000)}s`;
        yield {
          type: "error",
          message: cause ? `${stalled}: ${cause}` : stalled,
          retryable: false,
          failover: "provider",
        };
        return;
      }
      const exit = await proc.exited;
      if (this.aborted) throw new Error(this.aborted);
      if (exit !== 0 && !sawTerminal) {
        const text = meaningfulStderr(await stderr.done);
        yield {
          type: "error",
          message: text || `gemini exited ${exit} without reporting a cause`,
          retryable: false,
          failover: scopeOf(parseFailure(text), "provider"),
        };
      }
    } finally {
      await ignore(stdout.cancel(), "cancel gemini stdout reader");
      revokeRun(token);
      this.proc = null;
    }
  }

  abort(reason: string): void {
    this.aborted = reason;
    this.proc?.kill();
  }

  async close(): Promise<void> {
    // A `--prompt` run is one-shot; nothing persistent to tear down.
  }
}

/** Whether a gemini backend can run on this host at all. */
export function geminiAvailable(): boolean {
  return existsSync(resolveGeminiBin());
}
