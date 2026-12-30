# AGENTS.md

## Project Overview

**nia** is a personal AI assistant daemon powered by Claude. It runs scheduled jobs, provides terminal/Telegram/Slack chat, and manages a persona system with on-demand memory and visual identity.

- **Runtime:** Bun.js
- **Package:** `niahere` on npm
- **CLI:** `nia`
- **AI:** `@anthropic-ai/claude-agent-sdk` (chat and jobs); optional Codex CLI runner
- **Database:** PostgreSQL (via `postgres` driver)
- **Image generation:** OpenAI + Gemini API (optional)
- **Author:** Aman (amankumar.ai)

## Directory Structure

- `src/cli/` — command routing and every `nia <subcommand>` entry point
- `src/core/` — daemon, scheduler, runner, health, alive monitor, consolidator, finalizer
- `src/chat/` — session engine and identity loading
- `src/channels/` — one directory per channel; `common/` holds the cross-channel reply and coalescing rules
- `src/agent/` — harness-agnostic execution seam; `backends/` adapts the Claude SDK and codex
- `src/db/` — connection, numbered migrations, models
- `src/mcp/` — MCP server and tools
- `src/prompts/` — prompt construction
- `defaults/` — templates copied by `nia init`
- `agents/`, `skills/` — scanned specialist definitions; scan order is under Key Patterns
- `tests/` — mirrors `src/`

Full annotated tree: [docs/directory-structure.md](docs/directory-structure.md)

## Config

All config lives in `~/.niahere/config.yaml` with nested channel structure:

```yaml
database_url: postgres://localhost:5432/niahere
model: claude/sonnet             # provider/model; a bare provider name lets it pick
fallback_models: [codex/gpt-6.2-sol, gemini]   # optional; tried in order
timezone: Asia/Calcutta
log_level: info
gemini_api_key: ...
openai_api_key: ...
providers:                       # optional; per-provider auth lane
  gemini:
    auth: api_key                # default when a key is set. vendor_login (the cached Google
                                 # sign-in) is org-licence only: Google closed it to individual
                                 # tiers on 2026-06-18
active_hours:
  start: "11:00"
  end: "02:00"
session_finalization:
  enabled: true
  memory_consolidation: true
  summaries: true
channels:
  enabled: true
  default: telegram
  telegram:
    enabled: true
    bot_token: ...
    chat_id: 123456789
    open: false
  slack:
    enabled: true
    bot_token: xoxb-...
    app_token: xapp-...
    dm_user_id: U0123456789
```

Env vars override config: `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `SLACK_CHANNEL_ID`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `LOG_LEVEL`, `TWILIO_SID`, `TWILIO_SECRET`, `TWILIO_AUTH_TOKEN`, `PHONE_FROM_NUMBER`, `PRIMARY_PHONE_USER`, `PUBLIC_BASE_URL`, `PHONE_PORT`, `PHONE_ALLOWLIST`, `PHONE_VOICE`, `PHONE_REALTIME_MODEL`, `SMS_FROM_NUMBER`, `WHATSAPP_FROM_NUMBER`.

Config can be managed via CLI: `nia config list`, `nia config get <key>`, `nia config set <key> <value>`. Supports dot notation for nested keys (e.g. `channels.default`). Use `nia channels off telegram` or `nia channels off slack` to disable a single configured channel without removing credentials.

## Build & Test

```bash
bun install            # Install dependencies
npm run test           # Typecheck + run all tests
npm run test:bun       # Run tests only (skip typecheck)
npm run typecheck      # TypeScript type check only
bun run dev            # Run daemon in foreground
```

Test isolation: tests set `NIA_HOME` env var to a temp dir and call `resetConfig()` in cleanup. DB tests use a shared `tests/db/setup.ts` that auto-creates a `niahere_test` database and points config at it. Any test that reaches the database must call `setupTestDb()`; under `bun test` a connection to a database not named `*_test` is refused, and nia's home is a temp folder unless the test sets `NIA_HOME`.

**Keep tests up to date.** When adding, changing, or removing functionality, add, update, or remove the corresponding tests. Good test coverage is expected — don't skip tests for new code paths.

## Code Organization

- **Types** in `src/types/` — all interfaces, type aliases, enums. No functions or constants.
- **Constants** in `src/constants/` — all constant values. No functions or types.
- **Utils** in `src/utils/` — shared utility functions. Import types from `../types`.
- **Prompts** in `src/prompts/` — markdown templates + loader. Interpolated at runtime.
- Import types directly from `../types`, functions from their module. No re-export chains.

## Key Patterns

Full reasoning, grouped by domain: [docs/key-patterns.md](docs/key-patterns.md)

- [Jobs and scheduling](docs/key-patterns.md#jobs-and-scheduling) — lazy DB, LISTEN/NOTIFY, job status and execution, model routing
- [Agent and providers](docs/key-patterns.md#agent-and-providers) — model chain, failover, credentials, cost vs estimate
- [Channels and replies](docs/key-patterns.md#channels-and-replies) — coalescing, supersession, sentinels, Slack watch
- [Memory and persona](docs/key-patterns.md#memory-and-persona) — disclosure window, secret veto, two-stage promotion
- [Daemon and health](docs/key-patterns.md#daemon-and-health) — lifecycle, active-engine lease, health checks, alive monitor
- [Environment and conventions](docs/key-patterns.md#environment-and-conventions) — paths, agents, skills, context injection

### Non-negotiables

Each of these exists because the alternative already broke something. Reasoning is in the linked section.

- **Never apply the memory disclosure window to `rules.md`** — "rules are verbs and an unloaded rule is not followed"
- **Match secrets on the issuer's format**, "never on words like `key` or `token`" — the agent must stay able to discuss credentials. "Any new durable write path gets this guard too."
- **Never add a second sentinel parser** — "there were two once and they disagreed"
- **One lock per engine** — "two locks guarding one engine is a race, not a safeguard"
- **Never retry a `pending` delivery** — the row proves a send was started, not that it failed, so a retry double-sends
- **Channels register explicitly** — "No side-effect imports."
- **Never ping the active-engine lease from a timer** — a timer outlives the turn it describes. "Keep `PING_INTERVAL_MS` well under `STALE_AFTER_MS`"
- **Never invent a model rate** — an unpriced model stays unpriced; "do not invent a rate to fill the gap"
- **Read codex expiry from `access_token`, never `id_token`** — `id_token` lapses hourly and reports false alarms on healthy installs
- **A lapsed access token "must never be a failure"** — only an expiring refresh token is terminal
- **"Backends must never report a failure without a cause"** — cause-less messages are treated as a class so they still fail over
- **"An unreadable catalog reports nothing rather than a false alarm."**
- **Jobs never flow through the global memory pipeline** — "Routing job output through global memory caused layer violations."
- **No caller sets `outputSchema` yet** — "Before the first consumer, give the engine a human-readable content to persist."

## Employee System

Employees are persistent co-founders scoped to projects — not just role prompts like agents, but full identities with their own memory, goals, decisions, and org chart position.

### Directory Structure

Each employee lives in `~/.niahere/employees/<name>/` with:

- `EMPLOYEE.md` — identity file with YAML frontmatter (`name`, `project`, `repo`, `role`, `model`, `status`, `maxSubEmployees`) followed by freeform identity/personality
- `memory.md` — employee-specific memory
- `goals.md`, `decisions.md` — tracked per-employee
- Org chart position (who reports to whom)

### Lifecycle

`onboarding` → `active` → `paused`

- **onboarding** — initial setup, identity being defined
- **active** — fully operational, can run jobs and chat
- **paused** — temporarily inactive, retains all state

### CLI

```
nia employee add          # Create a new employee
nia employee list         # List all employees
nia employee show <name>  # Show employee details
nia employee pause <name> # Pause an employee
nia employee resume <name># Resume a paused employee
nia employee remove <name># Remove an employee
nia employee approvals    # Manage pending approvals
nia employee <name>       # Chat as employee (shorthand)
```

### Chat Integration

Unified flags: `nia chat --employee <name>`, `nia chat --agent <name>`, `nia chat --job <name>`. Employee identity loads into the session and takes precedence over agent identity when both are present.

### Job Integration

Jobs can be assigned to employees via `--employee` on CLI or `employee` parameter in MCP tools (`add_job`, `update_job`). When a job has both an employee and an agent, the employee identity takes precedence.

## Architecture Docs

- **[DOCTRINES.md](DOCTRINES.md)** — core philosophy: atomic tools, prompts as features, emergent capability
- **[MULTI_AGENT_PHILOSOPHY.md](MULTI_AGENT_PHILOSOPHY.md)** — why single-agent with skills/jobs beats multi-agent orchestration, backed by research

## Code Style

- TypeScript, strict mode, ESNext target
- Semicolons required
- Imports: node builtins first, then deps, then local. Static imports by default — `await import()` is only for genuine CLI lazy-loading or breaking a cycle, never for node builtins.
- Types: cross-cutting ones in `src/types/`; a type used by one module lives with that module. Constants in `src/constants/`, utils in `src/utils/`.
- Local timestamps via `localTime()` — never raw `toISOString()` for display
- Errors: `errMsg(err)` to read a message, `asError(err)` to normalize before rethrowing. Never hand-roll `err instanceof Error ? ... : String(err)`.
- Best-effort work that must not fail the caller uses `ignore(promise, "what it was")` — never `.catch(() => {})`. A swallowed failure has to leave a trace, or a persistent one is invisible.
- A log line must not claim something happened unless the write that made it happen succeeded.

## Releasing

**Release cadence:** Don't release with every small change. Batch changes and ask for confirmation before releasing. Only release when explicitly asked or when there are meaningful changes worth a version bump.

**Release flow:**

1. Ensure all changes are committed and tests pass (`npm run test`)
2. Move `[Unreleased]` items in `CHANGELOG.md` under a new version header (e.g. `## [0.2.50] - YYYY-MM-DD`)
3. `npm version patch --no-git-tag-version`
4. Commit changelog + package.json version bump together
5. `npm publish && git push`
6. Verify: `npm view niahere version` should show the new version

Users update on other machines with `nia update` (installs latest + auto-restarts daemon if running).

## Keeping Docs Updated

When making changes, keep these files in sync:

- **AGENTS.md** — update when: changing config schema, or adding an invariant that must hold in every session
- **docs/key-patterns.md** — update when: adding a key pattern
- **docs/directory-structure.md** — update when: adding/moving files
- **README.md** — update when: adding/changing CLI commands, features, setup steps
- **Prompts** (`src/prompts/*.md`) — update when: changing channel behavior, formatting rules, security policies
- **CHANGELOG.md** — add to `[Unreleased]` with every commit that adds a feature, fixes a bug, or changes behavior. Move items under new version header when releasing. **Style: `- **Bold title** — one sentence explaining impact. Max two sentences.`** No implementation details, no file paths, no internal forensics — those belong in the commit message. If you need more than two sentences, you're writing docs, not a changelog entry.
- **CLI help text** (`src/cli/index.ts` default case) — update when: adding/renaming subcommands
- **Slack manifest** (`defaults/channels/slack-manifest.json`) — update when: adding Slack API features

Run `npm run test` after changes to catch type errors and broken imports.
