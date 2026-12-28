import { existsSync, readdirSync } from "fs";
import { homedir } from "os";
import { join, dirname } from "path";
import type { Attachment } from "../../types/attachment";

/** Shared plumbing for the out-of-process CLI backends (codex, gemini). Each
 *  adapter keeps its own argv, event vocabulary and stderr noise; the process
 *  mechanics are the same for both. */

/** Minimal spawned-process surface, injectable so a session is unit-testable. */
export interface CliProc {
  stdout: ReadableStream<Uint8Array>;
  stderr: ReadableStream<Uint8Array>;
  exited: Promise<number>;
  kill(): void;
}
export type SpawnFn = (args: string[], opts: { cwd: string; env: Record<string, string> }) => CliProc;

/** Version-manager layouts whose per-version bin directories hold global installs. */
const VERSIONED_ROOTS = [
  { root: [".nvm", "versions", "node"], bin: ["bin"] },
  { root: [".local", "share", "fnm", "node-versions"], bin: ["installation", "bin"] },
];

/**
 * Everywhere a CLI could be, best first. Pure, so the ordering is testable
 * without an install: the daemon runs under launchd with a minimal PATH
 * (`/usr/bin:/bin:...`) that excludes every one of these, so a bare spawn would
 * fail and PATH is only the last resort.
 */
export function binCandidates(name: string, home: string, execDir: string, override?: string): string[] {
  const candidates: string[] = [];
  if (override) candidates.push(override);
  candidates.push(join(execDir, name)); // sibling of bun/node
  candidates.push(`/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`);
  // The alias a version manager points at "current" resolves without a scan,
  // and is the one a global `npm i -g` just wrote to.
  candidates.push(join(home, ".local", "share", "fnm", "aliases", "default", "bin", name));
  for (const { root, bin } of VERSIONED_ROOTS) {
    const dir = join(home, ...root);
    try {
      for (const version of readdirSync(dir)) candidates.push(join(dir, version, ...bin, name));
    } catch {
      /* this manager is not installed */
    }
  }
  candidates.push(join(home, ".bun", "bin", name));
  return candidates;
}

/** Resolve a CLI's absolute path, cached per binary after first resolution. */
const cachedBins = new Map<string, string>();
export function resolveCliBin(name: string, envOverride?: string): string {
  const cached = cachedBins.get(name);
  if (cached) return cached;
  const override = envOverride ? process.env[envOverride] : undefined;
  const found = binCandidates(name, homedir(), dirname(process.execPath), override).find((p) => existsSync(p)) ?? name;
  cachedBins.set(name, found);
  return found;
}

// An allowlist, so a newly-added secret is excluded by default rather than
// leaking to a third-party subprocess. Both CLIs authenticate from their own
// on-disk login, so neither needs a credential of ours.
const ENV_ALLOW = new Set([
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TERM",
  "TMPDIR",
  "TZ",
  "LANG",
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "XDG_DATA_HOME",
]);

/**
 * The environment for a spawned CLI: the allowlist, plus whatever the adapter
 * passes explicitly. `allowPrefixes` widens it for a CLI's own namespace — pass
 * a prefix only when every variable under it is safe to forward, since that is
 * how an API key ends up billing a subscription run.
 */
export function subprocessEnv(extra: Record<string, string>, allowPrefixes: readonly string[] = []): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v == null) continue;
    if (ENV_ALLOW.has(k) || k.startsWith("LC_") || allowPrefixes.some((p) => k.startsWith(p))) env[k] = v;
  }
  return { ...env, ...extra };
}

/** Takes the reader rather than the stream so the caller can cancel a read that
 *  would otherwise never resolve. */
export async function* readLines(reader: ReadableStreamDefaultReader<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      yield buf.slice(0, idx);
      buf = buf.slice(idx + 1);
    }
  }
  if (buf.trim()) yield buf;
}

export const IDLE = Symbol("idle");

/** A cancellable deadline, used to race a read that may never resolve. */
export function idleAfter(ms: number): { promise: Promise<typeof IDLE>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout>;
  const promise = new Promise<typeof IDLE>((resolve) => {
    timer = setTimeout(() => resolve(IDLE), ms);
  });
  return { promise, cancel: () => clearTimeout(timer) };
}

const STDERR_CAP = 16_000;

export interface StderrDrain {
  /** Resolves at EOF. Only safe to await once the process has exited. */
  done: Promise<string>;
  /** What has arrived so far. A stalled run is diagnosed from this: its child is
   *  still alive, so `done` would not resolve, and the cause is already here. */
  soFar: () => string;
}

/**
 * Consume stderr to EOF, keeping only the tail. Must run alongside the process:
 * an undrained pipe blocks the child once its buffer fills.
 */
export function drainStderr(stream: ReadableStream<Uint8Array>): StderrDrain {
  let out = "";
  const done = (async () => {
    const decoder = new TextDecoder();
    const reader = stream.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
      // Keeping the tail cuts mid-line, and that fragment is the first thing a
      // reader would see, so drop it rather than report half a stack frame.
      if (out.length > STDERR_CAP) out = out.slice(-STDERR_CAP).replace(/^[^\n]*\n/, "");
    }
    return out;
  })().catch(() => out);
  return { done, soFar: () => out };
}

/** Drop the CLI's progress chatter, keep the diagnosis. Empty means it said
 *  nothing useful — reporting chatter as the cause is how "Reading additional
 *  input from stdin..." became the recorded error for every failed job. */
export function meaningfulStderr(text: string, noise: readonly RegExp[]): string {
  return text
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() && !noise.some((p) => p.test(l.trim())))
    .join("\n")
    .trim();
}

/**
 * Both CLIs take attachments as paths, not bytes. Channels that cache their
 * uploads to disk (Slack, Telegram) give us one; anything held only in memory
 * cannot be passed without materializing it, so it is reported rather than
 * dropped.
 */
export function attachmentPaths(attachments?: Attachment[]): { paths: string[]; skipped: number } {
  const paths: string[] = [];
  let skipped = 0;
  for (const a of attachments ?? []) {
    if (a.sourcePath && existsSync(a.sourcePath)) paths.push(a.sourcePath);
    else skipped++;
  }
  return { paths, skipped };
}
