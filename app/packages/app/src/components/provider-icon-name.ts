// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  BUILTIN_PROVIDER_ICON_NAMES,
  KNOWN_PROVIDER_ICON_NAMES,
} from "@getpaseo/protocol/provider-icon-names";
import { providerSnapshotIcons, type ProviderIconMetadata } from "@/data/provider-icons";
export { replaceProviderSnapshotIcons } from "@/data/provider-icons";

export type ProviderIconName =
  | { kind: "builtin"; id: string }
  | { kind: "catalog"; id: string }
  | { kind: "svg"; svg: string }
  | { kind: "bot" };

// `amble-ai` and `amble-routing` are first-party providers whose mark is the Amble brand
// asset, so both resolve as builtins here without widening the shared protocol list.
const BUILTIN_PROVIDER_IDS = new Set([
  ...BUILTIN_PROVIDER_ICON_NAMES,
  "amble-ai",
  "amble-routing",
  "vercel-ai-gateway",
]);
const KNOWN_PROVIDER_IDS = new Set(KNOWN_PROVIDER_ICON_NAMES);

// Connection groups address a provider source as `connections:<provider>`,
// `cli:<provider>[:<service>]`, `automatic-key-source:<source>` or
// `direct-key-source:<source>`. Strip those transport prefixes before looking
// up artwork so a group header draws its provider's mark, not the fallback.
const PROVIDER_SOURCE_PREFIXES = [
  "automatic-key-source:",
  "direct-key-source:",
  "provider-family:",
  "connections:",
  "cli:",
] as const;

function providerIdentity(provider: string): string {
  let value = provider;
  for (let depth = 0; depth < PROVIDER_SOURCE_PREFIXES.length; depth += 1) {
    const prefix = PROVIDER_SOURCE_PREFIXES.find((candidate) => value.startsWith(candidate));
    if (!prefix) break;
    value = value.slice(prefix.length);
  }
  // Every OpenCode single-key source is an OpenCode connection, whatever
  // upstream vendor it names.
  if (value.startsWith("opencode-provider-")) return "opencode";
  // `cli:opencode:opencode-go` still names OpenCode first; later segments are
  // an account pool, not a different brand.
  const separator = value.indexOf(":");
  return separator >= 0 ? value.slice(0, separator) : value;
}

// Saved API keys use vendor source ids while the bundled marks are named for
// the product that runs them. Map the aliases that share one brand.
const PROVIDER_ICON_ALIASES: Readonly<Record<string, string>> = {
  anthropic: "claude",
  openai: "codex",
  google: "gemini",
  "google-gemini": "gemini",
  xai: "grok",
  "kimi-coding": "kimi",
  "minimax-cn": "minimax",
  zai: "glm-acp-agent",
  mistral: "mistral-vibe",
  "opencode-zen": "opencode",
  "opencode-go": "opencode",
};

export function resolveProviderIconName(
  provider: string,
  serverId?: string | null,
  snapshot?: ReadonlyMap<string, ProviderIconMetadata>,
): ProviderIconName {
  const identity = providerIdentity(provider);
  if (BUILTIN_PROVIDER_IDS.has(identity)) {
    return { kind: "builtin", id: identity };
  }
  const icons = snapshot ?? (serverId ? providerSnapshotIcons.getState().get(serverId) : undefined);
  const entry = icons?.get(provider);
  if (entry?.iconSvg) {
    return { kind: "svg", svg: entry.iconSvg };
  }
  // Saved keys and native accounts have opaque profile IDs. Use the host's
  // public source identity rather than guessing a provider from the profile name.
  const source = entry?.directKeySource ?? entry?.cliAccountSource ?? identity;
  const iconProvider = providerIdentity(PROVIDER_ICON_ALIASES[source] ?? source);
  if (BUILTIN_PROVIDER_IDS.has(iconProvider)) {
    return { kind: "builtin", id: iconProvider };
  }
  const sourceSvg = icons?.get(iconProvider)?.iconSvg;
  if (sourceSvg) {
    return { kind: "svg", svg: sourceSvg };
  }
  if (KNOWN_PROVIDER_IDS.has(iconProvider)) {
    return { kind: "catalog", id: iconProvider };
  }
  return { kind: "bot" };
}
