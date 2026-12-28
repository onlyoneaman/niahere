import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { mkdirSync, readFileSync, statSync, writeFileSync, rmSync } from "fs";
import { loadConfig, readRawConfig, resetConfig, updateRawConfig } from "../../src/utils/config";

const TEST_DIR = "/tmp/test-nia-config";

beforeEach(() => {
  mkdirSync(TEST_DIR, { recursive: true });
  process.env.NIA_HOME = TEST_DIR;
  resetConfig();
});

afterEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
  delete process.env.NIA_HOME;
  resetConfig();
});

describe("loadConfig", () => {
  test("loads valid config from config.yaml", () => {
    writeFileSync(
      `${TEST_DIR}/config.yaml`,
      `model: gpt-5.3-codex-spark\nactive_hours:\n  start: "09:00"\n  end: "22:00"\n`,
    );
    const config = loadConfig();
    expect(config.model).toBe("codex/gpt-5.3-codex-spark");
    expect(config.activeHours.start).toBe("09:00");
    expect(config.activeHours.end).toBe("22:00");
  });

  test("returns defaults when no config file exists", () => {
    const config = loadConfig();
    expect(config.model).toBe("default");
    expect(config.activeHours.start).toBe("00:00");
    expect(config.activeHours.end).toBe("23:59");
    expect(config.timezone).toBeTruthy();
  });

  test("loads valid timezone", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `timezone: America/New_York\n`);
    const config = loadConfig();
    expect(config.timezone).toBe("America/New_York");
  });

  test("falls back to system timezone on invalid timezone", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `timezone: Not/A/Timezone\n`);
    const config = loadConfig();
    expect(config.timezone).not.toBe("Not/A/Timezone");
    expect(config.timezone).toBeTruthy();
  });

  test("falls back on invalid YAML", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `{{{invalid yaml`);
    const config = loadConfig();
    expect(config.model).toBe("default");
  });

  test("falls back on invalid active_hours format", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `active_hours:\n  start: "9am"\n  end: "10pm"\n`);
    const config = loadConfig();
    expect(config.activeHours.start).toBe("00:00");
    expect(config.activeHours.end).toBe("23:59");
  });

  test("parses nested channels.telegram.open", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `channels:\n  telegram:\n    open: true\n`);
    const config = loadConfig();
    expect(config.channels.telegram.open).toBe(true);
  });

  test("channels.telegram.open defaults to false", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `model: default\n`);
    const config = loadConfig();
    expect(config.channels.telegram.open).toBe(false);
  });

  test("channel enabled flags default to true", () => {
    const config = loadConfig();
    expect(config.channels.telegram.enabled).toBe(true);
    expect(config.channels.slack.enabled).toBe(true);
  });

  test("parses channel enabled flags", () => {
    writeFileSync(
      `${TEST_DIR}/config.yaml`,
      ["channels:", "  telegram:", "    enabled: false", "  slack:", "    enabled: false"].join("\n"),
    );
    const config = loadConfig();
    expect(config.channels.telegram.enabled).toBe(false);
    expect(config.channels.slack.enabled).toBe(false);
  });

  test("nested channels format loads correctly", () => {
    writeFileSync(
      `${TEST_DIR}/config.yaml`,
      [
        "channels:",
        "  enabled: false",
        "  default: slack",
        "  telegram:",
        "    bot_token: test-token",
        "    chat_id: 12345",
        "  slack:",
        "    bot_token: xoxb-test",
        "    app_token: xapp-test",
        "",
      ].join("\n"),
    );
    const config = loadConfig();
    expect(config.channels.enabled).toBe(false);
    expect(config.channels.default).toBe("slack");
    expect(config.channels.telegram.bot_token).toBe("test-token");
    expect(config.channels.telegram.chat_id).toBe(12345);
    expect(config.channels.slack.bot_token).toBe("xoxb-test");
    expect(config.channels.slack.app_token).toBe("xapp-test");
  });

  test("env var overrides database_url", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `database_url: postgres://config\n`);
    process.env.DATABASE_URL = "postgres://env";
    const config = loadConfig();
    expect(config.database_url).toBe("postgres://env");
    delete process.env.DATABASE_URL;
  });

  test("fallback_models defaults to empty", () => {
    expect(loadConfig().fallback_models).toEqual([]);
  });

  test("parses fallback_models in order", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `fallback_models:\n  - gpt-5.6-sol\n  - sonnet\n`);
    expect(loadConfig().fallback_models).toEqual(["codex/gpt-5.6-sol", "claude/sonnet"]);
  });

  test("drops blank and non-string fallback_models entries", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `fallback_models:\n  - gpt-5.6-sol\n  - ""\n  - 7\n`);
    expect(loadConfig().fallback_models).toEqual(["codex/gpt-5.6-sol"]);
  });

  test("session finalization defaults to enabled", () => {
    const config = loadConfig();
    expect(config.sessionFinalization.enabled).toBe(true);
    expect(config.sessionFinalization.memoryConsolidation).toBe(true);
    expect(config.sessionFinalization.summaries).toBe(true);
  });

  test("parses session finalization switches", () => {
    writeFileSync(
      `${TEST_DIR}/config.yaml`,
      ["session_finalization:", "  enabled: true", "  memory_consolidation: false", "  summaries: false"].join("\n"),
    );
    const config = loadConfig();
    expect(config.sessionFinalization.enabled).toBe(true);
    expect(config.sessionFinalization.memoryConsolidation).toBe(false);
    expect(config.sessionFinalization.summaries).toBe(false);
  });

  test("parses slack watch channels", () => {
    writeFileSync(
      `${TEST_DIR}/config.yaml`,
      [
        "channels:",
        "  slack:",
        "    bot_token: xoxb-test",
        "    watch:",
        "      C123#test-channel:",
        "        behavior: Monitor things",
        "        enabled: true",
        "      C456#other:",
        "        behavior: Watch stuff",
        "        enabled: false",
      ].join("\n"),
    );
    const config = loadConfig();
    expect(config.channels.slack.watch).not.toBeNull();
    const watch = config.channels.slack.watch!;
    expect(watch["C123#test-channel"].behavior).toBe("Monitor things");
    expect(watch["C123#test-channel"].enabled).toBe(true);
    expect(watch["C456#other"].enabled).toBe(false);
  });

  test("watch channel enabled defaults to true", () => {
    writeFileSync(
      `${TEST_DIR}/config.yaml`,
      ["channels:", "  slack:", "    watch:", "      test-ch:", "        behavior: Do stuff"].join("\n"),
    );
    const config = loadConfig();
    expect(config.channels.slack.watch!["test-ch"].enabled).toBe(true);
  });

  test("watch is null when not configured", () => {
    writeFileSync(`${TEST_DIR}/config.yaml`, `channels:\n  slack:\n    bot_token: test\n`);
    const config = loadConfig();
    expect(config.channels.slack.watch).toBeNull();
  });
});

describe("updateRawConfig", () => {
  const file = `${TEST_DIR}/config.yaml`;

  test("keeps the other settings", () => {
    writeFileSync(file, "timezone: Asia/Calcutta\nopenai_api_key: sk-test\n");
    updateRawConfig({ model: "default" });
    expect(readRawConfig()).toEqual({ timezone: "Asia/Calcutta", openai_api_key: "sk-test", model: "default" });
  });

  test("refuses to overwrite a file that is not valid YAML", () => {
    const broken = "openai_api_key: sk-test\n  model: [unclosed\n";
    writeFileSync(file, broken);
    expect(() => updateRawConfig({ model: "default" })).toThrow("not valid YAML");
    expect(readFileSync(file, "utf8")).toBe(broken);
  });

  test("does not quote the file, which holds secrets, in the error", () => {
    writeFileSync(file, "openai_api_key: sk-secret\n  model: [unclosed\n");
    let caught: unknown;
    try {
      updateRawConfig({ model: "default" });
    } catch (err) {
      caught = err;
    }
    expect(Bun.inspect(caught)).toContain("line 2");
    expect(Bun.inspect(caught)).not.toContain("sk-secret");
  });

  test("leaves the config and its backup readable only by the owner", () => {
    writeFileSync(file, "openai_api_key: sk-test\n", { mode: 0o644 });
    updateRawConfig({ model: "default" });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(`${file}.bak`).mode & 0o777).toBe(0o600);
  });
});
