import { randomBytes } from "crypto";

/** Unguessable, and within what Telegram allows in a `/start` payload. */
export function newPairingCode(): string {
  return randomBytes(12).toString("base64url");
}

export function pairingInstructions(code: string): string {
  return `To become this bot's owner, send it: /start ${code}`;
}
