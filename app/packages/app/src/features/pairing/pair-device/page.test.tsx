/** @vitest-environment jsdom */
import React, { useCallback, useState } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PairedDevicesPage } from "./page";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";

const fixture = vi.hoisted(() => ({
  connected: true,
  allowed: true,
  supported: true,
  generation: 1,
  client: {},
  services: { remote: true },
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerIdState: () => ({ status: "ready", serverId: null }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeSnapshot: () => null,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: fixture.allowed ? ["access.manage", "daemon.manage"] : [],
            features: { pairedDeviceManagement: fixture.supported },
          },
        },
      },
    }),
}));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountSessionGeneration: () => fixture.generation,
  subscribeAccountSession: () => () => {},
}));
vi.mock("./remote-services", () => ({ createRemotePairDeviceServices: () => fixture.services }));
vi.mock("./remote-management", () => ({
  RemotePairDeviceAccessSection: () => <span>Legacy Owner management</span>,
}));
vi.mock("./remote-app-access", () => ({
  RemoteAppAccessSection: () => <span>Legacy app access</span>,
}));
vi.mock("./section", () => ({
  PairDeviceAccessSection: () => <span>Local</span>,
  LocalPairDeviceAccessSection: () => {
    const [draft, setDraft] = useState("");
    const visible = usePanelVisible();
    const change = useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => setDraft(event.target.value),
      [],
    );
    return (
      <input
        aria-label="Retained device draft"
        data-visible={String(visible)}
        value={draft}
        onChange={change}
      />
    );
  },
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.connected = true;
  fixture.allowed = true;
  fixture.supported = true;
  fixture.generation = 1;
});
afterEach(cleanup);

test("disconnect and parent hiding preserve drafts while pausing the remote page", () => {
  const page = (visible: boolean) => (
    <PanelVisibilityProvider visible={visible}>
      <PairedDevicesPage serverId="host" />
    </PanelVisibilityProvider>
  );
  const view = render(page(true));
  const draft = view.getByLabelText("Retained device draft") as HTMLInputElement;
  fireEvent.change(draft, { target: { value: "Owner phone" } });
  fixture.connected = false;
  view.rerender(page(true));
  expect(view.getByText(/Reconnect and refresh/)).toBeTruthy();
  expect(draft.dataset.visible).toBe("false");
  fixture.connected = true;
  view.rerender(page(false));
  expect(draft.dataset.visible).toBe("false");
  view.rerender(page(true));
  expect(draft.dataset.visible).toBe("true");
  expect(draft.value).toBe("Owner phone");
});

test("account replacement retires drafts and live Owner withdrawal removes management", () => {
  const view = render(<PairedDevicesPage serverId="host" />);
  fireEvent.change(view.getByLabelText("Retained device draft"), {
    target: { value: "Old account" },
  });
  fixture.generation++;
  view.rerender(<PairedDevicesPage serverId="host" />);
  expect((view.getByLabelText("Retained device draft") as HTMLInputElement).value).toBe("");
  fixture.allowed = false;
  view.rerender(<PairedDevicesPage serverId="host" />);
  expect(view.queryByLabelText("Retained device draft")).toBeNull();
  expect(view.getByText(/OWNER_CREDENTIAL_DENIED/)).toBeTruthy();
});

test("old hosts retain the combined device list with update guidance and no app catalogue", () => {
  fixture.supported = false;
  const view = render(<PairedDevicesPage serverId="host" />);
  expect(view.getByText(/Update this computer/)).toBeTruthy();
  expect(view.getByText("Legacy Owner management")).toBeTruthy();
  expect(view.queryByText("Legacy app access")).toBeNull();
});
