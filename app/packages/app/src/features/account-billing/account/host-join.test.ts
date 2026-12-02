import { expect, test } from "vitest";
import type { HostProfile } from "@/types/host-connection";
import { hostIdentityKey } from "./discovery-model";
import { planAccountHostJoins } from "./host-join";

const PUBLIC_KEY = "A".repeat(42) + "E=";
const OTHER_KEY = "B".repeat(42) + "E=";

function entry(serverId: string, daemonPublicKeyB64 = PUBLIC_KEY) {
  return {
    offer: {
      serverId,
      daemonPublicKeyB64,
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
    },
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
}

function savedRelay(serverId: string, daemonPublicKeyB64 = PUBLIC_KEY): HostProfile {
  return {
    serverId,
    connections: [
      {
        id: "relay:relay.example.test:443",
        type: "relay",
        relayEndpoint: "relay.example.test:443",
        useTls: true,
        daemonPublicKeyB64,
      },
    ],
  } as unknown as HostProfile;
}

function plan(
  input: Partial<Parameters<typeof planAccountHostJoins>[0]> & {
    entries: ReturnType<typeof entry>[];
  },
) {
  return planAccountHostJoins({
    saved: [],
    selectedServerIds: new Set(),
    announcedKeys: new Set(),
    admittedServerIds: new Set(),
    ...input,
  });
}

test("a new, unselected computer is announced but not admitted", () => {
  const rows = plan({ entries: [entry("srv_new")] });
  expect(rows.announce.map((row) => row.entry.offer.serverId)).toEqual(["srv_new"]);
  expect(rows.admit).toEqual([]);
});

test("a selected computer is admitted exactly once", () => {
  const rows = plan({ entries: [entry("srv_new")], selectedServerIds: new Set(["srv_new"]) });
  expect(rows.admit.map((row) => row.entry.offer.serverId)).toEqual(["srv_new"]);
  const again = plan({
    entries: [entry("srv_new")],
    selectedServerIds: new Set(["srv_new"]),
    admittedServerIds: new Set(["srv_new"]),
  });
  expect(again.admit).toEqual([]);
});

test("an already announced computer is not announced again but is still admitted", () => {
  const key = hostIdentityKey(entry("srv_new"));
  const rows = plan({
    entries: [entry("srv_new")],
    selectedServerIds: new Set(["srv_new"]),
    announcedKeys: new Set([key]),
  });
  expect(rows.announce).toEqual([]);
  expect(rows.admit.map((row) => row.entry.offer.serverId)).toEqual(["srv_new"]);
});

test("a saved computer is neither announced nor admitted", () => {
  const rows = plan({
    entries: [entry("srv_saved")],
    saved: [savedRelay("srv_saved")],
    selectedServerIds: new Set(["srv_saved"]),
  });
  expect(rows.announce).toEqual([]);
  expect(rows.admit).toEqual([]);
});

test("a saved computer whose key changed is never auto-admitted", () => {
  const rows = plan({
    entries: [entry("srv_saved", OTHER_KEY)],
    saved: [savedRelay("srv_saved", PUBLIC_KEY)],
    selectedServerIds: new Set(["srv_saved"]),
  });
  expect(rows.announce).toEqual([]);
  expect(rows.admit).toEqual([]);
});

test("the local computer is neither announced nor admitted", () => {
  const rows = plan({
    entries: [entry("srv_self"), entry("srv_peer")],
    selectedServerIds: new Set(["srv_self", "srv_peer"]),
    excludeServerIds: new Set(["srv_self"]),
  });
  expect(rows.announce.map((row) => row.entry.offer.serverId)).toEqual(["srv_peer"]);
  expect(rows.admit.map((row) => row.entry.offer.serverId)).toEqual(["srv_peer"]);
});

test("an expired lease is ignored", () => {
  const rows = plan({
    entries: [{ ...entry("srv_expired"), expiresAt: new Date(Date.now() - 1_000).toISOString() }],
    selectedServerIds: new Set(["srv_expired"]),
  });
  expect(rows.announce).toEqual([]);
  expect(rows.admit).toEqual([]);
});
