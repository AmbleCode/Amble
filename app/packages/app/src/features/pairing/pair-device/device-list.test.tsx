/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
import { i18n } from "@/i18n/i18next";
import { ConnectedDevicesView } from "@/devices";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { RemotePairDeviceAccessSection } from "./remote-management";

const fixture = vi.hoisted(() => ({
  manage: vi.fn(),
  openExternalUrl: vi.fn(async () => {}),
  sessions: [] as object[],
  serverInfo: {
    permissions: ["access.manage", "daemon.manage", "permissions.manage"],
    features: { connectedClients: true, connectedHosts: false, deviceToggles: true },
  },
  client: null as object | null,
}));
// Switches jump to their end state, so no animation frame is left running after the test.
vi.mock("react-native-reanimated", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-reanimated")>()),
  withTiming: (value: unknown) => value,
  withSpring: (value: unknown) => value,
}));
vi.mock("./owner-host-manager", () => ({ managePairedOwnerHost: fixture.manage }));
vi.mock("@/features/pairing/client-identity/ui", () => ({ updateSavedPairings: async () => null }));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountSessionGeneration: () => 0,
  subscribeAccountSession: () => () => {},
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: fixture.openExternalUrl }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/features/remote-routes/remote-access/owner-invitation-qr", () => ({
  OwnerInvitationQr: () => null,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { pc: { serverInfo: fixture.serverInfo } } }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeSnapshot: () => ({ connectionStatus: "online" }),
  useHosts: () => [{ serverId: "pc", label: "Test PC" }],
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  SHEET_HORIZONTAL_PADDING_SCALE: 6,
  AdaptiveModalSheet: ({
    visible,
    children,
    footer,
  }: React.PropsWithChildren<{ visible: boolean; footer?: React.ReactNode }>) =>
    visible ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
}));

function session(sessionId: string, principalId: string, extra: object = {}) {
  return {
    sessionId,
    principalId,
    isCurrentSession: false,
    name: sessionId,
    platform: null,
    clientType: "mobile",
    appVersion: null,
    transport: "relay",
    permissions: ["daemon.read"],
    connectedAt: new Date().toISOString(),
    socketCount: 1,
    ...extra,
  };
}

const principals = [
  { id: "ipad", label: "Test iPad" },
  { id: "pixel", label: "Test Pixel", toggles: ["chats.read"], lastSeenAt: 1000 },
];

void i18n;

beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.sessions = [
    session("This app", "owner", { isCurrentSession: true, transport: "local" }),
    session("Tablet session", "ipad"),
    session("Routed guest", "ipad", { viaSessionId: "link", transport: "via" }),
  ];
  fixture.client = {
    observeConnectedClients: () => ({
      ready: Promise.resolve({ sessions: fixture.sessions }),
      subscribe: () => () => {},
      release: async () => {},
    }),
  };
  fixture.manage
    .mockReset()
    .mockImplementation(async ({ action }: { action: string }) =>
      action === "list"
        ? { action: "list", serverId: "pc", principals, users: [] }
        : { action, ok: true },
    );
});
afterEach(cleanup);

function renderPage() {
  return render(
    <ConnectedDevicesView serverId="pc">
      <RemotePairDeviceAccessSection serverId="pc" />
    </ConnectedDevicesView>,
  );
}

it("draws one list: a paired device's session joins its record and an offline one stays", async () => {
  const view = renderPage();
  const ipad = await view.findByTestId("access-row-owner:ipad");
  await waitFor(() => expect(within(ipad).getByText("Connected")).toBeTruthy());
  expect(within(view.getByTestId("access-row-owner:pixel")).getByText(/^Offline/)).toBeTruthy();
  expect(view.queryByTestId("devices-connected-clients-card")).toBeNull();
  // The joined session has no row of its own; an unpaired and a routed one keep theirs.
  expect(view.queryByTestId("devices-client-Tablet session")).toBeNull();
  expect(view.getByTestId("devices-client-This app")).toBeTruthy();
  expect(view.getByTestId("devices-client-Routed guest")).toBeTruthy();
});

it("revokes an offline device after review", async () => {
  const view = renderPage();
  await view.findByTestId("access-row-owner:pixel");
  fireEvent.click(
    within(view.getByTestId("access-row-owner:pixel-toggle")).getAllByRole("button")[0]!,
  );
  fireEvent.click(view.getByRole("button", { name: "Revoke Test Pixel" }));
  expect(fixture.manage).not.toHaveBeenCalledWith(expect.objectContaining({ action: "revoke" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke 1 grant" }));
  await waitFor(() =>
    expect(fixture.manage).toHaveBeenCalledWith({
      serverId: "pc",
      action: "revoke",
      principalId: "pixel",
      kind: "owner",
    }),
  );
});

it("changes what an offline limited device may do", async () => {
  const view = renderPage();
  await view.findByTestId("access-row-owner:pixel");
  fireEvent.click(
    within(view.getByTestId("access-row-owner:pixel-toggle")).getAllByRole("button")[0]!,
  );
  fireEvent.click(view.getByRole("button", { name: "Edit Test Pixel" }));
  fireEvent.click(view.getByRole("switch", { name: "See files" }));
  fireEvent.click(view.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(fixture.manage).toHaveBeenCalledWith({
      serverId: "pc",
      action: "set-toggles",
      principalId: "pixel",
      toggles: ["chats.read", "files.read"],
    }),
  );
});

it("keeps the live sessions and claims nothing about pairings when records cannot load", async () => {
  fixture.manage.mockRejectedValue(new Error("OWNER_ACCOUNT_DENIED"));
  const view = renderPage();
  await view.findByRole("alert");
  expect(await view.findByTestId("devices-client-Tablet session")).toBeTruthy();
  expect(view.queryByText("No devices paired yet")).toBeNull();
});

it("labels an owner connection as full access and explains partial permissions in words", async () => {
  const ownerPermissions = DAEMON_PERMISSIONS.filter((permission) => permission !== "app.share");
  fixture.sessions = [
    session("Owner session", "guest-owner", { permissions: ownerPermissions }),
    session("Partial session", "guest-partial", {
      permissions: ["daemon.read", "workspace.write"],
    }),
  ];
  const view = renderPage();
  const owner = await view.findByTestId("devices-client-Owner session");
  expect(within(owner).getByText("Full access")).toBeTruthy();
  expect(within(owner).queryByText("Limited")).toBeNull();
  const partial = view.getByTestId("devices-client-Partial session");
  expect(within(partial).getByText("Limited")).toBeTruthy();
  fireEvent.click(
    within(view.getByTestId("devices-client-Partial session-toggle")).getAllByRole("button")[0]!,
  );
  expect(await view.findByText("See settings")).toBeTruthy();
  expect(view.getByText("Change files")).toBeTruthy();
  // Every permission has a cell, held or not, with the computer's name for it underneath.
  const cell = (raw: string) => within(view.getByTestId(`access-cell-${raw}`));
  expect(cell("daemon.read").getByText("daemon.read")).toBeTruthy();
  expect(view.getByLabelText("Change files: allowed")).toBeTruthy();
  expect(view.getByLabelText("Change settings: not allowed")).toBeTruthy();
  expect(view.getByLabelText("Manage devices: not allowed")).toBeTruthy();
  expect(view.queryByTestId("access-cell-app.share")).toBeNull();
});

it("points device update guidance to Amble's update page", async () => {
  const previous = fixture.serverInfo.features;
  fixture.serverInfo.features = { ...previous, connectedClients: false };
  try {
    const view = renderPage();
    expect(await view.findByText("Update this host to view connected devices")).toBeTruthy();
    const link = view.getByRole("link", { name: "How to update" });
    fireEvent.click(link);
    expect(fixture.openExternalUrl).toHaveBeenCalledWith(
      "https://www.amblecode.com/docs/updates.html",
    );
  } finally {
    fixture.serverInfo.features = previous;
  }
});

describe("editing a paired device's access", () => {
  const held = ["daemon.read", "workspace.read", "workspace.write"];
  const previous = fixture.serverInfo.features;
  beforeEach(() => {
    fixture.serverInfo.features = { ...previous, devicePermissions: true } as typeof previous;
    fixture.manage.mockImplementation(async ({ action }: { action: string }) =>
      action === "list"
        ? {
            action: "list",
            serverId: "pc",
            principals: [{ id: "ipad", label: "Test iPad", permissions: held }],
            users: [],
          }
        : { action, ok: true },
    );
  });
  afterEach(() => {
    fixture.serverInfo.features = previous;
  });

  async function open() {
    const view = renderPage();
    await view.findByTestId("access-row-owner:ipad");
    fireEvent.click(
      within(view.getByTestId("access-row-owner:ipad-toggle")).getAllByRole("button")[0]!,
    );
    return view;
  }
  const writes = () =>
    fixture.manage.mock.calls.filter(([input]) => input.action === "set-permissions");

  it("is read-only until Edit access is pressed", async () => {
    const view = await open();
    expect(view.getByLabelText("Change files: allowed")).toBeTruthy();
    expect(view.queryByRole("checkbox", { name: "Change files" })).toBeNull();
    expect(view.getByText("Limited")).toBeTruthy();
  });

  it("saves the ticked permissions for that device", async () => {
    const view = await open();
    fireEvent.click(view.getByRole("button", { name: "Edit access: Test iPad" }));
    fireEvent.click(view.getByRole("checkbox", { name: "Change files" }));
    fireEvent.click(view.getByRole("checkbox", { name: "Publish apps" }));
    expect(writes()).toHaveLength(0);
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions: ["daemon.read", "workspace.read", "publish.manage"],
      }),
    );
    await view.findByRole("button", { name: "Edit access: Test iPad" });
  });

  it("changes nothing on Cancel", async () => {
    const view = await open();
    fireEvent.click(view.getByRole("button", { name: "Edit access: Test iPad" }));
    fireEvent.click(view.getByRole("checkbox", { name: "Change files" }));
    fireEvent.click(view.getByRole("button", { name: "Cancel" }));
    expect(writes()).toHaveLength(0);
    expect(view.getByLabelText("Change files: allowed")).toBeTruthy();
  });

  it("grants host management to a limited device by switching it to Full Access permissions", async () => {
    fixture.manage.mockImplementation(async ({ action }: { action: string }) =>
      action === "list"
        ? {
            action: "list",
            serverId: "pc",
            principals: [
              {
                id: "pixel",
                label: "Test Pixel",
                permissions: ["workspace.read"],
                toggles: ["chats.read"],
              },
            ],
            users: [],
          }
        : { action, ok: true },
    );
    const view = renderPage();
    await view.findByTestId("access-row-owner:pixel");
    fireEvent.click(
      within(view.getByTestId("access-row-owner:pixel-toggle")).getAllByRole("button")[0]!,
    );
    fireEvent.click(view.getByRole("button", { name: "Edit Test Pixel" }));
    fireEvent.click(view.getByRole("button", { name: "Change permissions" }));
    fireEvent.click(view.getByRole("checkbox", { name: "Change settings" }));
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "pixel",
        permissions: ["daemon.manage", "workspace.read"],
      }),
    );
  });

  it("keeps the edits on screen when the computer refuses them", async () => {
    const view = await open();
    fireEvent.click(view.getByRole("button", { name: "Edit access: Test iPad" }));
    fireEvent.click(view.getByRole("checkbox", { name: "Change files" }));
    fixture.manage.mockRejectedValue(new Error("OWNER_ACCOUNT_DENIED"));
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await view.findByRole("alert");
    expect(view.getByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  it("is not offered on this device itself", async () => {
    fixture.manage.mockImplementation(async () => ({
      action: "list",
      serverId: "pc",
      principals: [{ id: "ipad", label: "Test iPad", permissions: held, self: true }],
      users: [],
    }));
    const view = await open();
    expect(view.queryByRole("button", { name: "Edit access: Test iPad" })).toBeNull();
  });

  it("is not offered by a computer that cannot do it", async () => {
    fixture.serverInfo.features = previous;
    const view = await open();
    expect(view.queryByRole("button", { name: "Edit access: Test iPad" })).toBeNull();
  });

  it("is not offered by a device without the Change permissions permission", async () => {
    const permissions = fixture.serverInfo.permissions;
    fixture.serverInfo.permissions = ["access.manage", "daemon.manage"];
    try {
      const view = await open();
      expect(view.queryByRole("button", { name: "Edit access: Test iPad" })).toBeNull();
    } finally {
      fixture.serverInfo.permissions = permissions;
    }
  });
});

describe("Use my connected accounts", () => {
  const previous = fixture.serverInfo.features;
  function host(
    connectedAccounts: boolean | undefined,
    supported = true,
    permissions: readonly string[] = ["daemon.read"],
  ) {
    fixture.serverInfo.features = {
      ...previous,
      devicePermissions: true,
      deviceConnectedAccounts: supported,
    } as typeof previous;
    fixture.manage.mockImplementation(async ({ action }: { action: string }) =>
      action === "list"
        ? {
            action: "list",
            serverId: "pc",
            principals: [
              {
                id: "ipad",
                label: "Test iPad",
                permissions,
                ...(connectedAccounts === undefined ? {} : { connectedAccounts }),
              },
            ],
            users: [],
          }
        : { action, ok: true },
    );
  }
  afterEach(() => {
    fixture.serverInfo.features = previous;
  });
  async function open() {
    const view = renderPage();
    await view.findByTestId("access-row-owner:ipad");
    fireEvent.click(
      within(view.getByTestId("access-row-owner:ipad-toggle")).getAllByRole("button")[0]!,
    );
    return view;
  }

  it.each([
    [false, true],
    [true, false],
  ])("starts %s and saves %s after one tick", async (before, after) => {
    host(before);
    const view = await open();
    expect(
      view.getByLabelText(`Use my connected accounts: ${before ? "allowed" : "not allowed"}`),
    ).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Edit access: Test iPad" }));
    fireEvent.click(view.getByRole("checkbox", { name: "Use my connected accounts" }));
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions: ["daemon.read"],
        connectedAccounts: after,
      }),
    );
  });

  it.each([
    { choice: "keeps connected accounts off", optIn: false },
    { choice: "saves an explicit opt-in", optIn: true },
  ])("$choice after reducing Full Access", async ({ optIn }) => {
    const permissions = FULL_ACCESS_PERMISSIONS.filter((item) => item !== "workspace.write");
    host(true, true, FULL_ACCESS_PERMISSIONS);
    const view = await open();
    fireEvent.click(view.getByRole("button", { name: "Edit access: Test iPad" }));
    const accounts = view.getByRole("checkbox", { name: "Use my connected accounts" });
    expect(accounts.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(view.getByRole("checkbox", { name: "Change files" }));
    expect(accounts.getAttribute("aria-checked")).toBe("false");
    if (optIn) {
      fireEvent.click(accounts);
      expect(accounts.getAttribute("aria-checked")).toBe("true");
    }
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions,
        connectedAccounts: optIn,
      }),
    );
  });

  it("is not shown, asked for or sent to a computer without the setting", async () => {
    host(undefined, false);
    const view = await open();
    expect(view.queryByTestId("access-cell-connected.accounts")).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Edit access: Test iPad" }));
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions: ["daemon.read"],
      }),
    );
    expect(fixture.manage.mock.calls.some(([input]) => "includeConnectedAccounts" in input)).toBe(
      false,
    );
  });
});
