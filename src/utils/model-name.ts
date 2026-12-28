const OLD_NAMES: [RegExp, string][] = [
  [/^(sonnet|opus|opusplan|haiku)$/i, "claude"],
  [/^claude[-.]/i, "claude"],
  [/^(gpt|o[134]|codex)[-.]/i, "codex"],
  [/^gemini[-.]/i, "gemini"],
];

/**
 * Before 0.6.0 a model was written without its provider ("sonnet",
 * "gpt-5.6-sol"). Configs and jobs still hold those names, so they are turned
 * into `provider/model` refs where they are read. `resolveModel` stays strict:
 * a name not listed here is returned as written and resolves to nothing.
 */
export function canonicalModelName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.includes("/")) return trimmed;
  const provider = OLD_NAMES.find(([pattern]) => pattern.test(trimmed))?.[1];
  return provider ? `${provider}/${trimmed}` : trimmed;
}
