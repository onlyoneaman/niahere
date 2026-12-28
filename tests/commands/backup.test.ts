import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, readdirSync, statSync, writeFileSync } from "fs";
import { join } from "path";
import { createBackup } from "../../src/commands/backup";
import { getNiaHome } from "../../src/utils/paths";
import { setupTestDb, teardownTestDb } from "../db/setup";

beforeAll(setupTestDb);
afterAll(teardownTestDb);

test("a backup holds the config and database, is private, and leaves no dump behind", async () => {
  const home = getNiaHome();
  writeFileSync(join(home, "config.yaml"), "timezone: Asia/Calcutta\n");

  const out = await createBackup(true);

  const listing = await new Response(Bun.spawn(["tar", "tzf", out]).stdout).text();
  expect(listing).toContain("config.yaml");
  if (Bun.which("pg_dump")) expect(listing.split("\n")).toContain("db-backup.sql");
  expect(statSync(out).mode & 0o777).toBe(0o600);
  expect(statSync(join(home, "backups")).mode & 0o777).toBe(0o700);
  expect(existsSync(join(home, "db-backup.sql"))).toBe(false);
  expect(readdirSync(join(home, "tmp")).filter((f) => f.startsWith("backup-"))).toEqual([]);
});
