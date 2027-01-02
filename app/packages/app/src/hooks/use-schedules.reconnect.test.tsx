/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHostSchedules } from "@/hooks/use-schedules";

const host = vi.hoisted(() => ({ status: "online", lists: 0, names: ["nightly"] }));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => hosts,
  useHostRuntimeConnectionStatuses: () => new Map([["laptop", host.status]]),
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({ connectionStatus: host.status }),
    getClient: () => ({
      scheduleList: async () => {
        host.lists += 1;
        return { error: null, schedules: host.names.map((name) => ({ id: name, name })) };
      },
    }),
  }),
}));
vi.mock("@/hosts/host-display-name", () => ({ hostDisplayName: () => "Laptop" }));

const hosts = [{ serverId: "laptop" }];

function names(result: { current: ReturnType<typeof useHostSchedules> }) {
  const state = result.current.loadState;
  return state.status === "loaded" ? state.data.map((schedule) => schedule.id) : state.status;
}

describe("schedules across a reconnect", () => {
  const client = new QueryClient();
  afterEach(() => client.clear());

  it("keeps the list while the computer is away and reads it again when it returns", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(() => useHostSchedules("laptop"), { wrapper });
    await waitFor(() => expect(names(result)).toEqual(["nightly"]));

    for (const status of ["offline", "connecting"]) {
      host.status = status;
      act(() => rerender());
      expect(names(result)).toEqual(["nightly"]);
    }

    host.names = ["nightly", "weekly"];
    host.status = "online";
    act(() => rerender());
    await waitFor(() => expect(names(result)).toEqual(["nightly", "weekly"]));
    expect(host.lists).toBe(2);
  });
});
