import { beforeEach, expect, test, vi } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import { LanSettingsStateSchema } from "@getpaseo/protocol/paired-devices";
import { createPairedDeviceManagement } from "./index.js";
import { PreviewLanSettings } from "../../mobile-viewer/client-preview/lan-settings.js";
import { OwnerLanSettings } from "../../remote-routes/remote-access/owner-lan-settings.js";
import { PairedDeviceSession } from "../../../server/session/paired-device-session.js";
import type { PairedDeviceOperation } from "@getpaseo/protocol/paired-devices";

const state = {
  saved: { enabled: false },
  effective: null,
  choices: [],
  locked: false,
  active: false,
  restartRequired: false,
};
function fixture() {
  let allowed = true;
  const assertAuthorized = () => {
    if (!allowed) throw new Error("OWNER_CREDENTIAL_DENIED");
  };
  const ownerLan = {
    state: vi.fn(() => state),
    validate: vi.fn(),
    save: vi.fn(async () => state),
    saveOverlay: vi.fn(async () => state),
  };
  const previewLan = {
    state: vi.fn(() => state),
    validate: vi.fn(),
    save: vi.fn(async () => state),
  };
  const access = {
    list: vi.fn(() => []),
    setWakeEnabled: vi.fn(() => true),
  };
  const teams = {
    listTeams: vi.fn(() => []),
    createTeam: vi.fn(),
    createInvitation: vi.fn(),
    members: vi.fn(() => []),
    activeInvitation: vi.fn(),
    buildDownloadPreferences: vi.fn(() => ({})),
    kick: vi.fn(),
    ban: vi.fn(),
    listBans: vi.fn(() => []),
    unban: vi.fn(),
    deleteTeam: vi.fn(),
  };
  const deps = {
    serverId: "host",
    ownerLan,
    previewLan,
    access,
    preview: {
      teams,
      supportsBuildDownloads: () => false,
      buildDownloadAvailable: vi.fn(async () => true),
    },
    projects: vi.fn(async () => []),
    targets: vi.fn(async () => []),
    streamSources: vi.fn(async () => []),
    ownerOffer: vi.fn(),
    previewOffer: vi.fn(),
    pin: vi.fn(),
  };
  const service = createPairedDeviceManagement(
    deps as unknown as Parameters<typeof createPairedDeviceManagement>[0],
  );
  return {
    ...deps,
    teams,
    service,
    assertAuthorized,
    revoke: () => {
      allowed = false;
    },
  };
}
let f: ReturnType<typeof fixture>;
beforeEach(() => {
  f = fixture();
});
test("denies before parsing or dispatch for withdrawn Owner authority", async () => {
  f.revoke();
  await expect(
    f.service.execute({ action: "forged" } as unknown as PairedDeviceOperation, f.assertAuthorized),
  ).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  expect(f.ownerLan.state).not.toHaveBeenCalled();
  expect(f.access.list).not.toHaveBeenCalled();
});
test("listing uses existing principals and excludes credential material", async () => {
  f.access.list.mockReturnValueOnce([
    {
      id: "device",
      label: "Laptop",
      permissions: ["daemon.read"],
      hash: "secret",
      accountId: "private",
    },
  ] as never);
  const result = await f.service.execute({ action: "state", input: {} }, f.assertAuthorized);
  expect(JSON.stringify(result)).not.toMatch(/secret|private|hash|accountId/);
  expect(result.action).toBe("state");
});
test("validates both LAN drafts before the first write", async () => {
  f.ownerLan.validate.mockImplementationOnce(() => {
    throw new Error("OWNER_LAN_DENIED");
  });
  await expect(
    f.service.execute(
      { action: "network-save", input: { owner: { enabled: false }, preview: { enabled: false } } },
      f.assertAuthorized,
    ),
  ).rejects.toThrow("OWNER_LAN_DENIED");
  expect(f.previewLan.save).not.toHaveBeenCalled();
  expect(f.ownerLan.save).not.toHaveBeenCalled();
});
test("rejects colliding enabled ports without changing either listener", async () => {
  const selection = {
    enabled: true as const,
    interfaceName: "Ethernet",
    address: "192.168.1.3",
    port: 6792,
  };
  await expect(
    f.service.execute(
      { action: "network-save", input: { owner: selection, preview: selection } },
      f.assertAuthorized,
    ),
  ).rejects.toThrow("OWNER_LAN_DENIED");
  expect(f.previewLan.save).not.toHaveBeenCalled();
});
test("retirement during app-listener withdrawal stops the later owner write", async () => {
  f.previewLan.save.mockImplementationOnce(async () => {
    f.revoke();
    return state;
  });
  await expect(
    f.service.execute(
      { action: "network-save", input: { owner: { enabled: false }, preview: { enabled: false } } },
      f.assertAuthorized,
    ),
  ).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  expect(f.previewLan.save).toHaveBeenCalledOnce();
  expect(f.ownerLan.save).not.toHaveBeenCalled();
});
test("successful network write uses each original persistence and withdrawal owner once", async () => {
  const result = await f.service.execute(
    { action: "network-save", input: { owner: { enabled: false }, preview: { enabled: false } } },
    f.assertAuthorized,
  );
  expect(result.action).toBe("network-save");
  expect(f.ownerLan.save).toHaveBeenCalledOnce();
  expect(f.previewLan.save).toHaveBeenCalledOnce();
});
test("late list and overlay results cannot leave a retired session", async () => {
  f.projects.mockImplementationOnce(async () => {
    f.revoke();
    return [];
  });
  await expect(
    f.service.execute({ action: "state", input: {} }, f.assertAuthorized),
  ).rejects.toThrow("OWNER_CREDENTIAL_DENIED");
  expect(f.access.list).not.toHaveBeenCalled();
});
test("developer invitations are retired: no Developer grant is issued, even for registered projects", async () => {
  await expect(
    f.service.execute(
      {
        action: "developer-approve",
        input: { label: "Dev", projectIds: ["unknown"], confirmHostExecution: true },
      },
      f.assertAuthorized,
    ),
  ).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
});
test("Teams preserve configured-target validation before issuance", async () => {
  await expect(
    f.service.execute(
      {
        action: "team-create",
        input: {
          name: "Team",
          expiresInMs: 3600000,
          targets: [{ workspaceId: "workspace", scriptName: "start" }],
          streamSourceId: "stream",
        },
      },
      f.assertAuthorized,
    ),
  ).rejects.toThrow("PREVIEW_TARGET_DENIED");
  expect(f.teams.createTeam).not.toHaveBeenCalled();
});
test("session denial prevents management dispatch and late response disclosure", async () => {
  const emit = vi.fn();
  const execute = vi.fn(async () => {
    f.revoke();
    return { action: "network-state", value: { owner: state, preview: state } };
  });
  const session = new PairedDeviceSession({
    service: { execute } as never,
    canManage: () => {
      try {
        f.assertAuthorized();
        return true;
      } catch {
        return false;
      }
    },
    emit,
  });
  await session.handle({
    type: "paired.devices.request",
    requestId: "request",
    operation: { action: "network-state", input: {} },
  });
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "OWNER_CREDENTIAL_DENIED" }),
    }),
  );
  emit.mockClear();
  await session.handle({
    type: "paired.devices.request",
    requestId: "denied",
    operation: { action: "network-state", input: {} },
  });
  expect(execute).toHaveBeenCalledOnce();
});
test.each([
  { action: "overlay-adapters" as const, input: {} },
  {
    action: "overlay-adapter-save" as const,
    input: { adapter: { interfaceName: "zt0", address: "10.147.17.5" } },
  },
])("only an Owner may $action a VPN adapter", async (operation) => {
  const saveOverlayRequest = vi.fn();
  Object.assign(f.ownerLan, { saveOverlayRequest });
  f.revoke();
  await expect(f.service.execute(operation, f.assertAuthorized)).rejects.toThrow(
    "OWNER_CREDENTIAL_DENIED",
  );
  const emit = vi.fn();
  const session = new PairedDeviceSession({ service: f.service, canManage: () => false, emit });
  await session.handle({ type: "paired.devices.request", requestId: "viewer", operation });
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "OWNER_CREDENTIAL_DENIED" }),
    }),
  );
  expect(saveOverlayRequest).not.toHaveBeenCalled();
});

const ethernet = () => ({
  Ethernet: [
    { address: "10.0.0.3", netmask: "255.255.255.0", family: "IPv4", internal: false },
  ] as NetworkInterfaceInfo[],
});
const choice = { interfaceName: "Ethernet", address: "10.0.0.3" };
function realLanSettings(saved: "chosen" | "never-chosen") {
  const settings = (port: number) => ({
    read: () => (saved === "chosen" ? { enabled: true as const, ...choice, port } : undefined),
    save: () => {},
    withdraw: async () => {},
    available: () => true,
    environment: {},
    interfaces: ethernet,
  });
  const ownerLan = new OwnerLanSettings({ ...settings(6792), saveOverlay: () => {} });
  const previewLan = new PreviewLanSettings({
    ...settings(6791),
    ownerLanSelection: () => ownerLan.selection(),
  });
  return { ownerLan, previewLan };
}

// The wire schema is strict. A saved network once added `effective.enabled`, so both panels of a
// remotely managed computer answered "LAN settings unavailable".
test.each(["chosen", "never-chosen"] as const)(
  "the real LAN settings of a %s network reach a remote Owner",
  async (saved) => {
    const real = realLanSettings(saved);
    const service = createPairedDeviceManagement({
      ...f,
      ...real,
    } as unknown as Parameters<typeof createPairedDeviceManagement>[0]);
    const emit = vi.fn();
    const session = new PairedDeviceSession({ service, canManage: () => true, emit });
    await session.handle({
      type: "paired.devices.request",
      requestId: "network",
      operation: { action: "network-state", input: {} },
    });
    expect(emit).toHaveBeenCalledWith({
      type: "paired.devices.response",
      payload: {
        requestId: "network",
        result: {
          action: "network-state",
          value: {
            owner: expect.objectContaining({ effective: expect.objectContaining(choice) }),
            preview: expect.objectContaining({ effective: expect.objectContaining(choice) }),
          },
        },
      },
    });
    for (const reported of [real.ownerLan.state(), real.previewLan.state()])
      expect(() => LanSettingsStateSchema.parse(reported)).not.toThrow();
    await expect(
      service.execute({ action: "overlay-save", input: { enabled: true } }, f.assertAuthorized),
    ).resolves.toMatchObject({ action: "overlay-save" });
  },
);

test("a limited device is never listed here under a name that reads as Full Access", async () => {
  const limited = fixture();
  limited.access.list.mockReturnValue([
    { id: "tablet", label: "Tablet", permissions: [], toggles: ["terminal"] },
    { id: "mine", label: "Phone", permissions: [] },
  ] as never);
  const result = await limited.service.execute(
    { action: "state", input: {} },
    limited.assertAuthorized,
  );
  expect(result).toMatchObject({
    value: { principals: [{ label: "Tablet (limited)" }, { label: "Phone" }] },
  });
  // The reply an older app reads gets no new field.
  expect(JSON.stringify(result)).not.toContain("toggles");
});
