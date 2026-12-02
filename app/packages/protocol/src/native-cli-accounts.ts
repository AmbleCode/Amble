/** Explicit native adapters; arbitrary ACP and plugin authentication stays provider-owned. */
export const NATIVE_ACCOUNT_PROVIDERS = [
  "codex",
  "claude",
  "gemini",
  "copilot",
  "pi",
  "omp",
  "opencode",
] as const;
export type NativeAccountProvider = (typeof NATIVE_ACCOUNT_PROVIDERS)[number];

export const NATIVE_ACCOUNT_LABELS: Record<NativeAccountProvider, string> = {
  codex: "Codex",
  claude: "Claude",
  gemini: "Gemini CLI",
  copilot: "Copilot",
  pi: "Pi",
  omp: "Oh My Pi",
  opencode: "OpenCode",
};

export function isNativeAccountProvider(value: string): value is NativeAccountProvider {
  return NATIVE_ACCOUNT_PROVIDERS.some((provider) => provider === value);
}

export function requiresNativeAccountService(provider: NativeAccountProvider): boolean {
  return provider === "pi" || provider === "omp" || provider === "opencode";
}

/** Store names are implementation details; the two OpenCode pools are products. */
const NATIVE_ACCOUNT_SERVICE_NAMES: Partial<Record<NativeAccountProvider, Record<string, string>>> =
  {
    opencode: {
      "opencode-go": "Go",
      opencode: "Zen",
      "opencode-zen": "Zen",
    },
  };

export function nativeAccountGroupLabel(source: string): string {
  const [, provider = "", service] = source.split(":");
  const label = isNativeAccountProvider(provider) ? NATIVE_ACCOUNT_LABELS[provider] : provider;
  const namedService = isNativeAccountProvider(provider)
    ? NATIVE_ACCOUNT_SERVICE_NAMES[provider]?.[service ?? ""]
    : undefined;
  if (namedService) return `${label} ${namedService} accounts`;
  return `${label}${service ? ` · ${service}` : ""} accounts`;
}
