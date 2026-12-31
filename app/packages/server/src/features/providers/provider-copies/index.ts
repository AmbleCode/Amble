// oxlint-disable-next-line paseo/no-sync-io -- two small reads in the copy folder; the snapshot and pool callers are synchronous
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * A provider copy (`agents.providers.<id>` with `instanceDir`) that signs in with a subscription in
 * its own folder. Such a copy is one account: the credential pool, Automatic switching and Amble
 * Routing treat it like any other saved sign-in, and the provider's own CLI keeps its login fresh.
 * A copy that uses a key or a token, or that has no folder of its own, is not one.
 */
export interface SubscriptionCopy {
  provider: "claude" | "codex";
  home: string;
}

export interface ProviderCopyConfig {
  extends?: string;
  instanceDir?: boolean;
  instanceSettings?: Readonly<Record<string, unknown>>;
  env?: Readonly<Record<string, string>>;
  params?: unknown;
}

const HOME_VARIABLE = { claude: "CLAUDE_CONFIG_DIR", codex: "CODEX_HOME" } as const;

/** `directory` is the copy's own folder; a home named in its `env` wins, as it does at launch. */
export function subscriptionCopy(
  base: string | null | undefined,
  directory: string,
  config: ProviderCopyConfig,
): SubscriptionCopy | undefined {
  if (base !== "claude" && base !== "codex") return undefined;
  if ((config.instanceSettings?.authMode ?? "subscription") !== "subscription") return undefined;
  const home = config.env?.[HOME_VARIABLE[base]] ?? directory;
  return home ? { provider: base, home } : undefined;
}

/** The copy saved under `id`, read from configuration. */
export function configuredSubscriptionCopy(
  paseoHome: string,
  id: string,
  config: ProviderCopyConfig | undefined,
): SubscriptionCopy | undefined {
  if (!config?.instanceDir) return undefined;
  const params = config.params as Record<string, unknown> | undefined;
  if (params?.ambleCliAccount === true || params?.ambleDirectKey === true) return undefined;
  return subscriptionCopy(
    config.extends,
    path.join(path.resolve(paseoHome), "providers", id),
    config,
  );
}

/**
 * Whether the copy's folder holds a sign-in. Nothing secret is read. Claude Code on macOS keeps the
 * tokens in the Keychain, so the account it records in `.claude.json` counts too.
 */
export function copySignedIn(copy: SubscriptionCopy): boolean {
  if (copy.provider === "codex") return existsSync(path.join(copy.home, "auth.json"));
  if (existsSync(path.join(copy.home, ".credentials.json"))) return true;
  try {
    return readFileSync(path.join(copy.home, ".claude.json"), "utf8").includes('"oauthAccount"');
  } catch {
    return false;
  }
}
