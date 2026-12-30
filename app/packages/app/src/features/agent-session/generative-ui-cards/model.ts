// The two card switches live in the Generative UI add-on's host settings, so the host that builds
// agents' instructions is the one that knows them (app/extensions/genui/shared/card-sets.ts).
import { settingsRpc } from "@getpaseo/plugin";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { GENERATIVE_UI_PLUGIN_ID } from "@/plugins/built-in-features";

const PLUGIN_ID = GENERATIVE_UI_PLUGIN_ID;
const rpc = settingsRpc("preferences");

export type CardSettingsClient = Pick<DaemonClient, "invokePluginRpc">;

export interface CardSwitches {
  coreCards: boolean;
  extraCards: boolean;
}

async function readValues(client: CardSettingsClient) {
  const result = rpc.read.output.parse(await client.invokePluginRpc(PLUGIN_ID, rpc.read.name, {}));
  if (result.status !== "ready") throw new Error(result.error);
  return { revision: result.revision, values: result.values as Record<string, unknown> };
}

function switchesOf(values: Record<string, unknown>): CardSwitches {
  // Core is on and extra is off until the person says otherwise.
  return { coreCards: values.coreCards !== false, extraCards: values.extraCards === true };
}

export async function readCardSwitches(client: CardSettingsClient): Promise<CardSwitches> {
  return switchesOf((await readValues(client)).values);
}

/** Changes only the given switches; the add-on's other settings are written back as they were. */
export async function writeCardSwitches(
  client: CardSettingsClient,
  change: Partial<CardSwitches>,
): Promise<CardSwitches> {
  const current = await readValues(client);
  const result = rpc.write.output.parse(
    await client.invokePluginRpc(PLUGIN_ID, rpc.write.name, {
      revision: current.revision,
      values: { ...current.values, ...change },
    }),
  );
  if (result.status !== "saved") throw new Error(result.error);
  return switchesOf(result.values as Record<string, unknown>);
}
