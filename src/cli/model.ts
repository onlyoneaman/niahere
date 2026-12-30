import { isRunning, readPid } from "../core/daemon";
import { canonicalModelName } from "../utils/model-name";
import { getConfig, resetConfig, updateRawConfig } from "../utils/config";

function printUsage(): void {
  console.log("Usage: nia model [default|<provider>/<model>]\n  e.g. claude/sonnet, codex/gpt-6.2-sol, gemini. Short names such as sonnet also work.");
}

export async function modelCommand(argv: string[] = []): Promise<void> {
  const model = argv[0] && canonicalModelName(argv[0]);

  if (!model) {
    console.log(`model = ${getConfig().model}`);
    return;
  }

  if (model === "--help" || model === "-h") {
    printUsage();
    return;
  }

  updateRawConfig({ model });
  resetConfig();
  console.log(`model = ${model}`);

  const pid = readPid();
  if (pid && isRunning()) {
    process.kill(pid, "SIGHUP");
  }
}
