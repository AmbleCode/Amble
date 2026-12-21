/** @vitest-environment jsdom */
/* eslint-disable react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-new-object-as-prop -- Synthetic harness mounts fresh handlers and rows per test. */
import React from "react";
import type { ComponentProps, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render as renderTree, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ConnectorAccountSummary,
  ConnectorDefinition,
  ConnectorRow,
} from "@getpaseo/protocol/connectors";

vi.mock("react-i18next", async () => {
  const { connectorsResources: resources } = await import("@/i18n/resources/connectors");
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, unknown> = {}) => {
        const template = key.startsWith("connectors.")
          ? (resources.en as Record<string, string>)[key.slice("connectors.".length)]
          : key;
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
vi.mock("@/components/adaptive-modal-sheet", async () => {
  const ReactModule = await import("react");
  const { TextInput } = await import("react-native");
  function AdaptiveTextInput(props: ComponentProps<typeof TextInput>) {
    return ReactModule.createElement(TextInput, props);
  }
  function AdaptiveModalSheet({
    children,
    visible,
    testID,
  }: {
    children?: ReactNode;
    visible: boolean;
    testID?: string;
  }) {
    return visible ? ReactModule.createElement("div", { "data-testid": testID }, children) : null;
  }
  return { AdaptiveModalSheet, AdaptiveTextInput };
});
vi.mock("@/components/settings/panel-visibility", () => ({ usePanelVisible: () => true }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => undefined) }));
const hostState = vi.hoisted(() => ({
  port: null as unknown,
  supported: true,
  connected: true,
  canManage: true,
  computerName: "Studio",
}));
vi.mock("./use-connectors", () => ({ useConnectorsPort: () => hostState }));
vi.mock("./use-connector-tools", () => ({
  useConnectorTools: () => ({
    state: { kind: "ready", tools: [{ name: "search_code" }], partial: false },
    retry: () => undefined,
  }),
}));
vi.mock("@/components/ui/search-field", () => ({ SearchField: () => null }));

import { ConnectorSheet } from "./sheet";
import { useAgentApps } from "./use-agent-apps";
import type { ConnectorsPort } from "./use-connectors";

/** The smallest owner of the hook and sheet; the real card list belongs to the Connections page. */
function Harness({ onOpenAccount }: { onOpenAccount?: () => void }) {
  const apps = useAgentApps("host");
  const [openId, setOpenId] = React.useState<string | null>(null);
  const open = apps.rows.find((entry) => entry.definition.id === openId);
  return (
    <>
      {apps.notice ? <span>{apps.notice.text}</span> : null}
      {apps.rows.map((entry) => (
        <button
          key={entry.definition.id}
          type="button"
          onClick={() => setOpenId(entry.definition.id)}
        >
          {`Open ${entry.definition.name}`}
        </button>
      ))}
      {open ? (
        <ConnectorSheet
          row={open}
          computerName={apps.computerName}
          active={apps.active}
          pending={apps.pendingId === open.definition.id}
          feedback={apps.feedback}
          onClose={() => setOpenId(null)}
          onManage={(input) => apps.manage(open, input)}
          onOpenAccount={onOpenAccount}
        />
      ) : null}
    </>
  );
}

/** The app always has a query client; the hook invalidates app commands through it. */
function render(
  element: React.ReactElement,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return renderTree(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}

function renderWith(port: ConnectorsPort, onOpenAccount?: () => void, client?: QueryClient) {
  hostState.port = port;
  return render(<Harness onOpenAccount={onOpenAccount} />, client);
}

const definition = (overrides: Partial<ConnectorDefinition> = {}): ConnectorDefinition => ({
  id: "github",
  name: "GitHub",
  category: "Code",
  description: "Repositories, issues, pull requests and code search.",
  docsUrl: "https://docs.github.com/mcp",
  source: "vendor docs",
  monogram: "GH",
  availability: "general",
  authKinds: ["oauth2", "api-key"],
  requiresOwnOAuthClient: false,
  scopes: [],
  endpoint: { kind: "mcp", transport: "http", url: "https://api.githubcopilot.com/mcp/" },
  apiKey: {
    header: "authorization-bearer",
    hintUrl: "https://github.com/settings/tokens",
    testUrl: "https://api.github.com/user",
  },
  kindHints: ["read", "write", "delete"],
  ...overrides,
});

const account = (overrides: Partial<ConnectorAccountSummary> = {}): ConnectorAccountSummary => ({
  connectorId: "github",
  state: "not-connected",
  verified: false,
  keySaved: false,
  managedServer: false,
  ...overrides,
});

const row = (overrides: Partial<ConnectorDefinition> = {}): ConnectorRow => ({
  definition: definition(overrides),
  account: account({ connectorId: overrides.id ?? "github" }),
});

function fakePort(
  options: { rows?: ConnectorRow[]; onManage?: ConnectorsPort["manage"] } = {},
): ConnectorsPort {
  return {
    load: async () => ({ rows: options.rows ?? [row()] }),
    manage:
      options.onManage ??
      (async (input) => ({
        connectorId: input.connectorId,
        ok: true,
        account: account({ connectorId: input.connectorId, state: "pending", keySaved: true }),
      })),
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("agent app sheet", () => {
  it("opens a real app with its requirements and links to the account connection", async () => {
    const openAccount = vi.fn();
    renderWith(fakePort(), openAccount);
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(await screen.findByText("What this app needs")).toBeTruthy();
    expect(screen.getByText("Create a key at github.com.")).toBeTruthy();
    fireEvent.click(screen.getByText("Account and shared links"));
    expect(openAccount).toHaveBeenCalledTimes(1);
  });

  it("connects with a key without expecting the key back and shows pending sign-in", async () => {
    const manage = vi.fn<ConnectorsPort["manage"]>(async (input) => ({
      connectorId: input.connectorId,
      ok: true,
      account: account({
        connectorId: input.connectorId,
        state: "pending",
        keySaved: true,
      }),
    }));
    const port = fakePort({ onManage: manage });
    renderWith(port);
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByText("Connect with a key"));
    fireEvent.change(screen.getByPlaceholderText("GitHub key"), {
      target: { value: "ghp_secret_value" },
    });
    fireEvent.click(screen.getAllByText("Connect with a key").at(-1)!);
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "github",
        action: "connect",
        key: "ghp_secret_value",
      }),
    );
    expect((await screen.findAllByText("Waiting for sign-in")).length).toBeGreaterThan(0);
    expect(screen.getByText(/Finish signing in in the browser on Studio/)).toBeTruthy();
  });

  it("refreshes this computer's app commands after a change (ADR-0333)", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderWith(fakePort(), undefined, client);
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByText("Connect with a key"));
    fireEvent.change(screen.getByPlaceholderText("GitHub key"), {
      target: { value: "ghp_secret_value" },
    });
    fireEvent.click(screen.getAllByText("Connect with a key").at(-1)!);
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["connectors", "agent-apps", "host"] }),
    );
  });

  it.each([
    ["Remove", "delete"],
    ["Disconnect", "disconnect"],
  ])(
    "reloads the list after %s, so an app the host no longer lists goes",
    async (label, action) => {
      let removed = false;
      const manage = vi.fn<ConnectorsPort["manage"]>(async (input) => {
        removed = true;
        return {
          connectorId: input.connectorId,
          ok: true,
          account: account({ connectorId: input.connectorId }),
        };
      });
      renderWith({
        load: async () => ({
          rows: removed
            ? []
            : [
                {
                  definition: definition(),
                  account: account({ state: "connected", keySaved: true, managedServer: true }),
                },
              ],
        }),
        manage,
      });
      fireEvent.click(await screen.findByText("Open GitHub"));
      fireEvent.click(screen.getByText(label));
      await waitFor(() => expect(manage).toHaveBeenCalledWith({ connectorId: "github", action }));
      await waitFor(() => expect(screen.queryByText("Open GitHub")).toBeNull());
    },
  );

  it("read-only is offered only where the app's server supports it and is sent on connect", async () => {
    const manage = vi.fn<ConnectorsPort["manage"]>(async (input) => ({
      connectorId: input.connectorId,
      ok: true,
      account: account({ connectorId: input.connectorId, state: "pending", access: "read-only" }),
    }));
    renderWith(
      fakePort({
        rows: [row({ accessModes: ["read-only", "read-write"] })],
        onManage: manage,
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(screen.getByText("Read only")).toBeTruthy();
    fireEvent.click(screen.getByText("Read only"));
    fireEvent.click(screen.getByText("Connect with a key"));
    fireEvent.change(screen.getByPlaceholderText("GitHub key"), {
      target: { value: "ghp_secret_value" },
    });
    fireEvent.click(screen.getAllByText("Connect with a key").at(-1)!);
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "github",
        action: "connect",
        key: "ghp_secret_value",
        access: "read-only",
      }),
    );
  });

  it("shows no access choice for an app whose server has no read-only mode", async () => {
    renderWith(fakePort({ rows: [row({ accessModes: ["read-write"] })] }));
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(screen.queryByText("Read only")).toBeNull();
  });

  it("says when a connected app is read-only", async () => {
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition({ accessModes: ["read-only", "read-write"] }),
            account: account({ state: "connected", verified: true, access: "read-only" }),
          },
        ],
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(await screen.findByText("Connected with read-only access.")).toBeTruthy();
  });

  it("switches access on a connected app without disconnecting first", async () => {
    const manage = vi.fn<ConnectorsPort["manage"]>(async (input) => ({
      connectorId: input.connectorId,
      ok: true,
      account: account({ connectorId: input.connectorId, state: "pending", access: "read-only" }),
    }));
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition({ accessModes: ["read-only", "read-write"] }),
            account: account({ state: "connected", verified: true }),
          },
        ],
        onManage: manage,
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByText("Read only"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "github",
        action: "connect",
        access: "read-only",
      }),
    );
  });

  it("shows the diagnostic code when a test fails", async () => {
    const port = fakePort({
      rows: [
        {
          definition: definition({ authKinds: ["api-key"] }),
          account: account({ state: "connected", verified: false, keySaved: true }),
        },
      ],
      onManage: async (input) => ({
        connectorId: input.connectorId,
        ok: false,
        account: account({ connectorId: input.connectorId, state: "failed", keySaved: true }),
        diagnostic: "CONNECTOR_TEST_FAILED",
      }),
    });
    renderWith(port);
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByText("Test"));
    expect(
      (await screen.findAllByText("Something went wrong (CONNECTOR_TEST_FAILED).")).length,
    ).toBeGreaterThan(0);
  });
});

describe("tool list (ADR-0334)", () => {
  const sheet = (state: ConnectorAccountSummary["state"]) =>
    render(
      <ConnectorSheet
        row={{ definition: definition(), account: account({ state, verified: true }) }}
        serverId="host"
        computerName="Studio"
        active
        pending={false}
        feedback={null}
        onClose={() => undefined}
        onManage={() => undefined}
      />,
    );

  it("lists a connected app's tools in its sheet", () => {
    sheet("connected");
    expect(screen.getByTestId("connector-tools-github")).toBeTruthy();
    expect(screen.getByText("Search code")).toBeTruthy();
  });

  it("shows no tool list before the app is connected", () => {
    sheet("needs-sign-in");
    expect(screen.queryByTestId("connector-tools-github")).toBeNull();
  });
});

describe("honest unavailable states", () => {
  it("says a Viewer cannot connect apps instead of showing a list", () => {
    hostState.canManage = false;
    render(<Harness />);
    expect(screen.getByText("Only the owner of this computer can connect apps.")).toBeTruthy();
    expect(screen.queryByText("Open GitHub")).toBeNull();
    hostState.canManage = true;
  });
});
