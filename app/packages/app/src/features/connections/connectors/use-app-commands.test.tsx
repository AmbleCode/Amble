/** @vitest-environment jsdom */
import React from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectorAgentApp } from "@getpaseo/protocol/connectors";

vi.mock("react-i18next", async () => {
  const { connectorsResources: resources } = await import("@/i18n/resources/connectors");
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, unknown> = {}) => {
        const template = (resources.en as Record<string, string>)[key.slice("connectors.".length)];
        if (template === undefined) throw new Error(`Missing copy for ${key}`);
        return template.replace(/\{\{(\w+)\}\}/gu, (match, name: string) =>
          values[name] === undefined ? match : String(values[name]),
        );
      },
    }),
  };
});

const host = vi.hoisted(() => ({
  supported: true as boolean,
  permissions: ["daemon.manage"] as string[],
  status: "idle" as string | null,
  providerCommands: [] as { name: string }[],
  providerLoading: false,
  apps: {} as Record<string, ConnectorAgentApp[]>,
  requests: [] as string[],
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: (serverId: string) => ({
    listConnectorAgentApps: async (agentId: string) => {
      host.requests.push(`${serverId}:${agentId}`);
      return { requestId: "r", agentId, apps: host.apps[serverId] ?? [] };
    },
  }),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => host.supported }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: new Proxy(
        {},
        {
          get: () => ({
            serverInfo: { permissions: host.permissions },
            agents: new Map([["agent-1", { status: host.status }]]),
          }),
        },
      ),
    }),
}));
vi.mock("@/hooks/use-agent-commands-query", () => ({
  useAgentCommandsQuery: () => ({
    commands: host.providerCommands,
    isLoading: host.providerLoading,
    isError: false,
  }),
}));

import { useAppSlashCommands } from "./use-app-commands";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const NO_PLUGINS: { name: string }[] = [];
const names = (rows: readonly { name: string }[]) => rows.map((row) => row.name);
const gmail = (launch: ConnectorAgentApp["launch"]): ConnectorAgentApp => ({
  connectorId: "gmail",
  name: "Gmail",
  launch,
});

function mount(serverId = "studio") {
  return renderHook(
    (props: { serverId: string }) =>
      useAppSlashCommands({
        serverId: props.serverId,
        agentId: "agent-1",
        enabled: true,
        pluginCommands: NO_PLUGINS,
      }),
    { wrapper, initialProps: { serverId } },
  );
}

beforeEach(() => {
  host.supported = true;
  host.permissions = ["daemon.manage"];
  host.status = "idle";
  host.providerCommands = [];
  host.providerLoading = false;
  host.apps = {};
  host.requests = [];
});

describe("useAppSlashCommands", () => {
  it("offers a ready app and expands it into an ordinary prompt", async () => {
    host.apps.studio = [gmail("ready")];
    const { result } = mount();
    await waitFor(() => expect(names(result.current.menu)).toEqual(["gmail"]));
    expect(result.current.menu[0]).toMatchObject({
      description: "Use Gmail in this chat",
      argumentHint: "<what to do>",
      pluginId: "App",
    });
    expect(result.current.expand("/gmail summarize unread")).toContain("amble-connector-gmail");
    expect(result.current.refusal("/gmail summarize unread")).toBeNull();
    expect(result.current.expand("summarize unread")).toBeNull();
  });

  it("does not pretend a conversation without the app is ready", async () => {
    host.apps.studio = [gmail("reload")];
    const { result } = mount();
    await waitFor(() => expect(result.current.commands).toHaveLength(1));
    expect(result.current.menu[0]?.description).toBe("Reload this agent to use Gmail");
    expect(result.current.expand("/gmail hi")).toBeNull();
    expect(result.current.refusal("/gmail hi")).toContain("CONNECTOR_APP_RELOAD_REQUIRED");
  });

  it("keeps a provider command's name and uses the longer one", async () => {
    host.apps.studio = [gmail("ready")];
    host.providerCommands = [{ name: "gmail" }];
    const { result } = mount();
    await waitFor(() => expect(names(result.current.menu)).toEqual(["gmail-app"]));
    expect(result.current.expand("/gmail hi")).toBeNull();
  });

  it("offers nothing until the provider's own commands are known", async () => {
    host.apps.studio = [gmail("ready")];
    host.providerLoading = true;
    const { result } = mount();
    await waitFor(() => expect(host.requests).toEqual(["studio:agent-1"]));
    expect(result.current.commands).toEqual([]);
    expect(result.current.expand("/gmail hi")).toBeNull();
  });

  it.each([
    ["an older host", () => (host.supported = false)],
    ["a Viewer", () => (host.permissions = ["daemon.read"])],
    ["a conversation the app does not know", () => (host.status = null)],
  ])("asks nothing and offers nothing for %s", async (_, arrange) => {
    host.apps.studio = [gmail("ready")];
    arrange();
    const { result } = mount();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(host.requests).toEqual([]);
    expect(result.current.commands).toEqual([]);
  });

  it("never shows another computer's apps after a host switch", async () => {
    host.apps.studio = [gmail("ready")];
    host.apps.laptop = [];
    const { result, rerender } = mount("studio");
    await waitFor(() => expect(result.current.commands).toHaveLength(1));
    rerender({ serverId: "laptop" });
    expect(result.current.commands).toEqual([]);
    await waitFor(() => expect(host.requests).toContain("laptop:agent-1"));
    expect(result.current.commands).toEqual([]);
  });
});
