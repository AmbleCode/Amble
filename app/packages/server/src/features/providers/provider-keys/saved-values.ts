import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";

type Values = Record<string, unknown>;
const MAPS = ["env", "params"] as const;

function map(provider: unknown, name: (typeof MAPS)[number]): Values | undefined {
  return (provider as Record<string, Values | undefined> | undefined)?.[name];
}

function isValues(value: unknown): value is Values {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The merge the host applies in memory: objects merge by name, everything else is replaced. */
function completed(saved: unknown, sent: unknown): unknown {
  if (sent === undefined) return saved;
  if (!isValues(saved) || !isValues(sent)) return sent;
  const names = new Set([...Object.keys(saved), ...Object.keys(sent)]);
  return Object.fromEntries([...names].map((name) => [name, completed(saved[name], sent[name])]));
}

/**
 * A settings reply omits provider credentials (`publicDaemonConfig`), so a client that saves what
 * it was shown cannot include them. The host merges a save into the configuration in memory, but
 * writes a provider's `env` and `params` to disk as whole maps, so a map without a credential
 * would erase it from disk. This completes each map a save carries with the saved values, which
 * makes disk match memory: a save never removes a value by leaving it out. A value the save names
 * wins, including an empty string, which is also how `bindProviderKeysToOrigin` clears a key whose
 * endpoint changed. A provider the same save removes keeps nothing. Run it after that guard.
 */
export function keepSavedProviderValues(
  patch: MutableDaemonConfigPatch,
  current: MutableDaemonConfig,
): MutableDaemonConfigPatch {
  if (!patch.providers) return patch;
  const removed = new Set(patch.removeProviders);
  const providers = Object.entries(patch.providers).map(([id, value]) => {
    if (removed.has(id)) return [id, value];
    const next: Values = { ...value };
    for (const name of MAPS) {
      const sent = map(value, name);
      const saved = map(current.providers[id], name);
      if (sent && saved) next[name] = completed(saved, sent);
    }
    return [id, next];
  });
  return { ...patch, providers: Object.fromEntries(providers) } as MutableDaemonConfigPatch;
}
