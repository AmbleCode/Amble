// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import type { ReactNode } from "react";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceRecovery } from "./use-workspace-recovery";

const fixture = vi.hoisted(() => ({
  connected: true,
  restore: vi.fn<() => Promise<void>>(),
  inspect: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({
    restoreWorkspace: fixture.restore,
    inspectWorkspaceRecovery: fixture.inspect,
  }),
  useHostRuntimeIsConnected: () => fixture.connected,
}));

const recovery = {
  kind: "recoverable",
  workspaceId: "workspace",
  workspaceName: "Current work",
  action: "unarchive",
} as const;
const clients: QueryClient[] = [];

afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  useSessionStore.setState({ sessions: {} });
  fixture.connected = true;
  fixture.restore.mockReset();
  fixture.inspect.mockReset();
  vi.unstubAllGlobals();
});

function setup() {
  fixture.inspect.mockResolvedValue(recovery);
  useSessionStore.getState().initializeSession("host", null);
  useSessionStore.getState().updateSessionServerInfo("host", {
    serverId: "host",
    hostname: null,
    version: null,
    features: { workspaceRecovery: true },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  client.setQueryData(["workspaceRecovery", "host", "workspace"], recovery);
  return renderHook(
    () => useWorkspaceRecovery({ serverId: "host", workspaceId: "workspace", enabled: true }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

test("recovery dispatches without waiting for animation frames and retains pending feedback", async () => {
  const frame = vi.fn(() => 0);
  vi.stubGlobal("requestAnimationFrame", frame);
  let finish!: () => void;
  fixture.restore.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
  const view = setup();
  await act(async () => view.result.current.unarchive());
  expect(fixture.restore).toHaveBeenCalledExactlyOnceWith("workspace");
  expect(frame).not.toHaveBeenCalled();
  await waitFor(() => expect(view.result.current.state).toMatchObject({ phase: "unarchiving" }));
  await act(async () => finish());
  await waitFor(() => expect(view.result.current.state).toMatchObject({ phase: "ready" }));
});

test("a refused restore retains the host error and can retry immediately", async () => {
  fixture.restore.mockRejectedValueOnce(new Error("Host refused recovery")).mockResolvedValue();
  const view = setup();
  await act(async () => view.result.current.unarchive());
  await waitFor(() =>
    expect(view.result.current.state).toMatchObject({
      phase: "failed",
      error: "Host refused recovery",
    }),
  );
  await act(async () => view.result.current.unarchive());
  await waitFor(() =>
    expect(view.result.current.state).toMatchObject({ phase: "ready", error: null }),
  );
  expect(fixture.restore).toHaveBeenCalledTimes(2);
});

test("disconnect before recovery refuses to send a restore request", async () => {
  const view = setup();
  fixture.connected = false;
  view.rerender();
  await act(async () => view.result.current.unarchive());
  expect(fixture.restore).not.toHaveBeenCalled();
});
