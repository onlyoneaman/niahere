import type { BackendName } from "../types/config";
import type { AgentBackend } from "./types";
import { claudeAuthStatus, codexAuthStatus, geminiAuthStatus, type AuthReader, type AuthStatus } from "./auth";
import { ClaudeBackend } from "./backends/claude";
import { CodexBackend } from "./backends/codex";
import { GeminiBackend, geminiAvailable } from "./backends/gemini";
import { codexAvailable } from "./catalog";

export type ProviderName = BackendName;

/**
 * What a provider can be asked to do. `planChain` narrows on the ones a turn
 * genuinely needs — a schema-bearing turn must not reach a provider that would
 * answer in prose and call it a result — and health reports the rest, so what a
 * failover costs is visible before it happens.
 */
export interface Capabilities {
  /** Runs `AgentSessionContext.subagents` as real sub-agents. */
  subagents: boolean;
  /** Enforces `AgentSessionContext.outputSchema` and returns a validated object. */
  outputSchema: boolean;
}

/**
 * How a provider can authenticate, best lane first.
 *
 * `vendor_login` is the CLI's own cached sign-in — the daemon does not hand it
 * over, it inherits it. That is the only subscription lane Gemini has, and it
 * is why the lane is named rather than treated as the absence of one.
 */
export interface AuthLane {
  kind: "oauth_token" | "api_key" | "vendor_login";
  billing: "subscription" | "metered";
  /** The variable the CLI reads the credential from. Absent for `vendor_login`. */
  envVar?: "CLAUDE_CODE_OAUTH_TOKEN" | "ANTHROPIC_API_KEY" | "GEMINI_API_KEY";
  /** Where config can supply it. Absent for `vendor_login`. */
  configKey?: "anthropic_oauth_token" | "anthropic_api_key" | "gemini_api_key";
}

/**
 * One provider, in one place. Everything that used to be a switch on the
 * provider name — availability, auth reading, model ownership, which adapter to
 * build — is a field here, so adding a provider is adding a record.
 */
export interface ProviderSpec {
  readonly id: ProviderName;
  /** Names that select this provider and let it pick its own model. */
  readonly bareNames: readonly string[];
  readonly lanes: readonly AuthLane[];
  readonly capabilities: Capabilities;
  /** Whether it can run on this host at all. */
  readonly available: () => boolean;
  readonly authStatus: (now?: number, reader?: AuthReader) => AuthStatus;
  readonly open: () => AgentBackend;
}

/** Order of the implicit cross-provider tail. */
export const PROVIDERS: readonly ProviderSpec[] = [
  {
    id: "claude",
    bareNames: ["claude", "default"],
    lanes: [
      { kind: "oauth_token", billing: "subscription", envVar: "CLAUDE_CODE_OAUTH_TOKEN", configKey: "anthropic_oauth_token" },
      { kind: "api_key", billing: "metered", envVar: "ANTHROPIC_API_KEY", configKey: "anthropic_api_key" },
      { kind: "vendor_login", billing: "subscription" },
    ],
    capabilities: { subagents: true, outputSchema: true },
    available: () => true,
    authStatus: claudeAuthStatus,
    open: () => new ClaudeBackend(),
  },
  {
    id: "codex",
    bareNames: ["codex"],
    lanes: [{ kind: "vendor_login", billing: "subscription" }],
    capabilities: { subagents: false, outputSchema: true },
    available: codexAvailable,
    authStatus: codexAuthStatus,
    open: () => new CodexBackend(),
  },
  {
    id: "gemini",
    bareNames: ["gemini"],
    // Google closed the cached-sign-in lane to individual tiers on 2026-06-18,
    // so the metered key leads and vendor_login is the organisation-licence one.
    lanes: [
      { kind: "api_key", billing: "metered", envVar: "GEMINI_API_KEY", configKey: "gemini_api_key" },
      { kind: "vendor_login", billing: "subscription" },
    ],
    // gemini has no --output-schema; structured output is upstream issue #8022.
    capabilities: { subagents: false, outputSchema: false },
    available: geminiAvailable,
    authStatus: geminiAuthStatus,
    open: () => new GeminiBackend(),
  },
];

export function providerSpec(id: ProviderName): ProviderSpec | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
