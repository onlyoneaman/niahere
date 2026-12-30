/**
 * Published API list rates, USD per million tokens.
 *
 * Codex signed in with a ChatGPT plan bills no tokens — the subscription covers
 * it. So anything derived here is an estimate of what the same work would have
 * cost on the API, and it is kept strictly apart from reported cost: a bill and
 * a projection must never be summed into one number.
 *
 * It earns its place anyway. Codex reporting no cost meant a total Claude
 * outage read as weekly spend falling $552 → $0.00, which looks like thrift
 * rather than failure. An estimate makes the traffic visible in the one unit
 * anybody watches.
 *
 * Standard short-context rates from developers.openai.com/api/docs/pricing,
 * checked 31 Dec 2026. Requests over the long-context threshold bill higher, so
 * the estimate is low for those. Retired models stay for past usage.
 * A model with no published rate stays unpriced rather than being valued at
 * zero — the whole point is not to invent a number.
 */

export interface TokenRate {
  /** USD per million uncached input tokens. */
  input: number;
  /** USD per million cache-read tokens. */
  cachedInput: number;
  /** USD per million output tokens. */
  output: number;
  /** USD per million cache-write tokens. */
  cacheWrite: number;
}

export const CODEX_RATES: Readonly<Record<string, TokenRate>> = {
  "gpt-6.3-astra": { input: 8, cachedInput: 0.4, output: 40, cacheWrite: 10 },
  "gpt-6.2-astra": { input: 8, cachedInput: 0.4, output: 40, cacheWrite: 10 },
  "gpt-6.2-sol": { input: 2, cachedInput: 0.1, output: 10, cacheWrite: 2.5 },
  "gpt-6.1-terra": { input: 1, cachedInput: 0.05, output: 5, cacheWrite: 1.25 },
  "gpt-6.1-sol": { input: 2, cachedInput: 0.1, output: 10, cacheWrite: 2.5 },
  "gpt-6-astra": { input: 10, cachedInput: 1, output: 50, cacheWrite: 12.5 },
  "gpt-6-sol": { input: 2, cachedInput: 0.2, output: 10, cacheWrite: 2.5 },
  "gpt-6-luna": {
    input: 0.1,
    cachedInput: 0.01,
    output: 0.5,
    cacheWrite: 0.125,
  },
  "gpt-5.6-sol": { input: 5, cachedInput: 0.5, output: 30, cacheWrite: 6.25 },
  "gpt-5.6-terra": { input: 2, cachedInput: 0.2, output: 12, cacheWrite: 2.5 },
  "gpt-5.6-luna": {
    input: 0.2,
    cachedInput: 0.02,
    output: 1.2,
    cacheWrite: 0.25,
  },
};

export interface TokenCounts {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
}

const PER_MILLION = 1_000_000;
const num = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;

export function rateFor(model: string | undefined | null): TokenRate | null {
  const key = (model ?? "").trim().toLowerCase();
  return CODEX_RATES[key] ?? null;
}

/**
 * What these tokens would have cost on the API, or null when the model has no
 * published rate — including the bare `codex`/`default` entry, where nobody
 * recorded which model actually answered.
 */
export function estimateCodexCost(
  model: string | undefined | null,
  usage: TokenCounts,
): number | null {
  const rate = rateFor(model);
  if (!rate) return null;
  const usd =
    (num(usage.inputTokens) * rate.input +
      num(usage.cacheReadInputTokens) * rate.cachedInput +
      num(usage.outputTokens) * rate.output +
      num(usage.cacheCreationInputTokens) * rate.cacheWrite) /
    PER_MILLION;
  return usd;
}
