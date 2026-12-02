// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useCreateProviderConnection } from "./use-create-connection";

const fixture = vi.hoisted(() => ({ permissions: ["daemon.manage"], push: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push: fixture.push } }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: { host: { serverInfo: { permissions: fixture.permissions } } },
    }),
}));
beforeEach(() => {
  fixture.permissions = ["daemon.manage"];
  fixture.push.mockClear();
});

it("closes the picker and opens Connections on the same computer", () => {
  const close = vi.fn();
  const { result } = renderHook(() => useCreateProviderConnection("host", close));
  act(() => result.current?.());
  expect(close).toHaveBeenCalledOnce();
  expect(fixture.push).toHaveBeenCalledWith("/settings/hosts/host/model-connections");
  expect(close.mock.invocationCallOrder[0]).toBeLessThan(fixture.push.mock.invocationCallOrder[0]);
});
it("withholds connection creation without host management permission or a known host", () => {
  fixture.permissions = ["workspace.read"];
  const close = vi.fn();
  const { result, rerender } = renderHook(({ host }) => useCreateProviderConnection(host, close), {
    initialProps: { host: "host" as string | null },
  });
  expect(result.current).toBeUndefined();
  rerender({ host: null });
  expect(result.current).toBeUndefined();
  expect(fixture.push).not.toHaveBeenCalled();
});
