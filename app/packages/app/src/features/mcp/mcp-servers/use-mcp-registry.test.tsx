/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { useMcpRegistry } from "./use-mcp-registry";
const client = vi.hoisted(() => ({
  listMcpRegistry: vi.fn(async () => ({ servers: [] })),
  setMcpRegistry: vi.fn(async () => ({
    ok: false,
    errorCode: "WRITE_REJECTED",
    diagnostic: "Review the configuration",
  })),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
afterEach(cleanup);
it("Retry clears a mutation failure so configuration remains reachable", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={cache}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useMcpRegistry("host"), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  await act(async () => {
    await hook.result.current.save({ removeServers: ["docs"] });
  });
  expect(hook.result.current.error).toBe("Review the configuration");
  await act(async () => hook.result.current.refresh());
  await waitFor(() => expect(hook.result.current.error).toBeNull());
  cache.clear();
});
