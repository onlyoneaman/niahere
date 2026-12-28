import { PROVIDERS, providerSpec, type Capabilities, type ProviderName } from "./providers";

/** Model → provider resolution. A name is a canonical `provider/model` ref or a
 *  bare provider name; nothing is inferred from the model id itself. */

export type { ProviderName };

export interface ModelRef {
  provider: ProviderName;
  /** Absent → let the provider pick. */
  model?: string;
}

/** Order of the implicit cross-provider tail. */
export const PROVIDER_ORDER: readonly ProviderName[] = PROVIDERS.map((p) => p.id);

/**
 * `provider/model`, `provider/` or a bare provider name. Null when no provider
 * owns the name: guessing from the model id is what let one provider's model id
 * reach another, and a wrong guess is a turn spent finding out.
 */
export function resolveModel(name: string): ModelRef | null {
  const trimmed = name.trim();
  const slash = trimmed.indexOf("/");
  const head = (slash > 0 ? trimmed.slice(0, slash) : trimmed).toLowerCase();
  const spec = PROVIDERS.find((p) => p.id === head || p.bareNames.includes(head));
  if (!spec) return null;
  if (slash < 0) return { provider: spec.id };
  const model = trimmed.slice(slash + 1).trim();
  return model ? { provider: spec.id, model } : { provider: spec.id };
}

export function providerDefault(provider: ProviderName): ModelRef {
  return { provider };
}

export interface ChainDeps {
  available: (provider: ProviderName) => boolean;
  /** Capabilities the turn needs. A provider that cannot serve one is skipped
   *  rather than allowed to answer without it. */
  requires?: Partial<Capabilities>;
}

function serves(provider: ProviderName, requires: Partial<Capabilities> | undefined): boolean {
  const spec = providerSpec(provider);
  if (!spec) return false;
  if (!requires) return true;
  return Object.entries(requires).every(([cap, needed]) => !needed || spec.capabilities[cap as keyof Capabilities]);
}

/**
 * The ordered attempts a chain will make, as model refs — no backends built, so
 * this is safe to call from anywhere that only wants to inspect the plan.
 *
 * Providers the config never named are appended with their default model, so a
 * bare config still has somewhere to go — but only if they can run here. A name
 * that resolves to nothing is dropped, since there is no provider to send it
 * to; `nia validate` and the health check are what report it.
 */
export function planChain(model: string, fallbackModels: string[], deps: ChainDeps): ModelRef[] {
  const configured = [model, ...fallbackModels].map(resolveModel).filter((r): r is ModelRef => r !== null);
  const named = new Set(configured.map((r) => r.provider));
  const implicit = PROVIDER_ORDER.filter((p) => !named.has(p) && deps.available(p)).map(providerDefault);

  const seen = new Set<string>();
  const plan: ModelRef[] = [];
  for (const ref of [...configured, ...implicit]) {
    if (!serves(ref.provider, deps.requires)) continue;
    const key = `${ref.provider}:${ref.model ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    plan.push(ref);
  }
  return plan;
}

/** `provider:model` for logs and health output. */
export function describeRef(ref: ModelRef): string {
  return `${ref.provider}:${ref.model ?? "default"}`;
}
