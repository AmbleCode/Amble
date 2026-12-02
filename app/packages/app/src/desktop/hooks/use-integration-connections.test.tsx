/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useIntegrationConnections } from "./use-integration-connections";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";

const runtime = vi.hoisted(() => ({
  connected: true,
  supported: true,
  clients: new Map<string, unknown>(),
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: (serverId: string) => runtime.clients.get(serverId) ?? null,
  useHostRuntimeIsConnected: () => runtime.connected,
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => runtime.supported,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>
  );
}

describe("useIntegrationConnections", () => {
  it("defers hidden-panel reads until that panel becomes visible", async () => {
    const client = { listIntegrationConnections: vi.fn(async () => ({ connections: [] })) };
    runtime.clients.set("host", client);
    let visible = false;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const fixture = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <PanelVisibilityProvider visible={visible}>{children}</PanelVisibilityProvider>
      </QueryClientProvider>
    );
    const { rerender } = renderHook(() => useIntegrationConnections("host"), { wrapper: fixture });
    expect(client.listIntegrationConnections).not.toHaveBeenCalled();
    visible = true;
    rerender();
    await waitFor(() => expect(client.listIntegrationConnections).toHaveBeenCalledOnce());
  });
  it("withholds new-provider mutations until the selected host lists them", async () => {
    const client = {
      listIntegrationConnections: vi.fn(async () => ({
        connections: [{ provider: "slack", connected: false }],
      })),
      saveIntegrationConnection: vi.fn(),
      removeIntegrationConnection: vi.fn(),
    };
    runtime.clients.set("legacy", client);
    const { result } = renderHook(() => useIntegrationConnections("legacy"), { wrapper });
    await waitFor(() => expect(result.current.connections).toHaveLength(1));
    expect(result.current.supportsProvider("slack")).toBe(true);
    expect(result.current.supportsProvider("discord")).toBe(false);
    expect(result.current.supportsProvider("github")).toBe(false);
    expect(result.current.supportsProvider("notion")).toBe(false);
    expect(result.current.supportsProvider("gitlab")).toBe(false);
    expect(result.current.supportsProvider("jira")).toBe(false);
    expect(result.current.supportsProvider("figma")).toBe(false);
    await expect(result.current.save("github", "fake")).rejects.toThrow(
      "settings.integrations.connection.updateHost",
    );
    await expect(result.current.remove("notion")).rejects.toThrow(
      "settings.integrations.connection.updateHost",
    );
    await expect(result.current.save("discord", "fake")).rejects.toThrow(
      "settings.integrations.connection.updateHost",
    );
    await expect(result.current.remove("linear")).rejects.toThrow(
      "settings.integrations.connection.updateHost",
    );
    expect(client.saveIntegrationConnection).not.toHaveBeenCalled();
    expect(client.removeIntegrationConnection).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    runtime.connected = true;
    runtime.supported = true;
    runtime.clients.clear();
  });

  it("reads connection status from the selected host", async () => {
    const client = {
      listIntegrationConnections: vi.fn(async () => ({
        connections: [{ provider: "slack", connected: true }],
      })),
    };
    runtime.clients.set("host-1", client);

    const { result } = renderHook(() => useIntegrationConnections("host-1"), { wrapper });

    await waitFor(() =>
      expect(result.current.connections).toEqual([{ provider: "slack", connected: true }]),
    );
    expect(client.listIntegrationConnections).toHaveBeenCalledOnce();
  });

  it("saves a token through the host and refreshes the list", async () => {
    const client = {
      listIntegrationConnections: vi.fn(async () => ({ connections: [] })),
      saveIntegrationConnection: vi.fn(async () => ({
        connection: { provider: "slack", connected: true },
      })),
    };
    runtime.clients.set("host-1", client);

    const { result } = renderHook(() => useIntegrationConnections("host-1"), { wrapper });
    await waitFor(() => expect(result.current.connections).toEqual([]));

    await result.current.save("slack", "xoxb-test");

    expect(client.saveIntegrationConnection).toHaveBeenCalledWith({
      provider: "slack",
      token: "xoxb-test",
    });
    await waitFor(() => expect(client.listIntegrationConnections).toHaveBeenCalledTimes(2));
  });

  it("removes a connection through the host", async () => {
    const client = {
      listIntegrationConnections: vi.fn(async () => ({
        connections: [{ provider: "microsoft-teams", connected: true }],
      })),
      removeIntegrationConnection: vi.fn(async () => ({
        connection: { provider: "microsoft-teams", connected: false },
      })),
    };
    runtime.clients.set("host-1", client);

    const { result } = renderHook(() => useIntegrationConnections("host-1"), { wrapper });
    await waitFor(() => expect(result.current.connections).toHaveLength(1));

    await result.current.remove("microsoft-teams");

    expect(client.removeIntegrationConnection).toHaveBeenCalledWith({
      provider: "microsoft-teams",
    });
  });

  it("does not call a host that does not advertise the capability", async () => {
    runtime.supported = false;
    const client = { listIntegrationConnections: vi.fn() };
    runtime.clients.set("old-host", client);

    const { result } = renderHook(() => useIntegrationConnections("old-host"), { wrapper });

    expect(result.current.supported).toBe(false);
    expect(client.listIntegrationConnections).not.toHaveBeenCalled();
    await expect(result.current.save("slack", "xoxb-test")).rejects.toThrow(
      "settings.integrations.connection.updateHost",
    );
  });
});
