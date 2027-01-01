/**
 * @vitest-environment jsdom
 */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTabAgentRecord } from "@/agent-presentation/use-tab-agent-record";
import { queryClient } from "@/data/query-client";

const host = vi.hoisted(() => ({
  connected: true,
  fetchAgent: vi.fn(),
  accept: vi.fn(),
}));

vi.mock("@/runtime/host-runtime", () => {
  const client = { fetchAgent: host.fetchAgent };
  return {
    getHostRuntimeStore: () => ({ acceptFetchedAgent: host.accept }),
    useHostRuntimeClient: () => client,
    useHostRuntimeIsConnected: () => host.connected,
  };
});

beforeEach(() => {
  queryClient.clear();
  host.connected = true;
  host.fetchAgent.mockReset();
  host.accept.mockReset();
});

describe("useTabAgentRecord", () => {
  it("fetches a tab's missing agent without the tab being opened", async () => {
    const entry = { agent: { id: "a1" } };
    host.fetchAgent.mockResolvedValue(entry);
    renderHook(() => useTabAgentRecord("server", "a1", true));
    await waitFor(() => expect(host.accept).toHaveBeenCalledWith("server", entry));
  });

  it.each(["gone", "failing"])("stops loading when the agent is %s", async (kind) => {
    if (kind === "gone") host.fetchAgent.mockResolvedValue(null);
    else host.fetchAgent.mockRejectedValue(new Error("timeout"));
    const { result } = renderHook(() => useTabAgentRecord("server", "a1", true));
    expect(result.current).toBe(true);
    await waitFor(() => expect(result.current).toBe(false));
    expect(host.accept).not.toHaveBeenCalled();
  });

  it("is not loading while the host is unreachable", () => {
    host.connected = false;
    const { result } = renderHook(() => useTabAgentRecord("server", "a1", true));
    expect(result.current).toBe(false);
    expect(host.fetchAgent).not.toHaveBeenCalled();
  });
});
