import { useEffect, useState } from "react";
import type { ProviderPoolInput, ProviderPoolResponse } from "@getpaseo/protocol/credential-pool";
import { AGENT_KEY_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { planOrderMigration, rememberComputerOrder } from "./model";

interface PoolClient {
  providerPool(input: ProviderPoolInput): Promise<ProviderPoolResponse["payload"]>;
}

const NO_ORDER: string[] = [];
/** Computers whose saved device order is being moved, so two drafts do not move it twice. */
const moving = new Set<string>();

async function moveSavedOrder(client: PoolClient, saved: readonly string[]): Promise<string[]> {
  const { entries } = await client.providerPool({ operation: "list" });
  const plan = planOrderMigration(entries, saved);
  for (const move of plan.moves) {
    const result = await client.providerPool({ operation: "move", ...move });
    if (result.diagnostic) throw new Error(AGENT_KEY_DIAGNOSTIC_CODES.ORDER_SAVE_FAILED);
  }
  return plan.migrated;
}

function withoutIds<Preferences extends { keyOrder?: string[] }>(
  preferences: Preferences,
  ids: readonly string[],
): Preferences {
  return { ...preferences, keyOrder: preferences.keyOrder?.filter((id) => !ids.includes(id)) };
}

/**
 * The computer's own order, or undefined when it keeps none (or has not answered yet). Read when
 * a draft opens and after a reconnect, so a random rotation does not change while someone types.
 */
function useComputerOrder(serverId: string, wanted: boolean) {
  const keepsOrder = useHostFeature(serverId, "credentialPool");
  const connected = useHostRuntimeIsConnected(serverId);
  const client = useHostRuntimeClient(serverId) as unknown as PoolClient | null;
  const enabled = Boolean(serverId && wanted && keepsOrder && connected);
  const [read, setRead] = useState<{ serverId: string; order: string[] }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled || !client) return;
    let current = true;
    void client
      .providerPool({ operation: "list" })
      .then(({ startOrder }) => {
        if (!current || !startOrder) return undefined;
        rememberComputerOrder(serverId, startOrder);
        return setRead({ serverId, order: startOrder });
      })
      // The draft keeps the order saved on this device.
      .catch(() => console.warn(AGENT_KEY_DIAGNOSTIC_CODES.AUTOMATIC_UNAVAILABLE));
    return () => {
      current = false;
    };
  }, [client, enabled, revision, serverId]);
  const reload = useState(() => () => setRevision((value) => value + 1))[0];
  return { client, order: read?.serverId === serverId ? read.order : undefined, reload };
}

/**
 * The account order a new chat uses. On a computer that keeps the order, a draft follows it and an
 * edit stays with that draft. An older computer keeps using the order saved on this device.
 */
export function useDraftKeyOrder<Preferences extends { keyOrder?: string[] }>(input: {
  serverId: string | null | undefined;
  supported: boolean;
  override: string[] | null;
  saved: string[] | undefined;
  save(update: (current: Preferences) => Preferences): Promise<unknown>;
}): { keyOrder: string[]; perChat: boolean } {
  const { supported, override, saved, save } = input;
  const serverId = input.serverId ?? "";
  const { client, order: computer, reload } = useComputerOrder(serverId, supported);

  // The order saved on this device moves to the computer once, then the device forgets it.
  useEffect(() => {
    if (!computer || !client || !saved?.some((id) => computer.includes(id))) return;
    if (moving.has(serverId)) return;
    moving.add(serverId);
    const forget = async (migrated: string[]) => {
      await save((current) => withoutIds(current, migrated));
      reload();
    };
    void moveSavedOrder(client, saved)
      .then(forget)
      // The device keeps its order, and the next new chat tries again.
      .catch(() => console.warn(AGENT_KEY_DIAGNOSTIC_CODES.ORDER_SAVE_FAILED))
      .finally(() => moving.delete(serverId));
  }, [client, computer, reload, save, saved, serverId]);

  if (!supported) return { keyOrder: NO_ORDER, perChat: false };
  return {
    keyOrder: override ?? computer ?? saved ?? NO_ORDER,
    perChat: computer !== undefined,
  };
}
