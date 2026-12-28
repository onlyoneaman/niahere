import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { createTelegramChannel } from "../../src/channels/telegram";
import { getConfig, resetConfig } from "../../src/utils/config";

const saved = { home: process.env.NIA_HOME, chat: process.env.TELEGRAM_CHAT_ID, token: process.env.TELEGRAM_BOT_TOKEN };
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "nia-tg-"));
  process.env.NIA_HOME = home;
  delete process.env.TELEGRAM_CHAT_ID;
  delete process.env.TELEGRAM_BOT_TOKEN;
  writeFileSync(join(home, "config.yaml"), "channels:\n  telegram:\n    bot_token: '1:x'\n    pairing_code: right-code\n");
  resetConfig();
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
  if (saved.home === undefined) delete process.env.NIA_HOME;
  else process.env.NIA_HOME = saved.home;
  if (saved.chat !== undefined) process.env.TELEGRAM_CHAT_ID = saved.chat;
  if (saved.token !== undefined) process.env.TELEGRAM_BOT_TOKEN = saved.token;
  resetConfig();
});

function channel(open = false) {
  const ch = createTelegramChannel() as any;
  ch.pairingCode = "right-code";
  ch.isOpen = open;
  const served: number[] = [];
  ch.chats = { get: async (id: number) => (served.push(id), {}) };
  ch.withLock = () => {};
  const replies: string[] = [];
  const send = (chatId: number, text: string) => {
    const ctx = { chatId, message: { text }, match: text.replace(/^\/start ?/, ""), reply: async (r: string) => replies.push(r) };
    return text.startsWith("/start") ? ch.handleStart(ctx) : ch.handleText(ctx);
  };
  return { send, served, replies };
}

test("being first to message an unclaimed bot does not make you its owner", async () => {
  const { send, served, replies } = channel();
  await send(666, "hello");
  await send(666, "/start");
  await send(666, "/start wrong-code");
  expect(served).toEqual([]);
  expect(replies).toHaveLength(3);
  expect(getConfig().channels.telegram.chat_id).toBeNull();
});

test("the pairing code claims the bot once", async () => {
  const { send, served } = channel();
  await send(42, "/start right-code");
  await send(42, "hello");
  await send(666, "/start right-code");
  expect(served).toEqual([42, 42]);
  expect(getConfig().channels.telegram).toMatchObject({ chat_id: 42, pairing_code: null });
});

test("anyone can talk to an open bot, but talking does not make them its owner", async () => {
  const { send, served } = channel(true);
  await send(666, "hello");
  expect(served).toEqual([666]);
  expect(getConfig().channels.telegram.chat_id).toBeNull();
});
