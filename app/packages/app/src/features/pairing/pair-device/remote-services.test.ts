import { beforeEach, expect, test, vi } from "vitest";
import { createRemotePairDeviceServices } from "./remote-services";
import { useSessionStore } from "@/stores/session-store";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
const manage = vi.hoisted(() => vi.fn());
vi.mock("./owner-host-manager", () => ({ managePairedOwnerHost: manage }));
const client = {
  managePairedDevices: vi.fn(),
  getPreviewAccessState: vi.fn(),
  approvePreviewAccess: vi.fn(),
  revokePreviewAccess: vi.fn(),
  restartServer: vi.fn(),
};
beforeEach(() => {
  vi.clearAllMocks();
});
const services = () =>
  createRemotePairDeviceServices("selected-host", client as unknown as DaemonClient);
test("Owner invitations keep the existing account-verified authority", async () => {
  manage.mockRejectedValueOnce(new Error("OWNER_ACCOUNT_DENIED"));
  await expect(services().owner.approve({ label: "Laptop", permissions: [] })).rejects.toThrow(
    "OWNER_ACCOUNT_DENIED",
  );
  expect(manage).toHaveBeenCalledWith({
    serverId: "selected-host",
    action: "approve",
    label: "Laptop",
  });
  expect(client.managePairedDevices).not.toHaveBeenCalled();
});
test("viewer desktop management uses the selected host and retains account verification", async () => {
  manage.mockRejectedValueOnce(new Error("OWNER_ACCOUNT_DENIED"));
  await expect(
    services().owner.manageHost!({ serverId: "other-host", action: "list" }),
  ).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  expect(manage).toHaveBeenCalledWith({ serverId: "selected-host", action: "list" });
  expect(client.managePairedDevices).not.toHaveBeenCalled();
});
test("device state rejects a response from a different computer", async () => {
  client.managePairedDevices.mockResolvedValueOnce({
    action: "state",
    value: { serverId: "other-host", principals: [] },
  });
  await expect(services().owner.hostState()).rejects.toThrow("OWNER_CONNECTION_UNAVAILABLE");
});
test("device state lists owner devices while identifying this connection", async () => {
  client.managePairedDevices.mockResolvedValue({
    action: "state",
    value: {
      serverId: "selected-host",
      permissions: [],
      projects: [],
      principals: [{ id: "self", label: "This client", permissions: [], self: true }],
    },
  });
  const remote = services();
  expect((await remote.owner.hostState()).principals.map((p) => p.id)).toEqual(["self"]);
  expect(remote.selfId).toBe("self");
});
test("network changes issue one combined request and never retry an unknown result", async () => {
  client.managePairedDevices.mockRejectedValueOnce(new Error("OWNER_CONNECTION_CLOSED"));
  const draft = { owner: { enabled: false as const }, preview: { enabled: false as const } };
  await expect(services().saveNetwork(draft)).rejects.toThrow("OWNER_CONNECTION_CLOSED");
  expect(client.managePairedDevices).toHaveBeenCalledExactlyOnceWith({
    action: "network-save",
    input: draft,
  });
});
test("mismatched actions cannot be published as success", async () => {
  client.managePairedDevices.mockResolvedValueOnce({ action: "wake", value: { ok: true } });
  await expect(services().owner.lanState!()).rejects.toThrow("OWNER_CONNECTION_UNAVAILABLE");
});
test("app invitations and revocation use the selected daemon client", async () => {
  const remote = services();
  const target = { workspaceId: "workspace", scriptName: "start", label: "Viewer" };
  await remote.preview.approve(target);
  await remote.preview.revoke({ deviceId: "viewer" });
  expect(client.approvePreviewAccess).toHaveBeenCalledWith(target);
  expect(client.revokePreviewAccess).toHaveBeenCalledWith({ deviceId: "viewer" });
  expect(manage).not.toHaveBeenCalled();
});
test("a limited device takes its name and toggles from the owner list", async () => {
  useSessionStore.getState().initializeSession("selected-host", null);
  useSessionStore.getState().updateSessionServerInfo("selected-host", {
    serverId: "selected-host",
    features: { deviceToggles: true },
  } as never);
  client.managePairedDevices.mockResolvedValue({
    action: "state",
    value: {
      serverId: "selected-host",
      permissions: [],
      projects: [],
      principals: [
        { id: "tablet", label: "Tablet (limited)", permissions: [] },
        { id: "mine", label: "Phone", permissions: [] },
      ],
    },
  });
  manage.mockResolvedValue({
    action: "list",
    principals: [{ id: "tablet", label: "Tablet", toggles: ["terminal"] }, { id: "mine" }],
  });
  const { principals } = await services().owner.hostState();
  expect(principals).toEqual([
    { id: "tablet", label: "Tablet", permissions: [], toggles: ["terminal"] },
    { id: "mine", label: "Phone", permissions: [] },
  ]);
});
test("a host advertising invitation permissions receives the chosen set", async () => {
  useSessionStore.getState().initializeSession("chosen-host", null);
  useSessionStore.getState().updateSessionServerInfo("chosen-host", {
    serverId: "chosen-host",
    features: { deviceInvitationPermissions: true },
  } as never);
  manage.mockResolvedValueOnce({ action: "approve", invitation: { code: "123456" } });
  const chosen = createRemotePairDeviceServices(
    "chosen-host",
    client as unknown as DaemonClient,
  );
  await chosen.owner.approve({ label: "Laptop", permissions: ["daemon.read", "workspace.read"] });
  expect(manage).toHaveBeenCalledWith({
    serverId: "chosen-host",
    action: "approve",
    label: "Laptop",
    permissions: ["daemon.read", "workspace.read"],
  });
  useSessionStore.getState().clearSession("chosen-host");
});
