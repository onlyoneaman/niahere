import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from "fs";
import { join, basename } from "path";
import { getNiaHome } from "../utils/paths";
import { getConfig } from "../utils/config";

const MAX_BACKUPS = 10;

function getBackupDir(): string {
  const dir = join(getNiaHome(), "backups");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  return dir;
}

function humanDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function pruneOldBackups(dir: string): void {
  const files = readdirSync(dir)
    .filter((f) => f.startsWith("niahere-") && f.endsWith(".tar.gz"))
    .map((f) => ({ name: f, mtime: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  for (const file of files.slice(MAX_BACKUPS)) {
    unlinkSync(join(dir, file.name));
    console.log(`  pruned old backup: ${file.name}`);
  }
}

export async function createBackup(silent = false): Promise<string> {
  const home = getNiaHome();
  const backupDir = getBackupDir();
  const filename = `niahere-${humanDate()}-${Math.floor(Date.now() / 1000)}.tar.gz`;
  const outPath = join(backupDir, filename);

  // Directories/files to include (relative to home)
  const includes: string[] = [];
  if (existsSync(join(home, "config.yaml"))) includes.push("config.yaml");
  if (existsSync(join(home, "self"))) includes.push("self");
  if (existsSync(join(home, "agents"))) includes.push("agents");
  if (existsSync(join(home, "skills"))) includes.push("skills");
  if (existsSync(join(home, "employees"))) includes.push("employees");

  // Database dump
  const config = getConfig();
  const dbUrl = config.database_url;
  let dbDumped = false;
  mkdirSync(join(home, "tmp"), { recursive: true });
  const staging = mkdtempSync(join(home, "tmp", "backup-"));
  try {
    if (dbUrl) {
      const dumpPath = join(staging, "db-backup.sql");
      // Parse URL to avoid exposing password in process list (visible via ps)
      const url = new URL(dbUrl);
      const dbName = decodeURIComponent(url.pathname.replace(/^\//, ""));
      const pgArgs = ["pg_dump", "-f", dumpPath];
      if (url.hostname) pgArgs.push("-h", url.hostname);
      if (url.port) pgArgs.push("-p", url.port);
      if (url.username) pgArgs.push("-U", decodeURIComponent(url.username));
      if (dbName) pgArgs.push("-d", dbName);
      const pgEnv: Record<string, string> = { ...process.env } as Record<string, string>;
      if (url.password) pgEnv.PGPASSWORD = decodeURIComponent(url.password);
      const sslmode = url.searchParams.get("sslmode");
      if (sslmode) pgEnv.PGSSLMODE = sslmode;
      const pg = Bun.spawn(pgArgs, {
        stdout: "pipe",
        stderr: "pipe",
        env: pgEnv,
      });
      const exitCode = await pg.exited;
      if (exitCode === 0 && existsSync(dumpPath)) {
        includes.push("-C", staging, "db-backup.sql");
        dbDumped = true;
      } else if (!silent) {
        const stderr = await new Response(pg.stderr).text();
        console.log(`  ⚠ db dump skipped: ${stderr.trim() || `exit ${exitCode}`}`);
      }
    }

    if (includes.length === 0) {
      console.log("Nothing to back up.");
      return "";
    }

    // Create tar.gz over a file that is already private
    writeFileSync(outPath, "", { mode: 0o600 });
    const tar = Bun.spawn(["tar", "czf", outPath, ...includes], {
      cwd: home,
      stdout: "pipe",
      stderr: "pipe",
    });
    const tarExit = await tar.exited;
    if (tarExit !== 0) {
      const stderr = await new Response(tar.stderr).text();
      unlinkSync(outPath);
      throw new Error(`tar failed: ${stderr.trim()}`);
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }

  const size = statSync(outPath).size;
  if (!silent) {
    console.log(`✓ backup created: ${filename} (${formatSize(size)})`);
    if (dbDumped) console.log("  includes: files + database");
    else console.log("  includes: files only (no database)");
  }

  pruneOldBackups(backupDir);

  return outPath;
}

export function listBackups(): void {
  const dir = getBackupDir();
  const files = readdirSync(dir)
    .filter((f) => f.startsWith("niahere-") && f.endsWith(".tar.gz"))
    .map((f) => {
      const stat = statSync(join(dir, f));
      return { name: f, size: stat.size, mtime: stat.mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  if (files.length === 0) {
    console.log("No backups found.");
    return;
  }

  console.log(`${files.length} backup(s) in ${dir}:\n`);
  for (const f of files) {
    const date = new Date(f.mtime).toLocaleString();
    console.log(`  ${f.name}  ${formatSize(f.size)}  ${date}`);
  }
}

export async function backupCommand(): Promise<void> {
  const sub = process.argv[3];
  if (sub === "list") {
    listBackups();
  } else if (!sub) {
    await createBackup();
  } else {
    console.log("Usage:");
    console.log("  nia backup        — create a backup");
    console.log("  nia backup list   — list existing backups");
  }
}
