import type { PluginPeopleAccount } from "@amble/plugin/client";

// Store clients do not execute downloaded plugin bundles. Do not advertise People.
export const supportsPeopleClient = false;
const unavailable: PluginPeopleAccount = {
  phase: "unavailable",
  reason: "unsupported-device",
  userId: null,
  scope: null,
  active: false,
  exchange: async () => {
    throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
  },
  createId: () => {
    throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
  },
};
export function createPeopleClient(_lifetime: AbortSignal) {
  return { useAccount: (_active = true) => unavailable };
}
