/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useWorkspaceAppCapabilities } from "./index";

const fixture = vi.hoisted(() => ({
  connected: true,
  allowed: true,
  supported: true,
  versions: false,
  viewerApp: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: fixture.allowed ? ["workspace.write"] : [],
            features: {
              viewerAppSelection: fixture.supported,
              viewerAppBuildVersions: fixture.versions,
            },
          },
        },
      },
    }),
}));
const clients: QueryClient[] = [];
beforeEach(() => {
  fixture.connected = fixture.allowed = fixture.supported = true;
  fixture.versions = false;
  fixture.viewerApp.mockReset().mockResolvedValue({ targets: [] });
});
afterEach(() => {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

function Wrapper({ children }: React.PropsWithChildren) {
  const [client] = React.useState(() => {
    const freshClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(freshClient);
    return freshClient;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const props = { serverId: "host", workspaceId: "notes", scripts: [], active: true };

test("saved built apps retain app actions without scripts", async () => {
  fixture.viewerApp.mockResolvedValue({
    targets: [
      { workspaceId: "notes", scriptName: "amble-local-publish:notes", publishedBuild: true },
    ],
  });
  const { result } = renderHook(() => useWorkspaceAppCapabilities(props), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.hasApp).toBe(true));
  expect(result.current.hasScripts).toBe(false);
  expect(fixture.viewerApp).toHaveBeenCalledWith({ workspaceId: "notes", operation: "get" });
});

test.each(["inactive", "offline", "denied", "older host"])(
  "does not read app metadata when %s",
  async (state) => {
    fixture.connected = state !== "offline";
    fixture.allowed = state !== "denied";
    fixture.supported = state !== "older host";
    const { result } = renderHook(
      () => useWorkspaceAppCapabilities({ ...props, active: state !== "inactive" }),
      { wrapper: Wrapper },
    );
    await act(async () => undefined);
    expect(result.current.hasApp).toBe(false);
    expect(fixture.viewerApp).not.toHaveBeenCalled();
  },
);

test("ignores other workspaces and late results after switching projects", async () => {
  let resolve!: (value: unknown) => void;
  fixture.viewerApp.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const { result, rerender } = renderHook(
    ({ workspaceId }) => useWorkspaceAppCapabilities({ ...props, workspaceId }),
    { wrapper: Wrapper, initialProps: { workspaceId: "notes" } },
  );
  rerender({ workspaceId: "homework" });
  await waitFor(() => expect(fixture.viewerApp).toHaveBeenCalledTimes(2));
  await act(async () => resolve({ targets: [{ workspaceId: "notes" }] }));
  expect(result.current.hasApp).toBe(false);
});

test("a metadata failure leaves ordinary projects usable", async () => {
  fixture.viewerApp.mockRejectedValue(new Error("offline"));
  const { result } = renderHook(() => useWorkspaceAppCapabilities(props), { wrapper: Wrapper });
  await waitFor(() => expect(fixture.viewerApp).toHaveBeenCalledOnce());
  expect(result.current).toMatchObject({ hasScripts: false, hasApp: false });
});
