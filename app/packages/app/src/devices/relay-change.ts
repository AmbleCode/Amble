// Sends a relay change and asks first when the host says it would disconnect someone. Ported from
// the turn-off confirmation of getpaseo/paseo (Apache-2.0, github.com/getpaseo/paseo, pull request
// 15226). Modified by Amble Contributors: Amble's confirm dialog lists the devices.
import type { TFunction } from "i18next";
import type { DaemonClient, DaemonRelayConfigInput } from "@getpaseo/client/internal/daemon-client";
import { confirmDialog } from "@/utils/confirm-dialog";
import { formatSessionTitle } from "./device-display";

export interface RelayChangeCopy {
  title: string;
  confirmLabel: string;
  /** A sentence about what else the change means, shown before the device list. */
  note?: string;
}

async function relayDeviceNames(client: DaemonClient, t: TFunction): Promise<string[]> {
  try {
    const { sessions } = await client.listConnectedClients();
    return sessions
      .filter((session) => session.transport === "relay")
      .map((session) => formatSessionTitle(session, t));
  } catch {
    // Someone who may manage the host but not list its devices still gets the count.
    return [];
  }
}

/** Resolves false when the person cancels, and nothing changed. */
export async function applyRelayChange(input: {
  client: DaemonClient;
  change: DaemonRelayConfigInput;
  copy: RelayChangeCopy;
  t: TFunction;
}): Promise<boolean> {
  const { client, change, copy, t } = input;
  const result = await client.setRelayConfig(change);
  if (!result.confirmationRequired) return true;
  const names = await relayDeviceNames(client, t);
  const message = [
    copy.note,
    t("devices.relay.disconnectCount", { count: result.relay.connectedClientCount ?? 0 }),
    names.join(", "),
    result.relay.disconnectsCurrentConnection ? t("devices.relay.includesThisDevice") : "",
  ]
    .filter(Boolean)
    .join("\n");
  const confirmed = await confirmDialog({
    title: copy.title,
    message,
    confirmLabel: copy.confirmLabel,
    cancelLabel: t("common.actions.cancel"),
    destructive: true,
  });
  if (!confirmed) return false;
  await client.setRelayConfig({ ...change, confirmed: true });
  return true;
}
