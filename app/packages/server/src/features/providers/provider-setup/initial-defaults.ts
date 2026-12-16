import { isDeepStrictEqual } from "node:util";
import { AGENT_PROVIDER_DEFINITIONS } from "@getpaseo/protocol/provider-manifest";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import type { PersistedConfig } from "../../../server/persisted-config.js";
import { readAmbleEnv } from "../../../utils/amble-env.js";

/**
 * CLIs an Amble Cloud computer image ships with. They are switched on when found, signed in or
 * not, because signing in is the person's first step there. Ignored on any other host.
 */
export function cloudPreinstalledProviders(env: NodeJS.ProcessEnv): ReadonlySet<string> {
  if (!readAmbleEnv(env, "CLOUD_COMPUTER_ID")) return new Set();
  return new Set(
    (readAmbleEnv(env, "CLOUD_PREINSTALLED_PROVIDERS") ?? "")
      .split(",")
      .map((provider) => provider.trim())
      .filter(Boolean),
  );
}

interface InitialProviderChecksOptions {
  /** Enabled once installed, without waiting for a sign-in. */
  preinstalled?: ReadonlySet<string>;
  read: () => PersistedConfig;
  save: (config: PersistedConfig) => void;
  check: (provider: string) => Promise<ProviderSetupState>;
  disposeSetup: () => void;
  applyProviders: (providers: MutableDaemonConfig["providers"]) => void;
  subscribe: (listener: (providers: MutableDaemonConfig["providers"]) => void) => () => void;
  onError: () => void;
}

/** New-home defaults stay off until CLI authentication is positively established. */
export function startProviderDefaults(options: InitialProviderChecksOptions) {
  let disposed = false;
  let unsubscribe: (() => void) | undefined;
  const dispose = () => {
    disposed = true;
    unsubscribe?.();
    options.disposeSetup();
  };
  const completion = Promise.resolve()
    .then(async () => {
      if (disposed) return;
      const initial = options.read();
      if (initial.agents?.initialProviderChecksPending !== true) return;
      const candidates = AGENT_PROVIDER_DEFINITIONS.filter(
        (provider) =>
          !provider.managed &&
          isDeepStrictEqual(initial.agents?.providers?.[provider.id], { enabled: false }),
      ).map((provider) => provider.id);
      const edited = new Set<string>();
      unsubscribe = options.subscribe((providers) => {
        for (const provider of candidates) {
          if (!isDeepStrictEqual(providers[provider], initial.agents?.providers?.[provider]))
            edited.add(provider);
        }
      });
      const checked = await Promise.allSettled(candidates.map(options.check));
      if (disposed) return;
      const current = options.read();
      if (current.agents?.initialProviderChecksPending !== true) return;
      const enabled: MutableDaemonConfig["providers"] = {};
      checked.forEach((result, index) => {
        const provider = candidates[index]!;
        if (
          result.status === "fulfilled" &&
          result.value.installed &&
          (result.value.auth === "authenticated" || options.preinstalled?.has(provider)) &&
          !edited.has(provider) &&
          isDeepStrictEqual(
            current.agents?.providers?.[provider],
            initial.agents?.providers?.[provider],
          )
        )
          enabled[provider] = { enabled: true };
      });
      if (Object.keys(enabled).length > 0) options.applyProviders(enabled);
      const persisted = options.read();
      if (persisted.agents?.initialProviderChecksPending !== true) return;
      const { initialProviderChecksPending: _pending, ...agents } = persisted.agents;
      options.save({ ...persisted, agents });
      return undefined;
    })
    .catch(() => {
      if (!disposed) options.onError();
    })
    .finally(dispose);
  return { completion, dispose };
}
