import type { AgentBackend } from "./types";
import type { ChainEntry } from "./chain";
import { PROVIDERS, providerSpec, type Capabilities, type ProviderName } from "./providers";
import { getConfig } from "../utils/config";
import { planChain, type ChainDeps } from "./models";

/** The ONE place backend identity is resolved. */
const backends = new Map<ProviderName, AgentBackend>();
let override: AgentBackend | null = null;
let chainOverride: ChainEntry[] | null = null;

export function getBackend(name: ProviderName = "claude"): AgentBackend {
  if (override) return override;
  const existing = backends.get(name);
  if (existing) return existing;
  const spec = providerSpec(name);
  if (!spec) throw new Error(`unknown provider ${name}`);
  const backend = spec.open();
  backends.set(name, backend);
  return backend;
}

/** Test seam: force `getBackend()` to return a specific backend; null resets. */
export function setBackend(backend: AgentBackend | null): void {
  override = backend;
}

/** Test seam: force `resolveChain()` to return a specific chain; null resets. */
export function setBackendChain(chain: ChainEntry[] | null): void {
  chainOverride = chain;
}

export function isAvailable(provider: ProviderName): boolean {
  return providerSpec(provider)?.available() ?? false;
}

export type { ChainDeps };

export function buildChain(
  model: string,
  fallbackModels: string[],
  deps: ChainDeps = { available: isAvailable },
): ChainEntry[] {
  return planChain(model, fallbackModels, deps).map((ref) => ({
    backend: getBackend(ref.provider),
    model: ref.model,
  }));
}

/** `requires` narrows the chain to providers that can actually serve the turn. */
export function resolveChain(requires?: Partial<Capabilities>): ChainEntry[] {
  if (chainOverride) return chainOverride;
  if (override) return [{ backend: override }];
  const cfg = getConfig();
  return buildChain(cfg.model, cfg.fallback_models, { available: isAvailable, requires });
}

export { PROVIDERS };
