# Directory Structure

Annotated file tree for `niahere`. Split out of [AGENTS.md](../AGENTS.md), which keeps the domain-level summary.


```
src/
  cli/
    index.ts             # Entry point, command routing
    job.ts               # Job subcommands (list, show, status, add, update, run, log)
    agent.ts             # Agent subcommands (list, show)
    employee.ts          # Employee subcommands (add, list, show, pause, resume, remove, approvals)
    channels.ts          # Channel CLI commands (send, telegram, slack)
    phone.ts             # Phone subcommands (status, call) — outbound voice smoke-test
    self.ts              # Persona commands (rules, memory)
    watch.ts             # Slack watch channel management
    status.ts            # Status command output
    active.ts            # Active engine count/detail output
    model.ts             # Global model show/set shortcut
  core/
    daemon.ts            # Daemon lifecycle, service-aware restart, startup guard
    runner.ts            # Job execution via Claude Agent SDK query() + MCP tools; optional Codex CLI
    agents.ts            # Agent scanner — scanAgents(), getAgentsSummary(), getAgentDefinitions()
    scheduler.ts         # Job scheduling, due-time queries, cron/interval/once
    consolidator.ts      # Background memory extraction from chat sessions
    summarizer.ts        # Session summary generation for cross-session continuity
  chat/
    engine.ts            # Chat engine — Claude SDK query(), sessions, streaming
    identity.ts          # Persona loading, skill scanning, system prompt assembly
    repl.ts              # Terminal REPL chat interface
  channels/
    index.ts             # Register, start/stop all channels (incl. shared Twilio server stop)
    registry.ts          # Channel factory registry
    telegram.ts          # Telegram bot (grammY) — typing indicator
    slack.ts             # Slack bot (Bolt, Socket Mode) — thinking emoji, thread awareness
    sms.ts               # SMS via Twilio — inbound webhook → engine → REST reply
    whatsapp.ts          # WhatsApp via Twilio (Sandbox default) — enforces 24h customer-service window
    twilio/              # Shared by phone/sms/whatsapp — server, signature, REST, middleware
      server.ts          # Bun HTTP+WS server + signature/dedup/rate-limit middleware + route registry
      signature.ts       # X-Twilio-Signature HMAC-SHA1 validator
      rest.ts            # placeCall, sendMessage
      dedup.ts           # TTL set for MessageSid/CallSid dedup (Twilio retries)
      rate-limit.ts      # Sliding-window per-key limiter (default 30/min)
    phone/               # Voice — Twilio Voice + OpenAI Realtime bridge
      index.ts           # Channel class; registers routes on shared TwilioWebhookServer
      twiml.ts           # TwiML XML response builders
      relay.ts           # Twilio Media Streams ↔ OpenAI Realtime audio bridge
      instructions.ts    # System-prompt builders (inbound/outbound)
      tools.ts           # consult_claude/send_telegram/save_memory/end_call (model-callable)
      consult.ts         # Single-shot Claude escape hatch for reasoning-heavy turns
  commands/
    init.ts              # Interactive setup wizard (db, channels, persona, agents, active hours)
    service.ts           # OS service registration (launchd/systemd), service-aware restart
    db.ts                # Database setup (install postgres, create db, migrate)
    backup.ts            # Backup creation (config + persona + pg_dump), auto-prune
    validate.ts          # Config validation
    health.ts            # Health checks (daemon, db, channels, config)
    health-db.ts         # Database-specific health check
  db/
    connection.ts        # Lazy postgres init, withDb() helper
    migrate.ts           # SQL migration runner
    migrations/          # Numbered .ts migration files
    seed.ts              # DB seed script
    models/
      job.ts             # Job CRUD + pg_notify on mutations
      message.ts         # Chat message storage + room stats
      session.ts         # Session tracking
      active_engine.ts   # Active engine registry
  agent/                 # Harness-agnostic execution seam
    types.ts             # AgentBackend/AgentSession/AgentEvent contracts
    models.ts            # Model name → provider resolution
    chain.ts             # ChainEntry + ChainCursor (advance one / skip provider)
    registry.ts          # Backend singletons, buildChain/resolveChain
    failure.ts           # Failure classification (status first, prose fallback)
    health.ts            # Process-wide provider cooldown
    mcp-endpoint.ts      # Loopback HTTP MCP endpoint for CLI backends
    message-stream.ts    # Turn queue feeding the Claude SDK query()
    backends/
      claude.ts          # In-process Claude Agent SDK adapter
      claude-normalize.ts# SDK messages → AgentEvent
      codex.ts           # `codex exec --json` subprocess adapter
      codex-normalize.ts # Codex JSONL → AgentEvent
  mcp/
    index.ts             # MCP factory (per-query Protocol instances)
    server.ts            # In-process SDK server built from NIA_TOOLS
    gate.ts              # Per-run budget for side-effect tools
    tools/
      table.ts           # The single tool table (both transports)
      types.ts           # NiaTool shape
  prompts/
    index.ts             # Prompt loading and interpolation
    environment.md       # Environment/config/memory prompt template
    mode-chat.md         # Chat mode instructions
    mode-job.md          # Job mode instructions
    channel-slack.md     # Slack-specific rules (formatting, security, thread judgement)
    channel-telegram.md  # Telegram-specific rules
  types/                 # Cross-cutting types shared by several modules
                         # (module-local types live beside their module)
    index.ts             # Barrel export
    enums.ts             # JobStatus (active/disabled/archived), ScheduleType, Mode, AttachmentType, ChannelName
    config.ts            # Config, ChannelsConfig, TelegramConfig, SlackConfig
    paths.ts             # Paths interface
    attachment.ts        # Attachment interface
    audit.ts             # AuditEntry, JobState, CronState
    job.ts               # JobInput, JobResult
    engine.ts            # SendResult, ChatEngine, EngineOptions, callbacks
    channel.ts           # Channel, ChannelFactory
    chat-state.ts        # ChatState (shared between channel implementations)
    message.ts           # SaveMessageParams, RoomStats, RecentMessage
  constants/
    index.ts             # DEFAULT_DATABASE_URL + barrel
    attachment.ts        # MAX_ATTACHMENT_SIZE, IMAGE_MIMES, JPEG_QUALITY
  utils/
    config.ts            # Config loading, readRawConfig(), updateRawConfig()
    paths.ts             # Path resolution from NIA_HOME
    cli.ts               # CLI helpers (fail, parseArgs, pickFromList, TTY-aware colors)
    errors.ts            # errMsg() helper
    log.ts               # Pino logger
    logger.ts            # JSONL audit log + cron state file
    time.ts              # Local timezone formatting
    duration.ts          # Duration string parsing
    attachment.ts        # classifyMime, validateAttachment, prepareImage
defaults/
  self/                  # Template files for nia init (identity, soul, owner, memory)
  channels/
    slack-manifest.json  # Slack app manifest with all required scopes
agents/
  marketer/AGENT.md      # Marketing specialist agent
  senior-dev/AGENT.md    # Senior developer agent
skills/                  # 40+ skills — run `nia skills` for full list
  nia-image/             # Visual identity generation skill (Gemini)
  image-generation/      # General-purpose image generation (OpenAI + Gemini)
  llms-txt/              # Create/improve llms.txt for LLM-aware content indexing
  programmatic-seo/      # Plan/audit scalable programmatic SEO systems
  pr-reviewer/           # Language-aware PR review
  slack/                 # Slack messaging primitives
  docx/                  # Word document generation
  pptx/                  # PowerPoint generation
  ...
tests/
  agent/                 # Backend, chain, resolver, failure, health tests
  core/                  # Daemon, runner, scheduler tests
  chat/                  # Identity, engine tests
  channels/              # Channel registry tests
  db/                    # Model tests
  mcp/                   # MCP tool tests
  prompts/               # Prompt loading tests
  types/                 # Attachment utility tests
  utils/                 # Config, paths, time, format tests
```
