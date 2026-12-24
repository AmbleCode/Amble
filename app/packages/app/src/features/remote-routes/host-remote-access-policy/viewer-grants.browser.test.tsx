import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopHostBridge } from "@/desktop/host";
type OwnerResult = Awaited<
  ReturnType<NonNullable<NonNullable<DesktopHostBridge["remoteOwner"]>["manageHost"]>>
>;

const fixture = vi.hoisted(() => ({
  connected: true,
  supported: true,
  owner: true,
  devices: [
    {
      id: "viewer-1",
      label: "Pat's phone",
      workspaceId: "w",
      scriptName: "app",
      desktopAccess: false,
    },
  ],
  localSet: vi.fn(async () => ({ ok: true })),
  remoteManage: vi.fn(async (input: { action: string }) =>
    input.action === "list"
      ? { action: "list", users: [{ id: "viewer-1", label: "Pat's phone", desktopAccess: false }] }
      : { action: "desktop-access", ok: true },
  ),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: () => fixture.supported,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: { host: { serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : [] } } },
    }),
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => ({
    hostState: async () => ({ devices: fixture.devices }),
    desktopAccess: fixture.localSet,
  }),
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => ({ remoteOwner: { manageHost: fixture.remoteManage } }),
}));
vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    disabled,
    onValueChange,
    accessibilityLabel,
  }: {
    value: boolean;
    disabled?: boolean;
    onValueChange(value: boolean): void;
    accessibilityLabel: string;
  }) => {
    const toggle = React.useCallback(() => onValueChange(!value), [onValueChange, value]);
    return (
      <button
        type="button"
        role="switch"
        aria-label={accessibilityLabel}
        aria-checked={value}
        disabled={disabled}
        onClick={toggle}
      />
    );
  },
}));

import { ViewerDesktopGrants } from "./viewer-grants";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";

describe("ViewerDesktopGrants", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    fixture.connected = true;
    fixture.supported = true;
    fixture.owner = true;
    fixture.localSet.mockClear();
    fixture.remoteManage.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("grants desktop scope locally without replacing the app share", async () => {
    await act(async () => root.render(<ViewerDesktopGrants serverId="host" />));
    await act(async () => {});
    expect(container.textContent).toContain("Viewer");
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Allow remote desktop for Pat\'s phone"]')
        ?.click(),
    );
    expect(fixture.localSet).toHaveBeenCalledWith({ deviceId: "viewer-1", enabled: true });
    expect(container.textContent).toContain("Desktop access granted");
  });

  it("uses authenticated remote owner management for the selected host", async () => {
    await act(async () => root.render(<ViewerDesktopGrants serverId="host" remote />));
    await act(async () => {});
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Allow remote desktop for Pat\'s phone"]')
        ?.click(),
    );
    expect(fixture.remoteManage).toHaveBeenCalledWith({
      serverId: "host",
      action: "desktop-access",
      principalId: "viewer-1",
      enabled: true,
    });
    expect(fixture.localSet).not.toHaveBeenCalled();
  });

  it("never offers a grant on an old host or to a non-owner", async () => {
    fixture.supported = false;
    await act(async () => root.render(<ViewerDesktopGrants serverId="host" />));
    expect(container.textContent).toBe("");
    fixture.supported = true;
    fixture.owner = false;
    await act(async () => root.render(<ViewerDesktopGrants serverId="host" />));
    expect(container.textContent).toContain("authenticated owner");
    expect(fixture.localSet).not.toHaveBeenCalled();
  });

  it("does not claim an empty viewer list when loading it fails", async () => {
    fixture.remoteManage.mockRejectedValueOnce(new Error("offline"));
    await act(async () => root.render(<ViewerDesktopGrants serverId="host" remote />));
    await act(async () => {});
    expect(container.textContent).toContain("Viewer desktop grants could not be loaded");
    expect(container.textContent).not.toContain("No paired viewer devices yet");
  });

  it("uses the selected-host browser adapter and reports owning-account denial", async () => {
    const manage = vi.fn(async () => {
      throw new Error("OWNER_ACCOUNT_DENIED");
    });
    await act(async () =>
      root.render(<ViewerDesktopGrants serverId="host" remote manageHost={manage} />),
    );
    expect(manage).toHaveBeenCalledWith({ serverId: "host", action: "list" });
    expect(fixture.remoteManage).not.toHaveBeenCalled();
    expect(container.textContent).toContain("This connection can't manage viewer desktop access");
    expect(container.textContent).not.toContain("No paired viewer devices yet");
  });

  it("retires an outstanding grant read when its panel is hidden", async () => {
    let finish: (value: OwnerResult) => void = () => {};
    const manage = vi.fn(
      () =>
        new Promise<OwnerResult>((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () =>
      root.render(
        <PanelVisibilityProvider visible={false}>
          <ViewerDesktopGrants serverId="host" remote manageHost={manage} />
        </PanelVisibilityProvider>,
      ),
    );
    expect(manage).not.toHaveBeenCalled();
    await act(async () =>
      root.render(
        <PanelVisibilityProvider visible>
          <ViewerDesktopGrants serverId="host" remote manageHost={manage} />
        </PanelVisibilityProvider>,
      ),
    );
    expect(manage).toHaveBeenCalledTimes(1);
    await act(async () =>
      root.render(
        <PanelVisibilityProvider visible={false}>
          <ViewerDesktopGrants serverId="host" remote manageHost={manage} />
        </PanelVisibilityProvider>,
      ),
    );
    await act(async () =>
      finish({
        type: "amble.owner.managed",
        action: "list",
        serverId: "host",
        principals: [],
        users: [
          {
            id: "late",
            label: "Retired viewer",
            workspaceId: "w",
            scriptName: "app",
            desktopAccess: true,
          },
        ],
      }),
    );
    expect(container.textContent).not.toContain("Retired viewer");
  });
});
