import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { CloudFailoverWatch } from "./watcher";
import type { RunCloudFailover, RunCloudFailoverReturn } from "./contract";

const fixture = vi.hoisted(() => ({
  pathname: "/h/local-host/workspace/app",
  localServerId: "local-host" as string | null,
  selectedServerId: "local-host",
  status: "offline" as "online" | "offline" | "connecting" | "error",
  authFailureReason: null as "password_required" | "incorrect_password" | null,
  toastShow: vi.fn(),
  navigate: vi.fn(),
  replace: vi.fn(),
  ensureConnected: vi.fn(),
  accountCurrent: true,
  client: { request: vi.fn() },
  sessionState: {
    sessions: {
      "cloud-host": {
        workspaces: new Map([
          ["workspace-key", { id: "cloud-workspace", archivingAt: null, background: false }],
        ]),
      },
    },
  } as unknown,
}));

const createFixtureClient = () => fixture.client;
const createUnavailableClient = () => null;

vi.mock("expo-router", () => ({
  usePathname: () => fixture.pathname,
  router: { replace: fixture.replace },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "request-id" }));
vi.mock("@/contexts/toast-api-context", () => {
  const toastMock = {
    useToast: () => ({
      show: fixture.toastShow,
      copied: vi.fn(),
      error: vi.fn(),
    }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/hosts/add-host/internal/pair-link-modal", () => ({ PairLinkModal: () => null }));
vi.mock("@/features/account-billing/account", () => ({ pairAccountHostOffer: vi.fn() }));
vi.mock("@/features/account-billing/account/session/index", () => ({
  captureAccountSessionScope: () => ({ isCurrent: () => fixture.accountCurrent, release: vi.fn() }),
}));
vi.mock("@/features/cloud/cloud-workspaces", () => ({
  createDefaultCloudWorkspacesClient: () => fixture.client,
  cloudOwnerPairingUrl: () => "amble://pair#fixture",
  defaultCloudCreate: () => null,
  returnCloudFiles: vi.fn(),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerIdState: () =>
    fixture.localServerId === null
      ? { status: "resolved", serverId: null }
      : { status: "resolved", serverId: fixture.localServerId },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => ({
    authFailureReason: fixture.authFailureReason,
    connectionStatus: fixture.status,
  }),
  useHostRuntimeConnectionStatus: () => fixture.status,
  getHostRuntimeStore: () => ({
    getHosts: () => [{ serverId: "cloud-host" }],
    getSnapshot: () => ({ connectionStatus: "online", authFailureReason: null }),
    ensureConnected: fixture.ensureConnected,
  }),
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useLastWorkspaceSelection: () => ({ serverId: "local-host", workspaceId: "local-workspace" }),
  useIsLastWorkspaceSelectionHydrated: () => true,
  markCloudFallbackHost: vi.fn(),
  navigateToFailoverWorkspace: fixture.navigate,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => fixture.sessionState },
}));

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.clearAllMocks();
  fixture.status = "offline";
  fixture.pathname = "/h/local-host/workspace/app";
  fixture.accountCurrent = true;
});

test("the watcher starts cloud failover after the local host is unreachable and opens its workspace", async () => {
  const run = vi.fn<RunCloudFailover>(async ({ onProgress }) => {
    onProgress?.({
      phase: "paired",
      computerId: "cloud-one",
      name: "Amble Cloud",
      serverId: "cloud-host",
    });
    return {
      kind: "ready",
      computerId: "cloud-one",
      name: "Amble Cloud",
      serverId: "cloud-host",
      offer: {
        serverId: "cloud-host",
        daemonPublicKeyB64: `${"A".repeat(43)}=`,
        relayEndpoint: "relay.example.test:443",
        relayUseTls: true,
      },
    };
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(<CloudFailoverWatch run={run} createClient={createFixtureClient} />),
  );

  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1), { timeout: 6_000 });
  await vi.waitFor(
    () =>
      expect(fixture.navigate).toHaveBeenCalledWith({
        serverId: "cloud-host",
        workspaceId: "cloud-workspace",
      }),
    { timeout: 6_000 },
  );
  expect(fixture.ensureConnected).toHaveBeenCalledWith("cloud-host");
  expect(fixture.toastShow).toHaveBeenCalledWith(
    "Using your cloud computer",
    expect.objectContaining({ variant: "success" }),
  );
});

test("the watcher does not start while the main computer is still connecting", async () => {
  fixture.status = "connecting";
  const run = vi.fn<RunCloudFailover>(async () => ({
    kind: "unavailable",
    code: "CLOUD_FALLBACK_UNAVAILABLE",
  }));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(<CloudFailoverWatch run={run} createClient={createFixtureClient} />),
  );
  await new Promise((resolve) => setTimeout(resolve, 1_200));
  expect(run).not.toHaveBeenCalled();
  fixture.status = "offline";
});

test("unconfigured fallback stays silent and does not run", async () => {
  const run = vi.fn<RunCloudFailover>();
  fixture.status = "offline";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(<CloudFailoverWatch run={run} createClient={createUnavailableClient} />),
  );
  await new Promise((resolve) => setTimeout(resolve, 1_200));
  expect(run).not.toHaveBeenCalled();
  expect(fixture.toastShow).not.toHaveBeenCalled();
});

test("return watches the original PC after cloud navigation, preserves conflicts and runs once", async () => {
  const run = vi.fn<RunCloudFailover>(async () => ({
    kind: "ready",
    computerId: "cloud-one",
    name: "Cloud",
    serverId: "cloud-host",
    offer: {
      serverId: "cloud-host",
      daemonPublicKeyB64: `${"A".repeat(43)}=`,
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
    },
  }));
  const runReturn = vi.fn<RunCloudFailoverReturn>(async () => ({
    status: "conflicts",
    applied: 1,
    conflicts: 1,
    failed: 0,
  }));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = () =>
    root!.render(
      <CloudFailoverWatch run={run} runReturn={runReturn} createClient={createFixtureClient} />,
    );
  await act(async () => render());
  await vi.waitFor(() => expect(fixture.navigate).toHaveBeenCalled(), { timeout: 6000 });
  fixture.pathname = "/h/cloud-host/workspace/cloud-workspace";
  fixture.status = "online";
  await act(async () => render());
  await vi.waitFor(() => expect(runReturn).toHaveBeenCalledTimes(1));
  expect(runReturn).toHaveBeenCalledWith(
    expect.objectContaining({ sourceServerId: "local-host", cloudComputerId: "cloud-one" }),
  );
  expect(fixture.toastShow).toHaveBeenCalledWith(
    expect.stringContaining("Local edits were kept"),
    expect.objectContaining({ variant: "warning" }),
  );
  await act(async () => render());
  expect(runReturn).toHaveBeenCalledTimes(1);
});

test("navigating inside the cloud workspace does not cancel an in-flight return", async () => {
  const run = vi.fn<RunCloudFailover>(async () => ({
    kind: "ready",
    computerId: "cloud-one",
    name: "Cloud",
    serverId: "cloud-host",
    offer: {
      serverId: "cloud-host",
      daemonPublicKeyB64: `${"A".repeat(43)}=`,
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
    },
  }));
  let finish!: () => void;
  let signal: AbortSignal | undefined;
  const runReturn = vi.fn<RunCloudFailoverReturn>((deps) => {
    signal = deps.signal;
    return new Promise((resolve) => {
      finish = () => resolve({ status: "returned", applied: 2, conflicts: 0, failed: 0 });
    });
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = () =>
    root!.render(
      <CloudFailoverWatch run={run} runReturn={runReturn} createClient={createFixtureClient} />,
    );
  await act(async () => render());
  await vi.waitFor(() => expect(fixture.navigate).toHaveBeenCalled(), { timeout: 6000 });
  fixture.pathname = "/h/cloud-host/workspace/cloud-workspace";
  fixture.status = "online";
  await act(async () => render());
  await vi.waitFor(() => expect(runReturn).toHaveBeenCalledTimes(1));
  fixture.pathname = "/h/cloud-host/workspace/cloud-workspace/files";
  await act(async () => render());
  expect(signal?.aborted).toBe(false);
  await act(async () => finish());
  await vi.waitFor(() =>
    expect(fixture.toastShow).toHaveBeenCalledWith(
      "Cloud file changes returned to your computer.",
      expect.objectContaining({ variant: "success" }),
    ),
  );
  expect(runReturn).toHaveBeenCalledTimes(1);
});

test("account retirement prevents source return", async () => {
  const run = vi.fn<RunCloudFailover>(async () => ({
    kind: "ready",
    computerId: "cloud-one",
    name: "Cloud",
    serverId: "cloud-host",
    offer: {
      serverId: "cloud-host",
      daemonPublicKeyB64: `${"A".repeat(43)}=`,
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
    },
  }));
  const runReturn = vi.fn<RunCloudFailoverReturn>();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = () =>
    root!.render(
      <CloudFailoverWatch run={run} runReturn={runReturn} createClient={createFixtureClient} />,
    );
  await act(async () => render());
  await vi.waitFor(() => expect(fixture.navigate).toHaveBeenCalled(), { timeout: 6000 });
  fixture.accountCurrent = false;
  fixture.status = "online";
  fixture.pathname = "/h/cloud-host/workspace/cloud-workspace";
  await act(async () => render());
  expect(runReturn).not.toHaveBeenCalled();
});
