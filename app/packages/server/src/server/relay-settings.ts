// The relay's saved settings, ported from getpaseo/paseo (Apache-2.0, github.com/getpaseo/paseo,
// packages/server/src/server/relay-settings.ts, pull request 15199). Modified by Amble
// Contributors: launch sources are read from the environment here, and addresses are checked when
// they are changed, not when the host starts.
import { parseRelayAddress, parseRelayEndpointInput } from "@getpaseo/protocol/relay-endpoints";
import type { DaemonRelaySetRequest } from "@getpaseo/protocol/messages";
import type { PersistedConfig } from "./persisted-config.js";

/** `daemon.relay` as config.json holds it. A missing setting has its default. */
export type SavedRelaySettings = NonNullable<NonNullable<PersistedConfig["daemon"]>["relay"]>;

/** An address and its TLS setting are one choice, so overriding either locks both. */
export interface RelayLocks {
  enabled?: string;
  endpoint?: string;
  publicEndpoint?: string;
}

export type RelaySettingsChange = Omit<DaemonRelaySetRequest, "type" | "requestId" | "confirmed">;

export type RelaySettingsErrorCode = "config_locked_by_launch" | "invalid_input";

export class RelaySettingsError extends Error {
  constructor(
    readonly code: RelaySettingsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RelaySettingsError";
  }
}

/** The environment variable or CLI flag behind each relay setting that a launch override owns. */
export function resolveRelayLocks(
  env: NodeJS.ProcessEnv,
  cli: { relayEnabled?: boolean; relayUseTls?: boolean } = {},
): RelayLocks {
  const fromEnv = (name: string): string | undefined =>
    env[`PASEO_${name}`] === undefined ? undefined : `AMBLE_${name}`;
  let enabled = fromEnv("RELAY_ENABLED");
  if (cli.relayEnabled !== undefined) enabled = cli.relayEnabled ? "--relay" : "--no-relay";
  const tlsFlag = cli.relayUseTls === undefined ? undefined : "--relay-use-tls";
  return {
    enabled,
    endpoint: fromEnv("RELAY_ENDPOINT") ?? tlsFlag ?? fromEnv("RELAY_USE_TLS"),
    publicEndpoint: fromEnv("RELAY_PUBLIC_ENDPOINT") ?? fromEnv("RELAY_PUBLIC_USE_TLS"),
  };
}

function assertUnlocked(setting: string, source: string | undefined): void {
  if (source === undefined) return;
  throw new RelaySettingsError(
    "config_locked_by_launch",
    `${setting} is set by ${source}. Remove it and restart the host to change it here.`,
  );
}

export function assertRelayEnabledUnlocked(locks: RelayLocks): void {
  assertUnlocked("Relay", locks.enabled);
}

export function assertRelayChangeUnlocked(change: RelaySettingsChange, locks: RelayLocks): void {
  if (change.enabled !== undefined) assertRelayEnabledUnlocked(locks);
  if (change.endpoint !== undefined || change.useTls !== undefined) {
    assertUnlocked("The relay address", locks.endpoint);
  }
  // Resetting the address clears the public address too.
  const changesPublicAddress =
    change.endpoint === null ||
    change.publicEndpoint !== undefined ||
    change.publicUseTls !== undefined;
  if (changesPublicAddress) {
    assertUnlocked("The public relay address", locks.publicEndpoint);
  }
}

/** The saved settings after `change`, with addresses stored as `host:port`. */
export function applyRelaySettingsChange(
  saved: SavedRelaySettings,
  change: RelaySettingsChange,
): SavedRelaySettings {
  const next = { ...saved };
  if (change.enabled !== undefined) next.enabled = change.enabled;
  applyEndpointChange(next, change);
  applyPublicEndpointChange(next, change);
  return next;
}

function applyEndpointChange(next: SavedRelaySettings, change: RelaySettingsChange): void {
  if (change.endpoint === null) {
    delete next.endpoint;
    delete next.useTls;
    // A public address belongs to the custom relay it was saved with.
    delete next.publicEndpoint;
    delete next.publicUseTls;
  }
  if (typeof change.endpoint === "string") {
    const parsed = parseRelayEndpointInput(change.endpoint, change.useTls);
    if (!parsed.ok) throw new RelaySettingsError("invalid_input", parsed.error);
    next.endpoint = parsed.endpoint;
    next.useTls = parsed.useTls;
    return;
  }
  if (change.useTls !== undefined) next.useTls = change.useTls;
}

function applyPublicEndpointChange(next: SavedRelaySettings, change: RelaySettingsChange): void {
  if (change.publicEndpoint === null) {
    delete next.publicEndpoint;
    delete next.publicUseTls;
  }
  if (typeof change.publicEndpoint === "string") {
    const parsed = parseRelayAddress(change.publicEndpoint);
    if (!parsed.ok) throw new RelaySettingsError("invalid_input", parsed.error);
    next.publicEndpoint = parsed.endpoint;
    const useTls = change.publicUseTls ?? parsed.impliedUseTls;
    // Unset, it follows the daemon's own TLS setting, which a launch override may decide.
    if (useTls === null) delete next.publicUseTls;
    else next.publicUseTls = useTls;
    return;
  }
  if (change.publicUseTls === null) delete next.publicUseTls;
  else if (change.publicUseTls !== undefined) next.publicUseTls = change.publicUseTls;
}
