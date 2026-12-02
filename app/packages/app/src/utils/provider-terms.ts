import type { NativeAccountProvider } from "@getpaseo/protocol/native-cli-accounts";

/**
 * Official terms pages for providers whose accounts Amble can attach. Seeded from
 * docs/research/legal-review-20261028-providers.md; reconciled with
 * docs/research/provider-terms-registry.json (verified 2026-10-28). `null` means the agent software has no terms of its own
 * (it uses another provider's account), so no link is shown.
 */
export const PROVIDER_TERMS_URLS: Record<NativeAccountProvider, string | null> = {
  claude: "https://www.anthropic.com/legal/consumer-terms",
  codex: "https://openai.com/policies/terms-of-use/",
  gemini: "https://geminicli.com/docs/resources/tos-privacy/",
  copilot: "https://docs.github.com/en/site-policy/github-terms/github-terms-of-service",
  opencode: "https://opencode.ai/legal/terms-of-service",
  pi: null,
  omp: null,
};

export function providerTermsUrl(provider: string): string | null {
  return Object.prototype.hasOwnProperty.call(PROVIDER_TERMS_URLS, provider)
    ? PROVIDER_TERMS_URLS[provider as NativeAccountProvider]
    : null;
}

/**
 * Providers whose registry rules (docs/research/provider-terms-registry.json,
 * `sharingLendingResale` verified) restrict sharing, lending or reselling access.
 * Advisory only: tags and warns, never blocks or changes permissions.
 */
const SHARING_RESTRICTED_TERMS_URLS: Record<string, string> = {
  ...(Object.fromEntries(
    Object.entries(PROVIDER_TERMS_URLS).filter(([, url]) => url !== null),
  ) as Record<string, string>),
  "opencode-go": "https://opencode.ai/docs/go/",
  "opencode-zen": "https://opencode.ai/legal/terms-of-service",
  openrouter: "https://openrouter.ai/terms",
  cursor: "https://cursor.com/terms-of-service",
  "kimi-coding": "https://www.kimi.com/en/help/kimi-code/community-guidelines",
  zai: "https://docs.z.ai/devpack/usage-policy",
  "alibaba-coding-plan":
    "https://docs.modelstudio.console.alibabacloud.com/en/model-studio/coding-plan",
  "zhipuai-coding-plan": "https://docs.bigmodel.cn/cn/coding-plan/faq",
  kiro: "https://kiro.dev/faq/",
  fireworks: "https://fireworks.ai/terms-of-service",
};

const SHARING_RESTRICTED_PROVIDERS: ReadonlySet<string> = new Set([
  "claude",
  "codex",
  "gemini",
  "copilot",
  "opencode",
  "opencode-go",
  "openrouter",
  "cursor",
  "kimi-coding",
  "zai",
  "alibaba-coding-plan",
  "zhipuai-coding-plan",
  "kiro",
  "fireworks",
]);

export function isSharingRestrictedProvider(provider: string): boolean {
  return SHARING_RESTRICTED_PROVIDERS.has(provider);
}

/** https-only terms link for a sharing-restricted provider, else null. */
export function sharingTermsUrl(provider: string): string | null {
  if (!isSharingRestrictedProvider(provider)) return null;
  const url = Object.prototype.hasOwnProperty.call(SHARING_RESTRICTED_TERMS_URLS, provider)
    ? SHARING_RESTRICTED_TERMS_URLS[provider]
    : null;
  return url && url.startsWith("https://") ? url : null;
}
