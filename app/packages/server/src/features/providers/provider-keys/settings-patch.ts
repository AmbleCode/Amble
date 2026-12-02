import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { protectNativeAccountConfig } from "./account-config-patch.js";
import { bindProviderKeysToOrigin } from "./endpoint-key-binding.js";
import { keepSavedProviderValues } from "./saved-values.js";

/** The slice of the daemon config store a settings write needs. */
interface PatchableConfigStore<TResult> {
  get(): MutableDaemonConfig;
  patch(patch: MutableDaemonConfigPatch): TResult;
}

/**
 * The one place a settings RPC (`set_daemon_config_request`) goes through before the host saves
 * it. Provider-key guards live here so the core session keeps a single call site:
 * a provider key is never carried to a different endpoint origin (see `bindProviderKeysToOrigin`),
 * native-account verification proof is never written by the RPC (see `protectNativeAccountConfig`),
 * and a value redacted from the client is not erased by its save (see `keepSavedProviderValues`).
 */
export function patchDaemonConfigFromSettings<TResult>(
  store: PatchableConfigStore<TResult>,
  patch: MutableDaemonConfigPatch,
): TResult {
  const current = store.get();
  const guarded = protectNativeAccountConfig(patch, current);
  return store.patch(keepSavedProviderValues(bindProviderKeysToOrigin(guarded, current), current));
}
