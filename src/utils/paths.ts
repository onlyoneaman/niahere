import { resolve } from "path";
import { homedir, tmpdir } from "os";
import type { Paths } from "../types";

export function getNiaHome(): string {
  if (process.env.NIA_HOME) return process.env.NIA_HOME;
  // A test that forgets to set NIA_HOME must not write to the user's own files.
  const base = process.env.NODE_ENV === "test" ? resolve(tmpdir(), "niahere-test-home") : homedir();
  return resolve(base, ".niahere");
}

export function getPaths(): Paths {
  const home = getNiaHome();
  return {
    home,
    pid: resolve(home, "tmp/nia.pid"),
    daemonLog: resolve(home, "tmp/daemon.log"),
    cronState: resolve(home, "tmp/cron-state.json"),
    cronAudit: resolve(home, "tmp/cron-audit.jsonl"),
    config: resolve(home, "config.yaml"),
    jobsDir: resolve(home, "jobs"),
    selfDir: resolve(home, "self"),
    beadsDir: resolve(home, "beads"),
    skillsDir: resolve(home, "skills"),
    imagesDir: resolve(home, "images"),
    watchesDir: resolve(home, "watches"),
    employeesDir: resolve(home, "employees"),
  };
}
