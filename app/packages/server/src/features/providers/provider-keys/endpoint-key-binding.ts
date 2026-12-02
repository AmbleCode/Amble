import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";

/**
 * Every saved provider key is usable only on the origin it was saved for. This applies to any
 * provider whose `env` holds both an endpoint variable and a credential variable.
 *
 * A settings write that moves the endpoint without supplying a new credential has the saved
 * credential cleared (written as an empty string), so a saved key never follows an endpoint change to
 * another host. Moving off the default endpoint counts as a move: an absent endpoint variable means
 * the provider's own default.
 */
const ENDPOINT_VAR = /(?:^|_)(?:BASE_URL|API_BASE|API_URL|API_HOST|ENDPOINT|ENDPOINT_URL)$/i;
const CREDENTIAL_VAR = /(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)S?$/i;

type Env = Record<string, unknown>;

function originOf(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
}

function endpointMoved(next: unknown, saved: unknown): boolean {
  if (typeof next !== "string") return false;
  const nextOrigin = originOf(next);
  // Clearing the variable returns to the provider's default endpoint; that is a move too when a custom one was saved.
  if (!next.trim()) return originOf(saved) !== null;
  const savedOrigin = originOf(saved);
  return nextOrigin === null || nextOrigin !== savedOrigin;
}

function hasValue(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function bindProviderKeysToOrigin(
  patch: MutableDaemonConfigPatch,
  current: MutableDaemonConfig,
): MutableDaemonConfigPatch {
  if (!patch.providers) return patch;
  let changed = false;
  const providers = Object.fromEntries(
    Object.entries(patch.providers).map(([id, value]) => {
      const nextEnv = (value as { env?: Env }).env;
      if (!nextEnv) return [id, value];
      const savedEnv = ((current.providers[id] as { env?: Env } | undefined)?.env ?? {}) as Env;
      const moved = Object.keys(nextEnv).some(
        (name) => ENDPOINT_VAR.test(name) && endpointMoved(nextEnv[name], savedEnv[name]),
      );
      if (!moved) return [id, value];
      const env: Env = { ...nextEnv };
      for (const [name, saved] of Object.entries(savedEnv)) {
        if (!CREDENTIAL_VAR.test(name) || ENDPOINT_VAR.test(name) || !hasValue(saved)) continue;
        if (hasValue(env[name])) continue;
        env[name] = "";
        changed = true;
      }
      return [id, { ...value, env }];
    }),
  );
  return changed ? ({ ...patch, providers } as MutableDaemonConfigPatch) : patch;
}
