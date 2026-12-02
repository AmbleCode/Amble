/** @vitest-environment jsdom */
/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Synthetic harness mounts fresh handlers per test. */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ConnectorAccountSummary,
  ConnectorRow,
  ConnectorToolSummary,
} from "@getpaseo/protocol/connectors";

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
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (Component: unknown) => Component,
  useUnistyles: () => ({ rt: { breakpoint: "lg" } }),
}));
vi.mock("@/components/ui/search-field", () => ({
  SearchField: (props: { value: string; placeholder: string; onChangeText(v: string): void }) => (
    <input
      placeholder={props.placeholder}
      value={props.value}
      onChange={(event) => props.onChangeText(event.target.value)}
    />
  ),
}));

const host = vi.hoisted(() => ({
  connected: true,
  supported: true,
  permissions: ["daemon.manage"] as string[],
  calls: [] as string[],
  respond: (async () => ({ tools: [], partial: false })) as (
    connectorId: string,
  ) => Promise<{ tools: ConnectorToolSummary[]; partial: boolean; diagnostic?: string }>,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => host.connected,
  // Listing is the only call this surface can make.
  useHostRuntimeClient: () => ({
    listConnectorTools: async (connectorId: string) => {
      host.calls.push(connectorId);
      return { requestId: "r", connectorId, ...(await host.respond(connectorId)) };
    },
  }),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => host.supported }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: new Proxy({}, { get: () => ({ serverInfo: { permissions: host.permissions } }) }),
    }),
}));

import { ConnectorTools } from "./tools-section";

const account = (overrides: Partial<ConnectorAccountSummary> = {}): ConnectorAccountSummary => ({
  connectorId: "gmail",
  state: "connected",
  verified: true,
  keySaved: false,
  managedServer: true,
  connectedAt: 1,
  ...overrides,
});

const row = (overrides: Partial<ConnectorAccountSummary> = {}): ConnectorRow => ({
  definition: {
    id: "gmail",
    name: "Gmail",
    category: "Email",
    description: "Mail.",
    docsUrl: "https://example.test/docs",
    source: "vendor docs",
    monogram: "GM",
    availability: "preview",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: true,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://gmail.example.test/mcp" },
    apiKey: null,
    kindHints: ["read", "send"],
  },
  account: account(overrides),
});

function mount(target: ConnectorRow = row()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ConnectorTools serverId="studio" row={target} computerName="Studio" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  host.connected = true;
  host.supported = true;
  host.permissions = ["daemon.manage"];
  host.calls = [];
  host.respond = async () => ({ tools: [], partial: false });
});
afterEach(() => cleanup());

describe("connected app tool list", () => {
  it("shows readable names, exact names and descriptions, and searches them", async () => {
    host.respond = async () => ({
      tools: [
        { name: "send_email", description: "Send a message." },
        { name: "list_labels", title: "Labels" },
      ],
      partial: false,
    });
    mount();
    expect(screen.getByText("Reading the tools from Gmail…")).toBeTruthy();
    expect(await screen.findByText("Send email")).toBeTruthy();
    expect(screen.getByText("send_email")).toBeTruthy();
    expect(screen.getByText("Send a message.")).toBeTruthy();
    expect(screen.getByText("Labels")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search tools"), { target: { value: "label" } });
    expect(screen.queryByText("Send email")).toBeNull();
    expect(screen.getByText("Labels")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search tools"), {
      target: { value: "calendar" },
    });
    expect(screen.getByText("No tools match your search.")).toBeTruthy();
    expect(host.calls).toEqual(["gmail"]);
  });

  it("says when the server reports no tools, and when the list is shortened", async () => {
    mount();
    expect(await screen.findByText("Gmail's server reports no tools.")).toBeTruthy();
    cleanup();
    host.respond = async () => ({ tools: [{ name: "a" }], partial: true });
    mount();
    expect(
      await screen.findByText("Showing 1 tools. The server has more, or some could not be shown."),
    ).toBeTruthy();
  });

  it("shows the diagnostic code and retries on request", async () => {
    host.respond = async () => ({
      tools: [],
      partial: false,
      diagnostic: "CONNECTOR_TOOLS_AUTHENTICATION",
    });
    mount();
    expect(
      await screen.findByText("Couldn't list the tools. (CONNECTOR_TOOLS_AUTHENTICATION)"),
    ).toBeTruthy();
    host.respond = async () => ({ tools: [{ name: "send_email" }], partial: false });
    fireEvent.click(screen.getByText("Try again"));
    expect(await screen.findByText("Send email")).toBeTruthy();
    expect(host.calls).toEqual(["gmail", "gmail"]);
  });

  it.each([
    [
      "an offline computer",
      () => (host.connected = false),
      "The tool list is available when Studio is connected.",
    ],
    [
      "an older host",
      () => (host.supported = false),
      "Update Amble on Studio to see this app's tools.",
    ],
    [
      "a Viewer",
      () => (host.permissions = ["daemon.read"]),
      "Only the owner of this computer can connect apps.",
    ],
  ])("asks nothing for %s and says why", async (_, arrange, text) => {
    arrange();
    mount();
    expect(screen.getByText(text)).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(host.calls).toEqual([]);
  });

  it("asks nothing for an app that is not connected", async () => {
    mount(row({ state: "needs-sign-in" }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(host.calls).toEqual([]);
  });
});
