import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { binCandidates, meaningfulStderr, subprocessEnv } from "../../src/agent/backends/cli-process";

describe("binCandidates", () => {
  const home = mkdtempSync(join(tmpdir(), "clihome-"));
  mkdirSync(join(home, ".nvm", "versions", "node", "v20.11.0"), { recursive: true });
  mkdirSync(join(home, ".local", "share", "fnm", "node-versions", "v24.10.0"), { recursive: true });

  test("looks where a version manager actually puts global installs", () => {
    const found = binCandidates("gemini", home, "/opt/bun/bin");
    // fnm keeps them under <version>/installation/bin, not <version>/bin —
    // searching nvm's layout alone finds nothing on an fnm machine.
    expect(found).toContain(join(home, ".local", "share", "fnm", "node-versions", "v24.10.0", "installation", "bin", "gemini"));
    expect(found).toContain(join(home, ".nvm", "versions", "node", "v20.11.0", "bin", "gemini"));
  });

  test("checks the version manager's own 'current' alias without scanning", () => {
    const found = binCandidates("gemini", home, "/opt/bun/bin");
    expect(found).toContain(join(home, ".local", "share", "fnm", "aliases", "default", "bin", "gemini"));
  });

  test("an explicit override outranks everything", () => {
    expect(binCandidates("gemini", home, "/opt/bun/bin", "/custom/gemini")[0]).toBe("/custom/gemini");
  });

  test("covers homebrew and the runtime's own bin", () => {
    const found = binCandidates("codex", home, "/opt/bun/bin");
    expect(found).toContain("/opt/homebrew/bin/codex");
    expect(found).toContain("/opt/bun/bin/codex");
  });

  test("survives a home with no version manager at all", () => {
    const bare = mkdtempSync(join(tmpdir(), "barehome-"));
    expect(binCandidates("gemini", bare, "/opt/bun/bin").length).toBeGreaterThan(0);
    rmSync(bare, { recursive: true, force: true });
  });
});

describe("subprocessEnv", () => {
  test("passes the allowlist and drops everything else", () => {
    process.env.SOME_SECRET = "nope";
    const env = subprocessEnv({});
    delete process.env.SOME_SECRET;
    expect(env.PATH).toBeDefined();
    expect(env.SOME_SECRET).toBeUndefined();
  });

  test("a prefix widens the allowlist only for the CLI that asked", () => {
    process.env.CODEX_HOME = "/tmp/codex";
    const widened = subprocessEnv({}, ["CODEX_"]);
    const narrow = subprocessEnv({});
    delete process.env.CODEX_HOME;
    expect(widened.CODEX_HOME).toBe("/tmp/codex");
    expect(narrow.CODEX_HOME).toBeUndefined();
  });

  test("explicit values win over the inherited environment", () => {
    process.env.TZ = "UTC";
    expect(subprocessEnv({ TZ: "Asia/Calcutta" }).TZ).toBe("Asia/Calcutta");
  });
});

describe("meaningfulStderr", () => {
  test("keeps a diagnosis and drops the noise it was given", () => {
    expect(meaningfulStderr("chatter\nreal problem", [/^chatter$/])).toBe("real problem");
  });
});
