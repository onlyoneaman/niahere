# Changelog

## [0.6.1] - 2026-12-31

### Fixed

- **Browser profile clean-up** — the `qa` skill could delete a recent profile instead of the oldest, because every copy carried the same timestamp.

### Changed

- **Gemini images** — the preview models Nia used are past the shutdown date Google published (25 Jun 2026). Both image skills now use `gemini-nano-banana-3`, with `gemini-3-pro-image` and `gemini-3.1-flash-lite-image` as alternatives.
- **Models that are being switched off** — calls use `gpt-realtime-2.1` (the old one ends 20 Jan 2027), images use `gpt-image-2.6-sunburst` (10 Feb), and voice notes and call transcripts use `gpt-transcribe` (26 Feb). If your config sets `channels.phone.realtime_model: gpt-realtime`, change it yourself.
- **Asking Claude during a call** uses Claude Sonnet 5.6.
- **Codex cost estimates** cover the GPT-6 models.

## [0.6.0] - 2026-12-28

### Added

- **Gemini as a third provider** — jobs and chats can run on the Gemini CLI, with nia's own tools available to it. It uses `gemini_api_key`, which is billed per use, and joins the end of the fallback chain when it is available.
- **Models are named `provider/model`** — for example `claude/sonnet` or `codex/gpt-5.6-sol`. The older names (`sonnet`, `gpt-5.6-sol`) still work, and `nia validate` shows the new form.
- **`code-review` has a simplicity mode** — it looks for code that can be deleted.

### Security

- **A new Telegram bot no longer belongs to whoever messages it first** — nia prints a one-time code, and only `/start <code>` claims the bot. Bots that already have a `chat_id` are unaffected.

### Fixed

- **A model set on a job or agent was ignored** — it now leads the fallback chain for that run.
- **An account out of credits stopped the run** — nia now moves on to the next provider.

## [0.5.16] - 2026-12-28

### Security

- **Dependencies updated past every known advisory** — this includes the MCP SDK, zod, sharp and cron-parser, plus the indirect packages in the lockfile. `bun audit` went from 146 findings to none.
- **`config.yaml`, its `.bak` and backup archives were readable by other users on the machine** — they hold API keys, so nia now writes them readable only by their owner. An existing `config.yaml` is tightened the next time nia writes it.
- **A typo in `config.yaml` could put an API key in the logs** — the parser quotes the lines around the error. nia now reports only the reason and line number.

### Fixed

- **Codex failed from the second message on** — `codex exec resume` does not accept `-C`, so every resumed turn exited with a usage error. The flag is now sent only when a session starts.
- **Changing one setting could erase the rest** — with a typo in `config.yaml`, nia read the file as empty and wrote back only the new setting. It now leaves the file alone and says it is not valid YAML.

## [0.5.14] - 2026-08-22

### Fixed

- **Telegram voice notes were silently ignored** — they now transcribe through the same path WhatsApp uses.
- **Telegram polling could die unnoticed** — it now has an error boundary and reports liveness, so a stopped bot gets rebuilt.

## [0.5.13] - 2026-08-22

### Fixed

- **Slack went deaf for nine hours after its socket stopped reconnecting** — a dead channel is now detected and rebuilt within minutes instead of needing a manual restart.

## [0.5.12] - 2026-08-22

### Fixed

- **A reply the next message had already made pointless went out first** — coalescing settles which messages share a turn, but the correction that obsoletes an answer arrives while the turn writing it is still running, so it could only ever queue behind that answer. On the mini, one in eight Slack DM messages lands mid-turn and the ones that do are corrections: "i meant browser" sat 49 seconds behind a full reply to the question it replaced, and that reply was the one read first. A finished turn now asks whether a newer message is already waiting and, if so, folds its reply into the next turn instead of sending it. Nothing is thrown away — the text stays in the session, and the next turn is told it never reached the reader, so one reply covers both rather than the model referring back to something nobody saw. Only turns with something to post ask, so the watch channel's many silent turns cannot spend the two-deferral cap that keeps a busy room from waiting forever. Slack only; telegram/sms/whatsapp do not use the pump.

### Fixed

- **The codex auth check cried wolf on every healthy install** — it read expiry from `id_token`, a short-lived OIDC identity token that lapses about an hour after each refresh, so it reported "token lapsed 8d ago" on the mini while codex was serving perfectly and its `access_token` had two days left. It now reads `access_token`, which is what actually authenticates. A check that reports a problem where there is none trains you to ignore it, which is the same failure as staying silent.

## [0.5.10] - 2026-08-18

### Fixed

- **`nia health` hung after printing** — the delivery check added in 0.5.9 read pending rows with a bare `getSql()` instead of `withDb()`, so every check ran and printed and then the command never exited, held open by a connection nobody closed. The daemon's monitor was unaffected; the CLI was not.

## [0.5.9] - 2026-08-18

### Fixed

- **The whole of memory was loaded into every prompt** — `memory.md` had grown to 36.5 KB and, with `rules.md`, over half the chat system prompt, paid on every turn of every channel. Only the newest and the hand-curated sections load now; the rest is one `search_memory` call away. On the mini that is **11.8 KB loaded instead of 36.5 KB, 24.7 KB saved per turn**, with all four topical sections kept and 128 older memories still reachable. `rules.md` is deliberately untouched: rules are verbs and an unloaded rule is simply not followed, where memory is nouns and can be fetched. The prompt says how many memories are withheld and how to reach them, so this is disclosure rather than amnesia — and search is a plain scan, which at this size beats an index that must be kept in sync and cannot invent a near-match.
- **Nothing stopped a credential being written into durable memory** — `memory.md` and `rules.md` load into every session's system prompt, so a key stored there is handed to every model on every turn until a human notices and edits the file. `addMemory()` checked length and line count and no more; `addRule()` validated nothing at all and appended straight to disk. Both now refuse recognised credentials — Anthropic, OpenAI, Slack, GitHub, AWS, Google, Twilio, bearer headers, private-key blocks, and database URLs carrying a password — and say where the value belongs instead. Patterns are anchored on each issuer's own format rather than on words like "key" or "token", so discussing credentials still works and pasting one does not. `addRule()` also stops appending a bare dash for an empty rule.
- **Replies were marked undelivered forever, and nothing ever looked** — 25 code paths write `delivery_status` and none read it, so a crash between the pending write and the channel send would lose a message silently. Scout flagged it; checking the data first changed the fix. 23 of the 30 stuck rows on the mini were `nia run`, REPL and job replies, which print to stdout and have no delivery to confirm — a naive reconciliation would have re-sent months of terminal output into Slack. Local channels now record `sent` immediately, a migration resolves the historical artifacts, and a `delivery` health check reports what genuinely never confirmed. It reports rather than retries on purpose: the row proves a send *started*, not whether the API completed, so retrying would double-send to a real person after any crash that happened late.

## [0.5.8] - 2026-08-18

### Fixed

- **Control artifacts were delivered as messages** — `--help`, `-h` and empty replies reached users on every channel, and `nia send --help` sent the flag itself as a DM because the hand-rolled arg loop treated it as message text. Channels now share one `shouldSuppressReply`, `nia send` parses through `parseArgs` (so `--` still lets a literal `--help` through), and the `"(no response)"` placeholder is gone — silence is silence. Ported from work found uncommitted on the mini.
- **Two sentinel parsers that disagreed** — `watch-judgement.ts` and a separate `reply.ts` both cleaned and matched `[NO_REPLY]`, with different rules. Merged into `src/channels/common/reply.ts`. The two matchers that remain differ deliberately and are pinned by a test: a watch turn suppresses a sentinel tangled up with content, where an ordinary reply must not, or "Use `--help` to see the flags" would vanish.
- **Turns recorded a credential field that could not tell credentials apart** — 0.5.7 stored the SDK's `apiKeySource` as the record of which credential served a turn. Probing it directly shows it only describes *API key* provenance: it returns `"none"` for the inherited CLI login and for a configured oauth token alike, so it can never distinguish the two — which was the whole reason for storing it. (It also emits values outside its own declared union, `"none"` and `"ANTHROPIC_API_KEY"`.) Turns now record the credential Nia resolved itself, which it knows authoritatively; the SDK field is kept alongside because it is genuinely informative when an API key is in play.

## [0.5.7] - 2026-08-18

### Added

- **Nia can hold its own Claude credential** — `anthropic_oauth_token` (from `claude setup-token`) or `anthropic_api_key` in config.yaml, passed to the SDK's spawned CLI via `options.env`. Without one, Nia inherits `~/.claude/.credentials.json`, which is only renewed when a human runs `claude` on that machine — the coupling that had Nia answering as codex for sixteen days while its owner's terminal quietly kept it alive. The oauth token is preferred and keeps the subscription; an API key is accepted but reported as metered, because that is a different bill. Switching credentials clears the other variable so a removed one stops working immediately rather than at the next restart, and the `auth` check names which is in play. The `auth` check resolves the credential through the same code path as the backend, so it can never report one credential while another serves the turn.

## [0.5.6] - 2026-08-17

### Fixed

- **A crashed turn blocked stop, restart and update forever** — `guardActiveEngines()` counted rows in `active_engines` without ever reading `last_ping`, and nothing called `ping()`, so the column was decoration. Any row left behind by a crash, a `kill -9`, or a test aimed at the wrong database was indistinguishable from live work permanently; two such rows sat on the mini for two days and refused every `nia stop`/`restart`/`update`, including the restart whose startup calls `clearAll()` and would have cleared them. Running turns now re-stamp their row from the event loop (throttled, not on a timer — a timer outlives the work it describes, so a dead turn would keep looking alive), and the guard ignores rows silent for more than three minutes, saying how many it skipped.

## [0.5.5] - 2026-08-16

### Fixed

- **A failing provider could not say so, and Nia answered as codex for 16 days** — an errored result routinely carries an empty `errors` array, which the normalizer collapsed to the string "unknown error"; 649 chat failures on the mini named no cause, so nothing raised a question while every turn quietly failed over. The message now reports whatever the result still carries (`api_error_status`, `subtype`, `stop_reason`, `terminal_reason`), and `scopeOf` recognizes cause-less messages as a class so failover behaviour is unchanged.
- **New terminal reasons read as completed turns** — the SDK's `TerminalReason` union grew `blocking_limit`, `rapid_refill_breaker`, `model_error`, `prompt_too_long` and `image_error`, none of which Nia classified; an exhausted plan arrived as `is_error: false` and looked like success. Limits are provider-scoped, model faults model-scoped, and a bad image stops the chain.
- **Codex progress chatter was reported as the cause of failure** — the stderr tail was yielded verbatim, so every job failure ever recorded on the mini blamed "Reading additional input from stdin...". Chatter is filtered out, and a codex that explains nothing says so.
- **A bold-wrapped `[NO_REPLY]` was logged as a confused model** — the sentinel check stripped backticks but not asterisks, so `**[NO_REPLY]**` was suppressed correctly yet warned about as "mixed with content". The watch decision now lives in `src/channels/common/watch-judgement.ts` with a differential test pinning it byte-for-byte against the logic it replaced.
- **Codex inherited the daemon's stdin** — `codex exec` appends piped stdin to the prompt even when one was passed as an argument; it is now explicitly ignored.
- **Sessions replaced mid-conversation were never summarised** — a backend that cannot resume returns a fresh id every turn, and only the last was reachable by the idle timer; 848 of 971 eligible sessions on the mini were dropped. A superseded session is now enqueued for finalization.
- **The documented codex fallback names a model that no longer exists** — OpenAI dropped the `*-codex` naming, so `gpt-5-codex` is gone from the catalog and that chain entry could only ever answer with "model is not supported"; the config example and the test fixtures now name `gpt-5.6-sol`.

### Added

- **Messages that arrive mid-turn are answered together** — measured over 30 days on the mini, ~24% of messages in the busiest watch channel and ~35% in `slack-tech` and the owner's DM land within ten seconds of the one before. One turn per message meant the agent answered the first without knowing the other two existed, then answered a question the sender had already moved past — three turns, three replies, three times the tokens. `createTurnPump` (`src/channels/common/coalesce.ts`) buffers messages that arrive while a turn is running and delivers them as a single follow-up turn, keeping each verbatim and in order. No timers: a message that could be answered immediately still is. Slack routes through it; the other channels are mechanical follow-ups.
- **Codex turns carry a cost estimate** — codex bills nothing per token, so its turns reported no cost at all, and a total Claude outage read as weekly spend falling $552 → $0.00. `nia usage` gains an `Est.` column projecting list rates (GPT-5.6 tiers, 90% cache-read discount, 1.25x cache writes); it is kept strictly apart from `costUsd` because a subscription-covered projection is not a bill, and an unrated model stays unpriced rather than valued at zero.
- **Structured outputs across both backends** — `outputSchema` on a session is enforced by Claude via `outputFormat` and by codex via `--output-schema`, and the validated object arrives as `structured` on the result and on `SendResult`. No caller sets it yet: the engine persists `ev.text` as the reply, which under a schema is raw JSON, so enabling it on the Slack watch would have written `{"reply":null}` into the message history that failover later replays. The seam ships tested; the first consumer waits on giving the engine a human-readable content to store.
- **`auth` health check, and a failover message that names the cause** — Nia never said its Claude sign-in had lapsed; it just answered as codex. Sign-in state is now read from each provider's own credential store (Claude's `.credentials.json`, codex's `auth.json` id-token expiry) and reported. An expired *refresh* token fails and says to run `claude`; one nearing expiry warns. A merely lapsed *access* token is deliberately not a failure — it renews on demand and an idle daemon holds one every night — but when the chain has also stopped using that provider, the failover check names it: "primary has not served for 16d (codex covering) — claude auth: access token lapsed 16d ago". The alive monitor reports sign-in problems directly rather than routing them to the LLM recovery agent, which runs through the very chain that is failing.
- **`failover` health check** — failover is meant to be invisible for a blip and impossible to miss for an outage, and nothing told the two apart. `providerHealth` now records whether the chain's primary served each turn; a fallback covering for under an hour warns, longer fails.
- **`models` health check** — prints the chain that will actually be walked, implicit tail included, and checks each configured codex model against `codex debug models`; a retired name is a warning as a fallback and a failure as the primary, and an unreadable catalog reports nothing rather than a false alarm.
- **Codex continuity** — `canResume` answers from codex's own rollout store (searching a 7-day window), and a resumable session continues via `codex exec resume` without re-sending the system prompt. Image attachments are passed through with `-i`; ones held only in memory are reported rather than dropped.

### Changed

- **`@anthropic-ai/claude-agent-sdk` 0.3.220 → 0.3.233**, `@anthropic-ai/sdk` 0.115.0 → 0.117.1. Task/todo tools left off the default surface on newer models, per the SDK default.

## [0.5.4] - 2026-07-30

### Fixed

- **A job that failed over never said why** — the runner logged from/to/scope but not the failure it was reacting to, and an exhausted chain reported only the last backend's message; two nightly jobs failed for four days with no recoverable cause. The failover warning now carries the error and terminal reason, and a run that burned several providers names each one.

## [0.5.3] - 2026-07-30

### Fixed

- **Provider attribution recorded the deployment target, not the backend** — the claude path passed the SDK's `modelUsage` through untouched, and its `provider` field names firstParty/bedrock/vertex, so `providers_used` filled with `firstParty` while the codex path wrote `codex`; one vocabulary now, so the column answers whether a turn failed over.
- **Codex counted its cached prompt twice** — `input_tokens` is the whole prompt with `cached_input_tokens` a slice of it, where Claude reports the two as siblings; one accumulator summed both, inflating every codex turn's input by its cache hit. The slice now comes out, and `cache_write_input_tokens` is recorded rather than discarded.
- **A codex turn looked free** — codex reports no cost, which folded in as `$0` and made a session that failed over look cheaper than one that never left Claude; sessions now carry `unpriced_turns` so an unknown cost is visible instead of absorbed.
- **Turn metadata vanished without a word** — when a reply's metadata failed to store, the engine silently re-saved the message without it; 484 turns over eight days on the mini lost their usage record that way. The reply still takes priority, but the drop is logged now.

### Added

- **`nia usage`** — tokens and cost per day, model, provider or room, read from the per-turn message ledger rather than the session rollup, so a model's numbers can still be told apart. `--days N --by day|model|provider|room --room R --json`. Turns nobody priced are reported as unpriced rather than free.

## [0.5.2] - 2026-07-29

### Fixed

- **A turn that died was recorded as a completed job** — the Agent SDK used to report turns killed by an exhausted API retry, a malformed tool-use give-up, or an exhausted budget as `terminal_reason: "completed"`; it now names them, and a named dead turn is reported as a failure instead of a success.
- **A failed-over turn left no trace of who served it** — the codex backend emitted no metadata at all, so its model, provider, and token counts never reached the session record, and codex's `cached_input_tokens` was discarded; both backends now emit the same `model_usage` shape and sessions carry `providers_used` alongside `models_used`.
- **Compactions went unrecorded** — `compact_boundary` fell through the normalizer's system-message branch and was dropped, so a long session could have its history summarized with nothing logged; it now surfaces as activity naming the trigger and how much context was dropped.
- **Claude failures were classified on prose alone** — the result message carries `api_error_status`, which the normalizer ignored; an HTTP status now decides the failover scope with prose as the fallback, matching what the codex path already did. Rate-limit and overloaded errors delivered mid-stream only started reporting 429/529 in a recent SDK release, which is what makes this reliable.

### Changed

- **Agent SDK 0.3.190 → 0.3.220**, `@anthropic-ai/sdk` 0.105 → 0.115, MCP SDK 1.29 → 1.30. Picks up fixes that matter for a long-running daemon: an uncaught exception writing to stdin after the CLI subprocess exited, an abort-listener leak on shared controllers, a process-tracking leak when the spawn fails, control-protocol dedup dropping tool-use IDs after 1000 resolutions, and process-exit errors that now carry the child's stderr rather than only an exit code.

## [0.5.1] - 2026-07-29

### Fixed

- **Stale answers after a gap** — a chat room resumes the same session indefinitely and the replayed transcript carries no timestamps, so a reply from days ago read as present-tense and the same question got the same stale answer; a turn is now prefixed with the local date and elapsed time when the day changes or more than two hours pass. The prefix is stored exactly as sent, so the transcript dates itself from then on and the failover handoff inherits it.
- **The consolidator re-read the same transcript forever** — its watermark lived in a process-local map, so every restart lost it, and the skip guard only fired on an exactly-unchanged message count, so one new turn re-sent the last 50 messages; the watermark is a `sessions.consolidated_count` column now and a second pass needs a real batch of new turns, re-reading only the new tail.
- **A one-shot job could keep firing while the log claimed it was disabled** — the scheduler discarded the failure of the disabling write and logged "auto-disabled" regardless; it and the invalid-schedule branch now report what actually happened.
- **Telegram leaked its chat engines on shutdown** — `stop()` ended the bot but never closed the engines, unlike sms and whatsapp.

### Changed

- **Ignored failures leave a trace** — all 43 `.catch(() => {})` became `ignore(promise, context)`, identical in behavior but logged, so a persistent cleanup failure is discoverable rather than silent.
- **Error handling uses the helpers that already existed** — `errMsg` was hand-inlined at 22 sites and now is not; the separate "normalize before rethrowing" shape became `asError`, which keeps the original instance so a rethrow retains its stack.
- **One chat-session registry for every channel** — telegram, slack, sms and whatsapp each hand-rolled the same per-sender map; `ChatSessions` holds open/reuse/rotate/close once, and the allowlist check, TwiML ack and delivery-status callback move to `twilio/shared`.
- **`cli/index.ts` is a router again** — 642 to 377 lines, with eight inlined command bodies moved into modules beside the ones already there.
- **The phone relay is testable** — its OpenAI socket is now injectable, matching the seam the Claude and Codex backends expose, and 21 tests cover the audio bridge that had none.
- **The consolidator stages on durability, not relevance** — the bar moved from "would a fresh session benefit" to "still true and useful in 30 days", with an explicit exclusion list for transient state, one-off events, repo-derivable facts, task chatter and restatements; the anti-starvation instruction stays, since over-eagerness was a deliberate correction from an earlier saves-nothing failure.
- **Conventions written down** — AGENTS.md claimed all types live in `src/types/` while 35 files defined them elsewhere; co-location is the rule now, alongside the error and dynamic-import conventions.

### Removed

- **Six unreferenced exports** — `clearStale`, `getSkillNames`, `hangupCall`, `resetTwilioServer`, `updateCallUrl`, `updateIncomingPhoneNumber`.

## [0.5.0] - 2026-07-29

### Fixed

- **Failover always died on the fallback** — the single `model` config value was handed to whichever backend ran, so every Claude→Codex failover invoked `codex -m claude-sonnet-5` and took a 400; model ids now resolve to their own provider and can never cross backends.
- **Codex reported a benign notice instead of the real failure** — the normalizer dropped the top-level `error`/`turn.failed` events carrying the upstream message and fell back to stderr, surfacing the "Reading additional input from stdin..." line codex prints on every non-TTY run; structured failures now come through verbatim, which is what kept the model leak hidden.
- **A backend that could not start killed the whole run** — a missing codex binary or an unstarted MCP endpoint threw out of the chain instead of advancing to the next entry.
- **Background tasks could not fail over** — the consolidator, summarizer, and the `alive.ts` outage-recovery agent were pinned to Claude, the provider most likely to be the thing that was down.
- **A codex run could hang forever** — its stderr pipe was only read after the process exited, so a run that wrote past the OS buffer blocked with nobody draining; stderr is now consumed alongside the process and capped to its last 16k.
- **A wedged codex was never given up on** — nothing bounded the wait for output, so a silent process hung the job indefinitely; a run that emits nothing for ten minutes is now killed and reported as provider-scoped, without depending on the child honouring the signal.
- **Chat failover answered with no memory of the conversation** — the fallback opened a fresh session and received only the current message, since a backend cannot resume another's session; the recent transcript is now replayed into its system prompt.
- **A failed-over chat stayed on the fallback until restart** — the engine only ever moved down the chain, so a brief outage pinned a conversation to the fallback for the life of the daemon; it now returns to the preferred model once the failed provider's cooldown lapses.
- **A chat turn died when a fallback could not start** — only the job path was exception-safe; chat now advances the chain instead of throwing.

### Security

- **Side-effect tools have a per-run budget** — nothing limited how often an agent could dial a phone or message the owner, and the CLI backends' own approval flags govern only their built-ins; `place_call` and `send_message` are now capped per run at the shared tool-table boundary, so every backend including in-process Claude is covered.
- **The codex subprocess env is an allowlist** — it was a six-name denylist, so everything else in the daemon's environment reached a third-party agent, including `OPENAI_API_KEY` and `GEMINI_API_KEY`; only what the CLI needs is passed now, and a newly-added secret is excluded by default.

### Changed

- **Config names models, not backends** — `runner` and `fallback` are replaced by `model` plus ordered `fallback_models`, each resolving to its own provider, with any unnamed provider appended as a last resort when it is installed; `nia validate` fails on the removed keys and prints the resolved chain.
- **Failover is scoped** — `providerDown` became `failover: "model" | "provider"`, so a rejected or overloaded model advances one entry while auth and network failures skip that provider's remaining entries.
- **Failure classification consolidated** — five overlapping predicates in `utils/retry` plus a sixth copy in `engine.ts` collapsed into `isRetryable`/`scopeOf` in `src/agent/failure.ts`.
- **One chain walk** — the job runner and chat engine had drifting copies of the advance/skip logic; both now use `ChainCursor`.
- **Failures are classified on structured status, not prose** — the provider-down patterns matched the bare words "login", "credentials" and "api key" anywhere in a CLI's output, so an agent describing a login page, or codex's own informational "API key configured (run codex login to use ChatGPT)" line, read as an outage; an HTTP status is now used whenever one is available and the prose patterns are anchored to failure wording. A context-window overflow is newly treated as model-scoped, since a roomier model may cope.
- **A provider that just failed is skipped briefly** — every job and chat turn used to rediscover the same outage from scratch and pay the full retry ladder before failing over; a provider-scoped failure now puts it in a five-minute cooldown shared across the process, and the chain never strands itself if everything is cooling down.

## [0.4.6] - 2026-07-28

### Fixed

- **Every scheduled job failed silently for a week** — `runJob` resolves with `status: "error"` rather than throwing, so the scheduler's `.then` logged failures at info level as "scheduler: job completed" with the outcome buried in a field and its `.catch` never firing; four months of logs held 1,730 completions and zero failures while nine jobs were dying daily. Failed jobs now log at error level with the reason and terminal reason attached.
- **Codex could never trigger failover** — the CLI backend hardcoded `providerDown: false`, so an expired auth session was indistinguishable from a task that genuinely failed and terminated the backend chain instead of advancing past it; no backend configured behind Codex was reachable. Codex stderr is now classified, so auth, credential, and network failures fail over while real task errors still stop the chain.

## [0.4.5] - 2026-07-08

### Fixed

- **Nia went deaf after every reboot** — channels that failed to start against a not-yet-ready Postgres were abandoned with no retry, leaving Nia alive but unreachable on every channel until a manual restart; the alive monitor now restarts any missing channel each heartbeat, recovering within ~60s.

### Changed

- **Channel reconcile unified** — the SIGHUP handler's hand-rolled reconcile logic now shares the single `reconcileChannels` used by the alive monitor, and it restarts only missing channels instead of tearing down healthy ones.

## [0.4.4] - 2026-07-01

### Fixed

- **Failover dropped the user's turn** — a provider-down failover nulled the session but not the "already saved" flag, so the fallback session stored Nia's reply with no question and was never summarized; the turn is now re-saved under the new session.
- **Employee/agent chats lost continuity** — those personas overwrote the system prompt after summaries were injected, discarding them; summaries are now appended after persona selection for all contexts.
- **SMS/WhatsApp silently swallowed send failures** — outbound errors (and WhatsApp's 24h-window / missing-creds drops) now propagate, so `send_message` reports "Failed to send" instead of falsely claiming delivery.
- **Cron jobs starved outside narrowed active hours** — a cron job whose only fire time sat outside the window was rescheduled to the next (also-outside) occurrence forever; it now stays due and fires when active hours resume.
- **`models_used` grew unbounded** — session metadata appended the model list every turn with no dedup; now stored as a distinct set.

### Removed

- **Dead `getUndelivered` query** — the failed-delivery queue had no readers.

## [0.4.3] - 2026-07-01

### Fixed

- **Double-encoded jsonb metadata** — message/session metadata was `JSON.stringify`'d before the Postgres driver (which already serializes), storing a string scalar instead of an object; this silently broke every `metadata->>'key'` filter, so proactive-notification DM context injection never fired and per-session cost/token totals stayed NULL.

## [0.4.2] - 2026-06-24

### Changed

- **Claude Agent SDK 0.2.126 → 0.3.190** — plus @anthropic-ai/sdk and @modelcontextprotocol/sdk bumped to the SDK's current peer ranges. No API changes for Nia; verified with live Claude job and chat runs.

### Fixed

- **Tool activity labels** — read the SDK's real `tool_use_summary.summary` string instead of fields the event never carried, so tool status lines render properly instead of a generic `tool`.
- **Failover on persistent overload** — a retryable Claude error (overload/5xx) that survives all in-backend retries now triggers failover to the fallback backend, instead of being treated as non-failover.

## [0.4.1] - 2026-06-24

### Fixed

- **Codex binary resolution** — failover spawns codex by resolved absolute path (nvm/homebrew/runtime bin) instead of relying on the launchd daemon PATH, which excludes them.

## [0.4.0] - 2026-06-24

### Added

- **Harness-agnostic backends** — jobs and chat can run on Codex as well as Claude (`runner: codex`), with Codex reaching Nia's tools over a loopback MCP endpoint, behind one `AgentBackend` seam.
- **Provider-down failover** — `fallback: [codex]` automatically answers on the next backend (jobs and chat) when the primary is down.

## [0.3.12] - 2026-06-21

### Fixed

- **Slack provider outage signal** — Generic provider failures now add a skull reaction to the triggering Slack message instead of posting a separate skull message.

## [0.3.11] - 2026-06-21

### Added

- **Per-channel toggles** — `nia channels off <name>` can disable a configured channel without removing its credentials.

### Changed

- **Provider outage fallback** — Blank Claude/Anthropic errors now post a skull emoji instead of a verbose temporary-failure message.

## [0.3.10] - 2026-06-15

### Fixed

- **Image generation multi-image output** — `--n` now saves every image the model returns (`name_1.png`, `name_2.png`, …) instead of silently keeping only the first.

## [0.3.9] - 2026-06-12

### Fixed

- **Slack thread activation** — Restricts bot-authored thread activation to Nia's own bot ID so other Slack bots no longer wake Nia in unrelated threads.

## [0.3.8] - 2026-06-12

### Added

- **Programmatic SEO skill** — Adds a gated PSEO workflow covering URL inventory, content quality, Next.js inspection, sitemap strategy, and launch validation.

## [0.3.7] - 2026-06-11

### Security

- `runner.ts`: filtered sensitive env vars before passing environment to Codex subprocess. Full `process.env` spread was exposing `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TWILIO_AUTH_TOKEN`, and `DATABASE_URL` to Codex. Fixed with a `CODEX_EXCLUDED` set that strips credentials before the spread.

## [0.3.6] - 2026-06-05

### Fixed

- Slack `[NO_REPLY]` sentinel now matches as a substring, so replies that mix real content with the sentinel are suppressed instead of posted with `[NO_REPLY]` visible to users; logs at `warn` with the full reply so the mixed-content rate is visible.

## [0.3.5] - 2026-06-04

### Added

- SDK `PreToolUse` hook warns when an agent attempts `gh pr merge`, nudging toward the `gh-stamp` skill (LGTM approval) instead. Wired into both the chat engine and the job runner so it covers every SDK code path.

### Changed

- Telegram channel restructured into private class methods; the inline `start()` closures are gone and the file reads top-to-bottom.
- Slack channel split into `src/channels/slack/attachments.ts` and `src/channels/slack/watch.ts`; `slack.ts` shrinks from 694 to 510 lines.
- `src/mcp/tools.ts` split per-domain into `tools/{jobs,send,messages,watch,misc}.ts` with an `index.ts` barrel; import surface unchanged.
- Unified `Channel.deliver(out: Outbound)` replaces the optional `sendMessage`/`sendMedia`/`sendToThread`/`sendMediaToThread` quartet; the MCP `send_message` tool collapses from a 5-arm capability matrix to a single call.
- Extracted `src/channels/common/chat-session.ts` (`openChatEngine` / `rotateRoom` / `chainLock`) so telegram/slack/sms/whatsapp share engine creation, room rotation, and per-sender lock chain; SMS picked up `/reset` for free.
- `nia init` writes the new config shape — Twilio creds under `channels.twilio`, voice-only fields under `channels.phone`.

### Removed

- **Breaking:** `channels.phone.{twilio_sid,…}` legacy fallback gone; `channels.twilio.*` is now the only Twilio config shape. Pre-0.3.0 configs must hand-migrate.
- **Breaking:** `channels.slack.channel_id` legacy fallback gone; `dm_user_id` is the only Slack DM-target key.
- Dead `loadSkills` / `loadSkillNames` re-exports from `chat/identity.ts`.

### Fixed

- `getLatestRoomIndex` returns the max numeric suffix instead of the most-recently-updated room, so `/reset` no longer collides with an existing room when the user touched an older room after a newer one.
- Telegram channel sends plaintext directly; the MarkdownV2 try/catch/retry dance was failing on essentially every reply since raw LLM output never satisfies MarkdownV2's escape rules.
- `AbortSignal.timeout` added to Telegram/Slack file downloads (30s), Twilio REST (15s), and Slack alive notifier (10s) so a stuck remote no longer freezes the per-sender `chainLock` chain indefinitely.
- Service templates set `WorkingDirectory` to the niahere install root so Bun's automatic `.env` loading works; the daemon previously spawned with cwd=`/` and silently dropped credentials.

## [0.3.1] - 2026-05-22

### Added

- **SMS channel** — Inbound and outbound text on the same Twilio number as voice; configured via `channels.sms`. Deliverability to Indian mobile is variable under carrier filtering — treat as best-effort.
- **WhatsApp channel** — Twilio Sandbox by default. Inbound text, images, documents, and voice notes (auto-transcribed via OpenAI `gpt-4o-mini-transcribe`); outbound text and media; `/reset` to start a fresh room; WhatsApp-flavored markdown conversion; 4096-char chunking; delivery-status tracking. Enforces Meta's 24-hour customer-service window.
- **Shared Twilio webhook server** — New `src/channels/twilio/` houses the Bun HTTP+WS server, X-Twilio-Signature validation, `MessageSid` dedup, per-key rate-limiting, and a disk-backed outbound media cache at `~/.niahere/tmp/outbound/` (LRU: 100 files / 10MB / 24h). Voice, SMS, and WhatsApp all register on the same port.

### Changed

- **`channels.twilio` is the new credential home** — Account SID, auth token, owner number, allowlist, and `public_base_url` move from `channels.phone.*` to `channels.twilio.*`. Legacy `channels.phone.twilio_*` keys still load as a fallback so existing configs keep working.

## [0.3.0] - 2026-05-21

### Changed

- **Phone config moves to `config.yaml`** — `channels.phone` block in `~/.niahere/config.yaml` is now the canonical home for Twilio + OpenAI Realtime credentials (matching how `channels.telegram` and `channels.slack` already work). Env vars still override field-by-field if you prefer `.env` for secrets.
- **`nia init` prompts for phone setup** — Optional Twilio + OpenAI Realtime block in the init wizard. Asks for SID/secret, auto-prompts for the account Auth Token when the SID is an API Key (SK…), and writes the whole thing into `channels.phone`.
- **Phone error messages and `nia phone status` / `nia phone help`** — Now lead with the `config.yaml` path and list env vars as the override option.
- **Docs** — README adds Phone to "What It Supports" (MCP tool count bumped 20 → 21). AGENTS.md adds the `src/channels/phone/` subtree and CLI subcommand, plus the new phone env-override list. `nia-phone` skill restructured to show the yaml block first.

## [0.2.91] - 2026-05-21

### Added

- **Phone channel** — New `phone` channel bridges Twilio Programmable Voice to OpenAI Realtime for live voice calls, inbound (allowlisted callers reach Nia with full persona context) and outbound (`place_call` MCP tool + `nia phone call` CLI for scheduled jobs like morning standups and ad-hoc delegation).
- **`nia-phone` skill** — In-conversation reference covering env vars, cloudflared named-tunnel setup, Twilio webhook config, cost model, and the pitfalls hit during the first live deploy.

## [0.2.90] - 2026-05-20

### Changed

- **Image generation skill** — Defaults to OpenAI `gpt-image-2` and adds a `--resolution` flag (OpenAI 1K/2K, Gemini 1K/2K/4K). Refreshes the model/pricing tables, drops the post-EOL DALL·E note, lifts the quality gate to all `gpt-image-*` models, and pipes `imageConfig.imageSize` to Gemini.

## [0.2.89] - 2026-05-12

### Changed

- **Beads session tracking skill** — The Beads skill now documents a shared Claude/Codex `session_*` metadata convention for finding and resuming task sessions.

## [0.2.88] - 2026-05-10

### Fixed

- **Browser handoff stability** — Cloned Playwright Chrome runs now detach from the launching shell so verification-code pauses do not close the browser before the agent can reconnect.
- **Browser run close command** — The Playwright profile helper now lets agents explicitly close a tracked browser run and wait for commit or cleanup.

## [0.2.87] - 2026-05-10

### Changed

- **SDK skill loading** — Chat and job sessions now enable all Claude SDK-discovered skills while retaining Nia's existing custom skill summary injection.

## [0.2.86] - 2026-05-10

### Changed

- **Whisper.cpp transcription skill** — The bundled skill now installs whisper.cpp only when missing and defaults to the verified medium model.
- **Playwright profile cloning** — The QA skill now includes a helper for copied Chrome profiles so parallel browser agents can use separate user-data dirs, commit back automatically when the browser closes, and prune old run profiles.

## [0.2.85] - 2026-05-06

### Added

- **Global model command** — `nia model [name]` now shows or sets the global Claude model, and chat sessions honor explicit non-default config models.
- **Active engine command** — `nia active` now prints the current active engine count, with `--full` for status-style room/channel timing details.

## [0.2.84] - 2026-05-06

### Added

- **Session finalization switches** — `session_finalization` config can now disable memory consolidation, session summaries, or all post-session background finalization work.

## [0.2.83] - 2026-05-04

### Fixed

- **SDK skill prompt duplication** — Claude SDK chat and job runs now disable SDK skill preloading to avoid duplicating Nia's own skill summary.
- **Claude organization auth errors** — Chat now explains `oauth_org_not_allowed` instead of surfacing the raw SDK error code.

## [0.2.82] - 2026-04-29

### Added

- **Job prompt files** — Jobs can now use `~/.niahere/jobs/<name>/prompt.md` as their editable runtime prompt, with the database prompt retained as a fallback.

## [0.2.81] - 2026-04-29

### Fixed

- **Generic chat error fallback** — Slack, Telegram, and terminal chat now show a clear transient-failure message instead of `[error] unknown error`, while logging the raw SDK error details.

## [0.2.80] - 2026-04-28

### Fixed

- **Slack thread media routing** — `send_message media_path` now uploads files to the active Slack thread instead of falling back to DM, and cached converted images use a matching `.jpg` extension.
- **Force shutdown marker cleanup** — `nia stop --force` no longer leaves a stale force marker when no daemon remains to kill.

## [0.2.79] - 2026-04-28

### Changed

- **Update waits by default** — `nia update` now waits up to 1 minute for active engines before requiring `--wait` or `--force`.

## [0.2.78] - 2026-04-28

### Changed

- **Attachment file support** — Slack and Telegram now accept arbitrary file MIME types up to 50MB and expose them by local path for inspection or forwarding.

## [0.2.77] - 2026-04-28

### Changed

- **Force shutdown semantics** — `--force` stop/restart/update now actively closes live Claude handles before clearing active-engine bookkeeping.
- **Runtime OS context** — Agent prompts now include safe OS, architecture, and shell context for platform-aware command choices.

## [0.2.76] - 2026-04-27

### Changed

- **Slack attachment handling** — Inbound Slack files now cache under the Slack thread room, all fetched thread files are exposed by local path, and file contents are no longer embedded in the model payload.

## [0.2.75] - 2026-04-25

### Fixed

- **Stale PID identity check** — `isRunning()` previously only verified liveness via `process.kill(pid, 0)`, so a reused PID owned by an unrelated process would be treated as a live nia daemon (the documented "Slack silently fails after restart" failure mode). Pidfile now stores `{ pid, lstart }` (process start time captured via `ps -o lstart=`) and `isRunning()` re-checks both. Legacy integer pidfiles still parse and degrade to liveness-only.

### Changed

- **Bumped `@anthropic-ai/claude-agent-sdk`** from `^0.2.97` to `^0.2.119`. Picks up the GHSA-5474-4w2j-mq4c fix (transitive `@anthropic-ai/sdk` path-traversal), Opus 4.7 access, `forwardSubagentText`, `sessionStore`, and `shouldQuery: false`. Neither call site passes `env`, so the 0.2.113 env-replace semantic change does not affect us.

## [0.2.74] - 2026-04-25

### Fixed

- **Slack token corruption** — `nia slack` used positional args (`nia slack <bot-token> <app-token> [channel-id]`), meaning any `nia slack <word>` would overwrite tokens in config.yaml. Now requires explicit `nia slack setup --bot-token=xoxb-... --app-token=xapp-...` with token format validation. Same fix applied to `nia telegram setup`.

### Changed

- **Removed `channel_id` from Slack config** — `nia send` now defaults to DM via `dm_user_id` instead of a configurable default channel. Old configs with `channel_id` are migrated automatically. Use `nia send --to <channel-id>` for channel posts.
- **`nia send` supports channel and thread targeting** — new `--to <slack-channel-id>` and `--thread <ts>` flags for posting to specific channels or replying in threads from the CLI.

## [0.2.73] - 2026-04-23

### Fixed

- **Standup weekday hallucination** — the daily-standup job prompt was telling the model to "get today's date" itself, causing it to compute (and hallucinate) the weekday despite the correct date being in the system prompt. Removed that step and updated the prompt to reference the authoritative date from the environment context instead.

## [0.2.71] - 2026-04-23

### Fixed

- **DM context loss** — job/watch notifications sent via `send_message` are now saved to the DM session's DB room (previously silently skipped when `channel_id` was unset and only `dm_user_id` was configured). Auto-creates a backing session if none exists.
- **DM thread awareness** — replying in a Slack DM thread to a bot message now creates a scoped session for that thread (with Slack thread context), instead of routing to the flat DM session that had no knowledge of the original message.
- **Flat DM reply context** — top-level DM replies now see recent job/watch notifications prepended per-message, so the bot knows what it recently sent even without threading.
- **MCP source attribution** — `send_message` calls from jobs now carry `source: "job:{name}"` metadata automatically via the MCP factory, not reliant on model behavior.
- **Room index query collision** — `getLatestRoomIndex` and `getRecentSummaries` now use regex (`^prefix-\d+$`) instead of `LIKE` to prevent flat DM rooms from accidentally matching thread DM rooms. Regex metacharacters in room prefixes (e.g. `.` in Slack timestamps) are escaped.
- **`send_message` thread routing** — `send_message` now defaults to replying in the current Slack thread when called from a watch/chat session (instead of always DMing). New `target` param: `auto` (default — thread if in one, else DM), `dm` (always DM), `thread` (explicit thread reply). Slack channel/thread context flows through `McpSourceContext`.

### Changed

- **Escalation style** — watch mode escalations now @mention the owner in-thread instead of sending a separate DM. Keeps context where the conversation is.

## [0.2.70] - 2026-04-22

### Fixed

- **Environment prompt date context** — Nia now injects an explicit authoritative weekday/date and timezone-aware timestamp into every chat/job prompt. This prevents scheduled digests and standup jobs from pairing the correct numeric date with a hallucinated weekday, such as `Tuesday, April 22, 2026` instead of `Wednesday, April 22, 2026`.

## [0.2.69] - 2026-04-17

### Added

- **`svg-animations` skill** — SVG fundamentals, CSS + SMIL animations, and common recipes (spinner, checkmark, morphing icons, waves). Adapted from [supermemoryai/skills](https://github.com/supermemoryai/skills/blob/main/svg-animations/SKILL.md).

### Changed

- **soul.md — finishing over handing off** — new "Things You Care About" bullet: "mostly done" is a failure mode, no workarounds when the real fix is in reach, stay inside the given scope.

### Fixed

- **Slack attachment forwarding context** — inbound Slack files now include local path hints in model context so `send_message` with `media_path` can resend them, and DM messages now carry `[user:ID]` prefixes for consistent owner checks.
- **Finalization enqueue dedupe under uniqueness constraints** — `finalizeSession` now uses conflict-safe inserts (`ON CONFLICT DO NOTHING`) so concurrent enqueue calls don't fail when a pending-row unique index is present.

## [0.2.68] - 2026-04-15

### Fixed

- **Retry transient API errors** — daemon now retries up to 2× (3s + 8s backoff) on Claude API 500s, overloaded, and rate-limit errors. Applies to both scheduled jobs and live chat sessions. Previously a single 500 would surface as `[error] unknown error` with no recovery attempt.

## [0.2.67] - 2026-04-15

### Fixed

- **Watch behavior in system prompt** — watch channel behavior was prepended to the user message (weak, overridable). Now injected into the system prompt as a dedicated "Watch Mode" section.
- **Consistent context across all prompt modes** — agent prompts (chat + jobs) were losing environment, skills, agents, and employees when the agent body replaced the system prompt. All modes now get full context via `buildContextSuffix()`.
- **Employee job mode** — employee prompts on jobs used mode-chat instead of mode-job. `buildEmployeePrompt` now accepts a mode parameter.

## [0.2.66] - 2026-04-14

### Added

- **Job status lifecycle** — jobs now have `status: active | disabled | archived` replacing the `enabled` boolean. Archived jobs are hidden from `nia job list` and `nia status`. CLI: `nia job archive/unarchive`. MCP: `archive_job`, `unarchive_job`.
- **Engine guard on stop/restart/update** — refuses to stop, restart, or update while active engines are running. `--wait <minutes>` polls until clear, `--force` skips the check.
- **Employee chat shortcut** — `nia employee <name>` opens chat directly.
- **Employee tests** — 12 new tests covering getEmployeeDir, getEmployeesSummary, listEmployeesForMcp, dirName, onboarding instructions injection, status-conditional prompt, state file loading, archived job status.

### Fixed

- **Consolidator staging criteria too strict** — two-stage memory pipeline was effectively dead. Relaxed to include corrections during tasks, architecture learned while debugging, workflow patterns, and explicit "remember this" requests.

### Changed

- **environment.md** — added employees section, archive/unarchive/list_employees MCP tools, employee param on jobs, job status documentation.
- **AGENTS.md** — added employee system section with directory structure, lifecycle, CLI, chat and job integration.

## [0.2.65] - 2026-04-14

### Fixed

- **Consolidator staging criteria too strict** — two-stage memory pipeline was effectively dead. Most sessions are task execution, which was explicitly excluded. Relaxed criteria to include corrections during tasks, architecture learned while debugging, workflow patterns, and explicit "remember this" requests.

## [0.2.64] - 2026-04-14

### Added

- **Employee system** — first-class persistent entities that live inside Nia. Employees are co-founders scoped to a project repo, with identity, memory, goals, approval queue, and onboarding flow (brief → self-discovery → plan). CLI: `nia employee add|list|show|pause|resume|remove|approvals`.
- **Unified chat context** — `nia chat` accepts `--agent`, `--employee`, or `--job` to set the session persona. Each context gets its own session room.
- **Employee chat shortcut** — `nia employee kira` opens chat directly, same as `nia chat --employee kira`.
- **Employee on jobs** — jobs support `--employee` alongside `--agent`. Employee identity takes precedence. MCP tools (`add_job`, `update_job`) accept `employee` parameter.
- **Agent-driven onboarding** — `nia employee add` with zero args scaffolds and drops into chat. The employee asks for missing info (name, project, repo) conversationally. Suggests real names for placeholders.
- **Employee MCP tool** — `list_employees` for employee discovery. Employees also appear in Nia's system prompt summary.
- **Employee in backups** — `~/.niahere/employees/` now included in `nia backup`.
- **DB migration 015** — adds `employee` column to jobs table.

### Fixed

- **Deterministic agent/skill scanning** — `scanAgents()` and `scanSkills()` now sort directory entries by name. Prevents prompt cache invalidation from filesystem-order variance.
- **`engine.close()` race condition** — finalization now awaits before DB connection closes. Fixes `CONNECTION_ENDED` errors on exit.
- **`listDue()` missing employee column** — scheduled jobs with employees would silently run without employee identity.
- **Employee dir rename safety** — `getEmployeeDir()` resolves via frontmatter scan, not path assumption. Agent updates name in frontmatter only, directory stays stable.

## [0.2.63] - 2026-04-12

### Fixed

- **Daemon process detection regex** — was matching a non-existent path, so `findDaemonPids()` always returned empty. Could allow a second daemon to start. Fixed to match the real entry path.
- **Finalizer silently marked `done` on task failure** — consolidator/summarizer errors were swallowed at multiple layers. The full chain now propagates errors; finalizer marks `failed` if either task rejects.
- **`Job.update` didn't recompute `next_run_at` on schedule changes** — scheduler kept firing at the old cadence. Now recomputes inline when schedule or scheduleType changes.
- **`add_memory` description contradicted two-stage memory flow** — MCP tool and env.md still said "proactively save, don't wait to be asked." Aligned both with the new user-explicit-only save policy.

### Added

- **Integration tests for finalizer and scheduler** — concurrent dedupe, done-row skip, schedule-update recompute, cron→interval type switch.
- **Import cycle detection** — broke all 4 existing cycles (extracted pid, schedule math, and withDb to leaf utilities). Added `check:cycles` via madge, wired into `bun run test`.
- **Direct deps** — declared `zod` and `@anthropic-ai/sdk` which were only available transitively.

### Changed

- **Environment system prompt updated** — added `model` to job tool descriptions (0.2.59), dir-per-watch to Slack watch reference (0.2.61), two-stage memory docs and trimmed "When to save" from 16-row proactive tables to a 4-row user-explicit table (0.2.62).

## [0.2.62] - 2026-04-11

### Changed

- **Two-stage memory architecture** — consolidator now writes candidates to `staging.md` instead of directly to `memory.md`. A nightly `memory-promoter` job (auto-installed) reviews candidates with count ≥ 2 and promotes qualifying ones. Candidates with count < 2 expire after 14 days. Replaces the single-pass consolidator that was producing low-precision memories.
- **Job runs removed from global consolidator** — job-local learnings stay in each job's `state.md`. Routing job output through global persona memory was a layer violation.
- **Consolidator prompt rewritten around reflection** — three reflection questions instead of category extraction. Defaults to doing nothing. Explicitly overrides the "save proactively" framing from `environment.md`.

### Added

- **`userinterface-wiki` skill** — 152-rule UI/UX best-practices reference covering animations, timing, easing, Laws of UX, typography, and visual design. Wired as a companion reference from `frontend-design`, `code-review`, `qa`, and `cro`.

### Fixed

- **`nia validate` rejected watches without inline behavior** — validator was still enforcing the old required-behavior rule after the dir-per-watch rework. Now accepts watches with no `behavior` field and labels them `[file (default)]` in the output.

## [0.2.61] - 2026-04-11

### Added

- **Dir-per-watch layout + optional behavior** — each Slack watch is now a directory at `~/.niahere/watches/<name>/`. The `behavior` field is optional: omit for file-backed default, single word for directory override, or inline prose. Hot-reloads via mtime tracking.

### Improved

- **Unified session finalizer** — DB-backed finalization queue replaces ad-hoc consolidation calls. REPL/CLI exits are now instant; daemon picks up the work via `pg_notify`.

## [0.2.60] - 2026-04-09

### Improved

- **CLAUDE.md prompt hardening** — added banned filler phrases list, web search guidelines with data freshness tiers (volatile/recent/stable), user-override-defaults principle, and tighter communication style rules (lead with answer, no hedging). Inspired by competitive prompt analysis.
- **Skills consolidation** — merged 20+ standalone skills into router skills (email, seo, cro, marketing, copywriting, plan-review, code-review). ~12,400 lines removed across 59 files.

## [0.2.59] - 2026-04-09

### Added

- **Per-job model override** — jobs can now specify a model (`--model haiku`, `--model sonnet`) that overrides the agent model and global config. Enables cost savings by routing simple jobs to cheaper models. Priority: job model > agent model > config model. Supports CLI (`nia job add/update --model <model>`) and MCP tools.
- **SDK upgrade to v0.2.97** — bumped from v0.2.74. Adds `terminal_reason` to job and chat results, showing exactly why an agent stopped (`completed`, `max_turns`, `aborted_tools`, `hook_stopped`, etc.). Surfaced in `nia job run` output, audit logs, and message metadata.
- **Beads-tasks skill expanded** — added core commands reference, workflow examples, and query/filter patterns

### Fixed

- **`nia job run` and `nia run` hang after completion** — background consolidation kept the event loop alive, preventing the process from exiting. Both commands now exit immediately after printing results.

## [0.2.58] - 2026-04-09

### Added

- **Optimization loop skill** — Karpathy Loop / autoresearch pattern as a reusable skill. Frozen contract + rubric, pairwise scoring, staged exploration, JSONL audit trail. Domain-agnostic.
- **Optimize skill** — orchestration layer for scheduling optimization runs against a measurable target.

### Tests

- **Scheduler integration tests** — one-shot auto-disable, `listDue` filtering (enabled + due only), `markRun` advancing `next_run_at`, invalid schedule error handling
- **Active engine tracking tests** — verifies `list()` no longer deletes stale entries, register upsert, `ping()` updates, `clearAll`
- **Test DB auto-creation** — shared `tests/db/setup.ts` creates `niahere_test` database automatically on first run

### Fixed

- **Multi-turn user messages not persisted** — only the first message per session was saved. Now saved before pushing to the stream.
- **Active-engine tracking broken for long tasks** — `list()` silently deleted entries older than 5 min. Long-running chats/jobs could vanish and get terminated.
- **Consolidation one-shot forever** — sessions were permanently marked as processed, preventing re-consolidation on new turns. Now uses a bounded message-count map.
- **DB tests hit production** — now auto-creates `niahere_test` database.
- **Backup exposed DB credentials via `ps`** — now passes password via `PGPASSWORD` env var.
- **Case-sensitive skill/agent dedup** — dedup is now case-insensitive.
- **False "telegram: unreachable" alerts** — health checks now retry 3× with backoff. Transient network blips no longer trigger the LLM recovery agent.

## [0.2.57] - 2026-04-07

### Added

- **Job working memory** — jobs are stateful by default. Each gets a persistent workspace at `~/.niahere/jobs/<name>/` with `state.md` injected into each run's prompt. Opt out with `--stateless yes`.

## [0.2.56] - 2026-04-07

### Added

- **AWS CLI skill** — reference guide for AWS CLI usage, auth troubleshooting (default profile vs SSO), and common commands for S3, DynamoDB, CloudWatch, Lambda, STS, IAM. Includes Kay-specific context (account, buckets, tables, region).

### Fixed

- **Slack image messages silently dropped** — `file_share` subtype was caught by a blanket subtype guard. Image pipeline was built but never reached. Now allowed through.

## [0.2.55] - 2026-04-05

### Added

- **Marketing execution skills** — added 5 skills from coreyhaines31/marketingskills: product-marketing-context (foundational context), copywriting, page-cro, seo-audit, and launch-strategy
- **Conversion funnel skills** — customer-research, competitor-alternatives, onboarding-cro, signup-flow-cro, churn-prevention
- **Outreach & content skills** — social-content, email-sequence, copy-editing, ai-seo, cold-email
- **Minimalist review skill** — decision audit tool from slavingia/skills (8-principle business decision framework)

## [0.2.54] - 2026-04-04

### Added

- **Google Workspace CLI skill** — reference guide for `gws` CLI setup, usage, multi-account config, and helper commands (Gmail, Drive, Calendar, Sheets, etc.)

## [0.2.52] - 2026-04-01

### Fixed

- **Concurrent job execution guard** — jobs that take longer than their interval no longer spawn duplicate instances. Scheduler skips if the previous run is still in progress, runs again as soon as it finishes.

### Added

- **Shared `parseArgs()` utility** — consistent flag parsing across all CLI commands. Supports `--flag value`, `--flag` (bool), `--no-flag`, `-h`/`--help`, `--` separator, and positional args.
- **`--help`/`-h` support** on all commands and subcommands (`nia --help`, `nia job --help`, etc.)
- **TTY detection** — colors and ANSI codes disabled when output is piped
- **`--prompt` and `--prompt-file`** flags for `nia job add` and `nia job update` — supports inline text, quoted strings, or reading from a file for long/multi-line prompts

### Changed

- **Documentation updated** — README.md and AGENTS.md brought up to date with all current commands, features, architecture, and release process. Fixed stale descriptions (Codex runner, memory on-demand, missing CLI files/commands/skills).
- `fail()` outputs to stderr instead of stdout
- Global help text reorganized into sections (Daemon, Chat, Jobs, Persona, Channels, System) with all commands listed
- `nia job add/update` refactored to use `parseArgs` instead of hand-rolled argv slicing
- Unknown commands/subcommands print error to stderr and exit 1

## [0.2.52] - 2026-04-01

### Fixed

- `nia job update --always` could only enable always-on, never disable it. Added `--no-always` flag.

## [0.2.51] - 2026-03-30

### Fixed

- **Schedule type mismatch can't happen anymore** — job create and update now validate that the schedule string matches the declared schedule_type (cron/interval/once). A mismatch throws a clear error instead of crashing the scheduler later.
- **`update_job` now supports `schedule_type`** — was silently ignored before, so Nia couldn't fix a mismatched job without raw SQL.

## [0.2.50] - 2026-03-30

### Fixed

- **Invalid cron expression crashes daemon** — a bad schedule (e.g. `0` in month field) on any job would crash `computeNextRun`, propagate as unhandled rejection, and kill the entire daemon. Now caught — job is auto-disabled with an error log instead.

## [0.2.49] - 2026-03-30

### Fixed

- Session metadata accumulation is now atomic SQL — no read-then-write race condition
- Session metadata accumulation is non-blocking — doesn't delay reply delivery

### Changed

- `nia chat` defaults to new session instead of continuing the last one. Use `--continue`/`-c` to resume.

## [0.2.48] - 2026-03-30

### Added

- **Message metadata** — JSONB column on messages storing cost_usd, turns, duration_ms, duration_api_ms, stop_reason, token usage, and per-model breakdown on every agent reply.
- **Session metadata** — JSONB column on sessions with aggregated totals: total_cost_usd, total_turns, total_duration_ms, total_tokens, models_used, channel. Accumulated on each reply.

## [0.2.47] - 2026-03-29

### Added

- **`runTask` wrapper** — standard way to run background agent tasks with ActiveEngine tracking and MCP tools. Consolidator, summarizer, and future background tasks use this instead of calling `runJobWithClaude` directly.
- **MCP tools for all jobs** — `runJobWithClaude` now passes MCP servers to the SDK, so cron jobs and background tasks get access to `add_memory`, `send_message`, `list_jobs`, etc.

### Changed

- Consolidator and summarizer refactored to use `runTask` — now visible in `nia status` as `_system/consolidator` and `_system/summarizer`.

## [0.2.46] - 2026-03-29

### Added

- **Session summaries for cross-session continuity** — when a chat session goes idle, generates a brief handoff note summarizing what was discussed. Last 3 summaries injected into the system prompt so new sessions have context about recent conversations.
- New `src/core/summarizer.ts` — lightweight summary generation on session idle
- New migration `009_session_summary` — adds `summary` column to sessions table

## [0.2.45] - 2026-03-29

### Added

- **Background memory consolidation** — automatic memory extraction when chat sessions go idle or jobs complete. Decouples memory formation from task execution using the same agent loop as cron jobs. The agent reviews the conversation transcript with full tool access and saves memories/rules via `add_memory`/`add_rule`. Inspired by hippocampal replay during sleep — the brain consolidates memories after the experience, not during.
- **Post-job consolidation** — job runs now trigger memory extraction on completion, so insights from cron jobs, monitoring tasks, and one-off runs are captured too. Self-referential jobs (`memory-consolidation`) are skipped to prevent infinite loops.
- New `src/core/consolidator.ts` — the extraction engine with transcript formatting, prompt construction, and session dedup guard.

## [0.2.44] - 2026-03-29

### Fixed

- **Idle timer kills active requests** — 10-minute idle timer from a previous reply would fire mid-request, killing the Claude subprocess and its subagents. `send()` now clears the idle timer, and `teardown()` refuses to kill if a request is pending.
- **Orphaned pending promise hangs forever** — if the Claude SDK stream ended without a `result` message (subprocess crash, idle timer kill), the Promise returned by `send()` would never resolve, permanently blocking the Slack/Telegram lock. Now detected and rejected with a clear error.
- **Slack reply send errors silently swallowed** — if `say()` failed in the error handler, the error was lost. Now `.catch()` added consistently.

### Added

- **Message delivery tracking** — new `delivery_status` column on messages (`pending` → `sent` / `failed`). Engine saves replies as `pending` before channel send; Slack/Telegram update to `sent` on success or `failed` on error. `Message.getUndelivered()` available for future retry logic.
- **Long-running request warning** — logs a warning (once) when an engine request has been running for 30+ minutes.

### Changed

- `loadIdentity` test updated to match current behavior (memory.md is now loaded)

## [0.2.43] - 2026-03-28

### Added

- `nia backup` — create compressed backup of config, persona files, and database (pg_dump)
- `nia backup list` — show existing backups with size and date
- Auto-backup before `nia update` for safety
- Auto-prune keeps last 10 backups

### Changed

- Memory (`memory.md`) now preloaded into every session alongside rules — was read-on-demand, which meant it rarely got used in quick exchanges
- Rewrote rules vs memory guidance with clearer decision criteria, concrete examples, and self-generated learning (Nia saves from its own reasoning, not just explicit user instructions)

## [0.2.42] - 2026-03-28

### Fixed

- Concurrent Slack messages crash daemon — MCP Protocol instance was shared across queries, causing "Already connected to a transport" fatal error. Each query now gets its own MCP server instance.

### Changed

- `nia channels on/off` applies immediately via SIGHUP — no restart required

## [0.2.41] - 2026-03-23

### Added

- Conversation history MCP tools: `list_sessions`, `search_messages`, `read_session` — agent can now browse, search, and read prior conversations
- Agent prompt updated to document conversation history access

## [0.2.40] - 2026-03-23

### Added

- Deterministic Postgres recovery in alive monitor — removes stale `postmaster.pid` and restarts service before falling back to LLM recovery agent

### Fixed

- Job status race condition — concurrent jobs clobbered each other's state file, causing false "error" status after daemon restart

## [0.2.39] - 2026-03-21

### Fixed

- fix: `nia stop` failed to kill daemon processes started with relative paths — `findDaemonPids()` pgrep pattern now matches both absolute and relative `src/cli.ts run` invocations

## [0.2.38] - 2026-03-20

### Added

- Agent support — role/domain-specialized AGENT.md files in `agents/` directories
- Agents passed to Claude Agent SDK as subagents for automatic delegation
- Jobs can reference agents via `--agent` flag (agent body becomes system prompt)
- `nia agent list` and `nia agent show` CLI commands
- `list_agents` MCP tool
- Example agents: marketer, senior-dev

## [0.2.37] - 2026-03-20

- fix: silence launchd log spam — exit 0 + debug-level log when another daemon is already running, use `SuccessfulExit` KeepAlive policy to prevent respawn loop
- fix: prevent Slack handler crash from killing daemon — catch `getState` failures, add `.catch()` to lock chain, normalize unhandled rejection reasons for proper logging

## [0.2.36] - 2026-03-19

- docs: rewrite README — add philosophy, "skills over features" contributing model, "What It Supports" section
- feat: `taskmaster` skill — completion guard that prevents premature task abandonment (adapted from blader/taskmaster)
- fix: prevent silent daemon crashes — add uncaughtException/unhandledRejection handlers with PID cleanup
- feat: `nia init` now auto-installs system service (launchd/systemd) for crash auto-restart
- fix: harden `getExecCommand()` fallback when `process.argv[1]` is undefined

## [0.2.35] - 2026-03-19

- feat: `yc-office-hours` skill — YC-style product diagnostic with startup and builder modes
- feat: `remotion` skill — best practices for programmatic video creation in React
- feat: `marketing-ideas`, `pricing-strategy`, `content-strategy`, `marketing-psychology` skills
- feat: `pptx` and `docx` skills — create, read, edit PowerPoint and Word documents
- update: `frontend-design` skill — merged Anthropic's design thinking, bolder aesthetic direction

## [0.2.34] - 2026-03-19

- feat: `nia job update` CLI command and `update_job` MCP tool
- feat: `read_memory` MCP tool — agent can recall saved memories on demand
- fix: proactive memory saving — Nia now auto-saves personal facts, travel plans, corrections
- fix: better error when adding a duplicate job (actionable message instead of raw SQL error)
- fix: human-readable durations across CLI (4m 15s instead of 254795ms)

## [0.2.33] - 2026-03-19

- feat: `read_memory` MCP tool — agent can recall saved memories on demand
- fix: prompt Nia to proactively save memories (personal facts, travel plans, corrections) without being asked

## [0.2.32] - 2026-03-19

- refactor: extract skills scanning into `src/core/skills.ts` — single source of truth
- feat: `nia skills` shows source tags, supports filtering (`nia skills project`, `nia skills nia`, etc.)

## [0.2.31] - 2026-03-19

- feat: `nia update` command — installs latest version and restarts daemon
- feat: `nia health` checks actual channel connectivity (API calls), not just token presence
- feat: alive monitor runs full health checks (DB, channels, config), not just DB heartbeat
- refactor: shared health checks in `src/core/health.ts` — single source of truth for CLI and alive monitor
- fix: alive monitor logs recovery report to daemon.log, sends agent's postmortem directly

## [0.2.30] - 2026-03-19

- simplify: alive monitor triggers recovery immediately, no threshold delay
- docs: add release flow checklist to AGENTS.md

## [0.2.29] - 2026-03-19

- feat: alive monitor — DB heartbeat with auto-reconnect, LLM recovery agent, and user notification
- feat: hot-reload watch channels via config.yaml mtime (no daemon restart needed)
- feat: watch keys must use `channel_id#name` format (removed legacy name resolution)
- feat: show nia version in `nia health` output
- fix: Slack — relaxed permissions (read ops open to all), reply in-thread by default, prefer relative timestamps

## [0.2.28] - 2026-03-18

- feat: enable/disable flag for watch channels (`enabled: true|false` in config, default true)
- feat: `nia watch` CLI — list, add, remove, enable, disable watch channels
- feat: `enable_watch_channel` / `disable_watch_channel` MCP tools
- feat: prefer relative timestamps over UTC in Slack messages
- fix: move relaxed permissions to Slack-only, keep Telegram strict (owner-only)
- fix: Slack reply routing — always reply in same thread, don't DM unless in DMs
- test: add tests for config runner/watch parsing, addMemory guards, watch channel tools

## [0.2.25] - 2026-03-18

- fix: relax channel permissions — anyone can ask read operations, only owner for destructive actions
- feat: `nia validate` command to check config.yaml for errors
- feat: support `channel_id#channel_name` format for watch channels (no API call needed)
- refactor: extract CLI formatting constants (icons, colors, spinner) into shared `utils/cli.ts`
- docs: add release cadence guidance to AGENTS.md

## [0.2.22] - 2026-03-18

- feat: Slack watch channels — per-channel proactive monitoring with configurable behavior prompts
- feat: `add_watch_channel` / `remove_watch_channel` MCP tools for agent self-config
- feat: download thread attachments (images, PDFs) from prior Slack thread messages
- feat: increase Slack thread context from 20 to 50 messages
- perf: disk-backed file cache for Slack attachments with metadata (`~/.niahere/tmp/attachments/`)
- fix: preserve MIME type on cached attachment disk hits (HEIC→JPEG transcoding was lost)
- fix: exclude archived channels from watch channel resolution
- fix: consistent 300 char limit in `add_memory` tool description

## [0.2.21] - 2026-03-18

- fix: simplify `nia job list` output to one line per job
- fix: close Claude SDK query handle after job completes (prevents lingering subprocesses)
- fix: harden `add_memory` to reject log dumps, transcripts, and duplicates
- feat: add `nia rules` and `nia memory` CLI commands (show/reset)

## [0.2.20] - 2026-03-18

- feat: add Claude Agent SDK as default job runner with codex fallback (`runner: claude|codex` in config)
- feat: add gh-stamp skill for PR approval comments

## [0.2.19] - 2026-03-17

- feat: add `rules.md` and `add_rule`/`add_memory` MCP tools
- fix: handle backtick-wrapped `[NO_REPLY]` sentinel in Slack channel

## [0.2.18] - 2026-03-16

- feat: add `nia health`, `logs --channel` filter, `chat --channel` simulate
- fix: resource leaks and data safety (review findings)
- fix: observability, validation, safety improvements
- perf: start and stop channels in parallel

## [0.2.17] - 2026-03-15

- feat: add frontend-design skill, anti-AI-slop + code quality rules to prompts
- refactor: extract shared standards into mode-common prompt
- refactor: move security and permissions to channel-common prompt

## [0.2.16] - 2026-03-15

- docs: add CLAUDE.md, add test coverage expectation to AGENTS.md

## [0.2.15] - 2026-03-14

- feat: improve system prompts with Codex-inspired best practices

## [0.2.14] - 2026-03-14

- Initial public release
