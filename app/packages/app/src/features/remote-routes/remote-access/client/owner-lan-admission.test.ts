import { beforeAll, expect, test, vi } from "vitest";
import { createOwnerTransport } from "./admitted-transport";
import type { EnrollmentRecord } from "./enrollment-client";
import { DaemonClient } from "../../../../../../client/src/daemon-client";
// The client loads its message validator on first connect. Compiling it can outlast a test's
// time limit, so load it once here; the tests time behaviour, not that load.
beforeAll(async () => {
  await import("@getpaseo/protocol/validation/ws-outbound");
}, 60_000);
test("forged route marker without a saved pin fails before opening any network connection", async () => {
  const open = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => {
      throw new Error("OWNER_REPAIR_REQUIRED");
    },
    open,
    expectedEndpoint: "192.168.1.2:6792",
  });
  const errors = vi.fn();
  transport.onError(errors);
  await vi.waitFor(() => expect(errors).toHaveBeenCalledOnce());
  expect(open).not.toHaveBeenCalled();
  transport.close();
});
test("owner transport preserves mandatory upgrade denial and prevents automatic reconnect", async () => {
  const open = vi.fn(async () => {
    throw new Error("E2EE_UPDATE_REQUIRED");
  });
  const record: EnrollmentRecord = {
    principalId: "principal",
    label: "device",
    credential: "credential",
    permissions: ["workspace.read"],
    offer: {
      kind: "amble-owner-lan-v1",
      serverId: "host",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      endpoint: { address: "192.168.1.2", port: 6792 },
    },
  };
  const factory = vi.fn(() =>
    createOwnerTransport("host", {
      read: async () => record,
      open,
      expectedEndpoint: "192.168.1.2:6792",
    }),
  );
  const client = new DaemonClient({
    url: "paseo-owner://host",
    clientId: "fixture",
    transportFactory: factory,
  });
  try {
    await expect(client.connect()).rejects.toThrow("E2EE_UPDATE_REQUIRED");
    client.ensureConnected();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(factory).toHaveBeenCalledOnce();
    expect(client.lastError).toContain("E2EE_UPDATE_REQUIRED");
  } finally {
    await client.close();
  }
});
test("a saved pin cannot authorize another endpoint selected by editable profile metadata", async () => {
  const record: EnrollmentRecord = {
    principalId: "principal",
    label: "device",
    credential: "credential",
    permissions: ["workspace.read"],
    offer: {
      kind: "amble-owner-lan-v1",
      serverId: "host",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      endpoint: { address: "192.168.1.2", port: 6792 },
    },
  };
  const open = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => record,
    open,
    expectedEndpoint: "192.168.1.3:6792",
  });
  const errors = vi.fn();
  transport.onError(errors);
  await vi.waitFor(() => expect(errors).toHaveBeenCalledOnce());
  expect(open).not.toHaveBeenCalled();
  transport.close();
});
