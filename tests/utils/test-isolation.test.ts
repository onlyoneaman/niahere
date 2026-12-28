import { expect, test } from "bun:test";
import { homedir } from "os";
import { closeDb, getSql } from "../../src/db/connection";
import { resetConfig } from "../../src/utils/config";
import { getNiaHome } from "../../src/utils/paths";

test("a test that sets nothing up reaches neither the user's files nor their database", async () => {
  const saved = { home: process.env.NIA_HOME, url: process.env.DATABASE_URL };
  await closeDb();
  delete process.env.NIA_HOME;
  process.env.DATABASE_URL = "postgres://localhost:5432/niahere";
  resetConfig();
  try {
    expect(getNiaHome().startsWith(homedir())).toBe(false);
    expect(() => getSql()).toThrow("setupTestDb");
  } finally {
    if (saved.home !== undefined) process.env.NIA_HOME = saved.home;
    if (saved.url === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved.url;
    resetConfig();
  }
});
