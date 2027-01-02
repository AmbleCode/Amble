import { BUILTIN_PROVIDER_IDS } from "@getpaseo/protocol/provider-manifest";

// A provider instance is a config entry that extends a registered provider. These are the rules for
// making one.

/** A custom agent command extends this; it is not a registered provider, so it cannot be copied. */
const CUSTOM_COMMAND_BASE = "acp";

/** The registered provider a copy of this one extends, or null when there is none to copy. */
export function readBaseProviderId(
  entry: { provider: string; extends?: string },
  configured: Record<string, { extends?: string }>,
): string | null {
  const base = entry.extends ?? configured[entry.provider]?.extends ?? entry.provider;
  return base === CUSTOM_COMMAND_BASE ? null : base;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** `<base>-<name>`, numbered until no provider holds it. A built-in ID is always held. */
export function createInstanceId(baseId: string, name: string, taken: ReadonlySet<string>): string {
  // Plugin provider ids may hold characters a configured provider id may not.
  const slug = [slugify(baseId), slugify(name)].filter(Boolean).join("-");
  const stem = /^[a-z]/.test(slug) ? slug : `provider-${slug}`;
  let id = stem;
  for (let suffix = 2; taken.has(id) || BUILTIN_PROVIDER_IDS.includes(id); suffix += 1) {
    id = `${stem}-${suffix}`;
  }
  return id;
}

/** An ID for a custom command. A registry provider is stored under its ID, so neither takes one. */
export function createCustomCommandId(
  name: string,
  taken: readonly string[],
  registryIds: readonly string[],
): string {
  return createInstanceId("", name, new Set([CUSTOM_COMMAND_BASE, ...taken, ...registryIds]));
}

/** The config entry that adds a custom command provider: an ACP agent started by `command`. */
export function newCustomCommandConfig(name: string, command: string[]) {
  return { extends: CUSTOM_COMMAND_BASE, label: name.trim(), command };
}

export interface NewInstance {
  baseId: string;
  name: string;
  instanceDir: boolean;
}

/** The config entry that adds an instance of `baseId`. */
export function newInstanceConfig({ baseId, name, instanceDir }: NewInstance): {
  extends: string;
  label: string;
  instanceDir?: true;
} {
  return {
    extends: baseId,
    label: name.trim(),
    ...(instanceDir ? { instanceDir: true as const } : {}),
  };
}

/** Entries Amble writes itself for a saved account, key or computer; they have their own screens. */
const MANAGED_PARAMS = ["ambleCliAccount", "ambleDirectKey"];

/** The providers a user copied from a registered one, in the order the host lists them. */
export function listProviderCopies<T extends { provider: string; localEndpointKey?: string }>(
  entries: readonly T[],
  configured: Record<string, { extends?: string; params?: unknown }>,
): (T & { extends: string })[] {
  return entries.flatMap((entry) => {
    const override = configured[entry.provider];
    const base = override?.extends;
    if (!base || base === CUSTOM_COMMAND_BASE || base === "remote" || entry.localEndpointKey) {
      return [];
    }
    const params = override.params;
    const managed =
      typeof params === "object" &&
      params !== null &&
      MANAGED_PARAMS.some((key) => (params as Record<string, unknown>)[key] === true);
    return managed ? [] : [{ ...entry, extends: base }];
  });
}

/** What removing a provider deletes, as the words shown beside Remove and in its confirmation. */
export function readRemovalCopy(
  entry: { extends?: string },
  configured: { instanceDir?: boolean } | undefined,
) {
  if (!entry.extends) {
    return {
      hint: "settings.providers.detail.removeHint",
      message: "settings.providers.remove.confirmMessage",
    } as const;
  }
  if (configured?.instanceDir) {
    return {
      hint: "settings.providers.instance.removeHint",
      message: "settings.providers.instance.removeMessage",
    } as const;
  }
  return {
    hint: "settings.providers.instance.removeHintWithoutFolder",
    message: "settings.providers.instance.removeMessageWithoutFolder",
  } as const;
}
