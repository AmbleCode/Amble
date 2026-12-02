import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";

const PRIVATE_FLAGS = [
  "ambleCliAccountLoginVerified",
  "ambleCliAccountVerified",
  "ambleAccountTransferId",
];

const SAVED_KEY_PREFIX = "direct-key-";

/**
 * A saved API key keeps its credential and source markers in private provider env/params,
 * which public reads redact. Only the provider-keys feature writes them.
 */
function isSavedKeyProfile(id: string, old: MutableDaemonConfig["providers"][string] | undefined) {
  if (!old) return false;
  const params = old.params as Record<string, unknown> | undefined;
  const env = old.env as Record<string, string> | undefined;
  return (
    id.startsWith(SAVED_KEY_PREFIX) ||
    params?.ambleDirectKey === true ||
    Boolean(env?.LYRE_DIRECT_OPENCODE_PROVIDER?.trim() || env?.LYRE_DIRECT_PI_PROVIDER?.trim())
  );
}

/**
 * Native login proof is written by the host setup owner, never by settings RPC.
 * Otherwise a patch passes through as sent, as upstream does: a field the patch omits stays
 * as saved, because provider overrides merge shallowly and an invented `{}` would erase it.
 */
export function protectNativeAccountConfig(
  patch: MutableDaemonConfigPatch,
  current: MutableDaemonConfig,
): MutableDaemonConfigPatch {
  if (!patch.providers) return patch;
  return {
    ...patch,
    providers: Object.fromEntries(
      Object.entries(patch.providers).map(([id, value]) => {
        const old = current.providers[id];
        const oldParams = old?.params as Record<string, unknown> | undefined;
        const managed = id.startsWith("cli-account-") && oldParams?.ambleCliAccount === true;
        const params =
          value.params === undefined ? undefined : { ...(value.params as Record<string, unknown>) };
        if (params) {
          for (const flag of PRIVATE_FLAGS) delete params[flag];
          delete params.ambleCliAccount;
          delete params.ambleCliAccountService;
        }
        const env =
          value.env === undefined ? undefined : { ...(value.env as Record<string, string>) };
        if (env) delete env.LYRE_NATIVE_ACCOUNT_VERIFIED;
        if (managed) {
          if (
            value.enabled === true &&
            (oldParams?.ambleAccountTransferId !== undefined ||
              (old.extends !== "codex" && old.extends !== "claude")) &&
            oldParams?.ambleCliAccountVerified !== true
          )
            throw new Error("PROVIDER_ACCOUNT_LOGIN_FAILED");
          // Public reads redact the native home; a full settings save may include empty env.
          if (
            Object.keys(env ?? {}).length ||
            (value.extends && value.extends !== old.extends) ||
            (value.command !== undefined &&
              JSON.stringify(value.command) !== JSON.stringify(old.command))
          )
            throw new Error("PROVIDER_ACCOUNT_UPDATE_FAILED");
          // Persisted provider overrides merge fields shallowly. Omit the public
          // environment redaction so a settings save cannot erase the private home.
          const managedPatch = { ...value };
          delete managedPatch.env;
          return [
            id,
            { ...managedPatch, extends: old.extends, params: { ...params, ...oldParams } },
          ];
        }
        const next = { ...value };
        // Saved keys: public reads redact their env and markers, so a settings save or an
        // enable toggle must never replace them.
        if (isSavedKeyProfile(id, old)) {
          delete next.env;
          delete next.params;
        } else {
          if (params) next.params = params;
          if (env) next.env = env;
        }
        return [id, next];
      }),
    ),
  };
}

export function publicNativeAccountParams(
  params: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!params) return params;
  const result = { ...params };
  for (const flag of PRIVATE_FLAGS) delete result[flag];
  return result;
}
