import type { ModelLendingEligibility } from "@getpaseo/protocol/model-lending";

/** Policy output carries the saved name; the wire entry omits it (see `eligibilityLabels`). */
export type ModelLendingEligibilityEntry = ModelLendingEligibility & { label?: string };
export type ModelLendingEligibilityPolicy = () => ModelLendingEligibilityEntry[];

// Explicit account/plan identities; API keys are not a restriction by themselves.
const restrictedAccountServices = new Set([
  "openai",
  "openai-codex",
  "anthropic",
  "github-copilot",
  "opencode-go",
  "alibaba-coding-plan",
  "alibaba-coding-plan-cn",
  "zai-coding-plan",
  "zhipuai-coding-plan",
]);
const restrictedKeySources = new Set([
  "opencode-go",
  "opencode-provider-alibaba-coding-plan",
  "opencode-provider-alibaba-coding-plan-cn",
  "opencode-provider-zai-coding-plan",
  "opencode-provider-zhipuai-coding-plan",
]);
const restrictedNativeAccounts = new Set(["codex", "claude", "copilot"]);
const restrictedNativeProviders = new Set(["cursor", "kiro"]);

const localOnlyServices = new Set(["kimi-coding", "kimi-code-plan-global", "kimi-code-plan-cn"]);
const localOnlyKeySources = new Set([
  "kimi-coding",
  "opencode-provider-kimi-code-plan-global",
  "opencode-provider-kimi-code-plan-cn",
]);

export interface ProviderAccountSharingMetadata {
  enabled?: boolean;
  label?: string;
  cliAccountSource?: string;
  cliAccountService?: string;
  directKeySource?: string;
  derivedFromProviderId?: string | null;
}

/** Saved authentication/plan provenance, never a display label or a model name. */
export function providerAccountSharingPolicy(
  provider: string,
  definition: ProviderAccountSharingMetadata | undefined,
): "local-only" | "owner-only" | "lendable" {
  const account = definition?.cliAccountSource;
  const service = account && definition?.cliAccountService;
  if (
    localOnlyServices.has(service ?? "") ||
    localOnlyKeySources.has(definition?.directKeySource ?? "")
  )
    return "local-only";
  const base = definition?.derivedFromProviderId ?? provider;
  return restrictedNativeAccounts.has(account ?? "") ||
    restrictedNativeProviders.has(base) ||
    restrictedAccountServices.has(service ?? "") ||
    restrictedKeySources.has(definition?.directKeySource ?? "")
    ? "owner-only"
    : "lendable";
}

/** Terms eligibility is separate from whether an adapter can technically infer remotely. */
export function modelLendingEligibility(
  definitions: Record<string, ProviderAccountSharingMetadata | undefined>,
): ModelLendingEligibilityEntry[] {
  return Object.entries(definitions).map(([provider, definition]) => {
    // Account identity comes from the provider's authentication configuration, not its name.
    const restricted = providerAccountSharingPolicy(provider, definition) !== "lendable";
    const enabled = definition !== undefined && definition.enabled !== false;
    let reason = "Available for lending.";
    if (!enabled) reason = "Source is disabled.";
    else if (restricted) reason = "Account access cannot be lent.";
    return Object.assign(
      { provider },
      definition?.label?.trim() ? { label: definition.label.trim() } : {},
      { allowed: enabled && !restricted, reason },
    );
  });
}
