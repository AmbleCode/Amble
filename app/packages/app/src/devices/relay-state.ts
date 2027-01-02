// What the Relay row says. Ported from getpaseo/paseo (Apache-2.0, github.com/getpaseo/paseo,
// packages/app/src/devices/relay-state.ts and relay-hint.ts, pull request 15226). Modified by
// Amble Contributors.
import type { TFunction } from "i18next";
import type { DaemonRelayStatus } from "@getpaseo/protocol/messages";

export interface RelayRowState {
  /** Where the switch stands. Web access off keeps the relay stopped without turning it off. */
  on: boolean;
  hint: string;
  hintStatus?: "busy" | "error";
  canRefresh: boolean;
}

export function describeRelayRow(relay: DaemonRelayStatus, t: TFunction): RelayRowState {
  const on = relay.enabled || relay.blockedByWebAccess === true;
  const state = relay.state ?? (relay.enabled ? "connected" : "off");
  const parts: string[] = [];
  if (relay.blockedByWebAccess) {
    parts.push(t("devices.relay.webAccessOff"));
  } else {
    parts.push(t(`devices.relay.state.${state}`));
    if (state === "error" && relay.lastError) parts.push(relay.lastError);
  }
  if (relay.isDefaultEndpoint === false) parts.push(relay.publicEndpoint);
  if (relay.lockedBySource) {
    parts.push(t("devices.relay.setBy", { source: relay.lockedBySource }));
  }
  let hintStatus: RelayRowState["hintStatus"];
  if (state === "connecting" || state === "reconnecting") hintStatus = "busy";
  if (state === "error") hintStatus = "error";
  return { on, hint: parts.join(" · "), hintStatus, canRefresh: state === "error" };
}
