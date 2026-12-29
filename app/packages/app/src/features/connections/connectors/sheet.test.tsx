/** @vitest-environment jsdom */
/* eslint-disable react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-new-object-as-prop -- Synthetic harness mounts fresh handlers and rows per test. */
import React from "react";
import type { ComponentProps, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render as renderTree,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ConnectorAccountSummary,
  ConnectorDefinition,
  ConnectorRow,
} from "@getpaseo/protocol/connectors";

vi.mock("react-i18next", async () => {
  const { connectorsResources: resources } = await import("@/i18n/resources/connectors");
  return {
    initReactI18next: { type: "3rdParty", init() {} },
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
  // Like the real input, `initialValue` is the starting text of an uncontrolled field.
  function AdaptiveTextInput({
    initialValue,
    ...props
  }: ComponentProps<typeof TextInput> & { initialValue?: string }) {
    return ReactModule.createElement(TextInput, { ...props, defaultValue: initialValue ?? "" });
  }
  function AdaptiveModalSheet({
    children,
    footer,
    visible,
    testID,
  }: {
    children?: ReactNode;
    footer?: ReactNode;
    visible: boolean;
    testID?: string;
  }) {
    return visible
      ? ReactModule.createElement(
          "div",
          { "data-testid": testID },
          children,
          ReactModule.createElement("div", { "data-testid": "sheet-footer" }, footer),
        )
      : null;
  }
  return { AdaptiveModalSheet, AdaptiveTextInput };
});
// The menu engine needs a floating host; the sheet's own menu rows are what is under test.
vi.mock("@/components/ui/dropdown-menu", async () => {
  const ReactModule = await import("react");
  const h = ReactModule.createElement;
  return {
    DropdownMenu: ({ children }: { children?: ReactNode }) => h("div", null, children),
    DropdownMenuTrigger: ({
      children,
      accessibilityLabel,
      testID,
    }: {
      children?: ReactNode;
      accessibilityLabel?: string;
      testID?: string;
    }) => h("span", { "aria-label": accessibilityLabel, "data-testid": testID }, children),
    DropdownMenuContent: ({ children }: { children?: ReactNode }) =>
      h("div", { role: "menu" }, children),
    DropdownMenuItem: ({
      children,
      onSelect,
      testID,
    }: {
      children?: ReactNode;
      onSelect?: () => void;
      testID?: string;
    }) =>
      h(
        "button",
        { type: "button", role: "menuitem", "data-testid": testID, onClick: onSelect },
        children,
      ),
  };
});
vi.mock("@/components/ui/segmented-control", async () => {
  const ReactModule = await import("react");
  const h = ReactModule.createElement;
  return {
    SegmentedControl: ({
      options,
      onValueChange,
    }: {
      options: { value: string; label: string; testID?: string }[];
      onValueChange: (value: string) => void;
    }) =>
      h(
        "div",
        { role: "radiogroup" },
        options.map((option) =>
          h(
            "button",
            {
              key: option.value,
              type: "button",
              role: "radio",
              "data-testid": option.testID,
              onClick: () => onValueChange(option.value),
            },
            option.label,
          ),
        ),
      ),
  };
});
vi.mock("@/components/settings/panel-visibility", () => ({ usePanelVisible: () => true }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => undefined) }));
vi.mock("@/utils/copy-to-clipboard", () => ({ copyToClipboard: vi.fn(async () => undefined) }));
const hostState = vi.hoisted(() => ({
  port: null as unknown,
  supported: true,
  connected: true,
  canManage: true,
  computerName: "Studio",
  oauthOptions: false,
}));
vi.mock("./use-connectors", () => ({ useConnectorsPort: () => hostState }));
vi.mock("./use-connector-tools", () => ({
  useConnectorTools: () => ({
    state: { kind: "ready", tools: [{ name: "search_code" }], partial: false },
    retry: () => undefined,
  }),
}));
vi.mock("@/components/ui/search-field", () => ({ SearchField: () => null }));
// The tooltip needs a floating host; the button and its accessible name are what is under test.
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TooltipTrigger: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TooltipContent: () => null,
}));

import { confirmDialog } from "@/utils/confirm-dialog";
import { copyToClipboard } from "@/utils/copy-to-clipboard";
import { openExternalUrl } from "@/utils/open-external-url";
import { ConnectorSheet, SIGN_IN_POLL_MS } from "./sheet";
import { ConnectionToolsSheet } from "./tools-dialog";
import { useAgentApps } from "./use-agent-apps";
import type { ConnectorsPort } from "./use-connectors";

/** The smallest owner of the hook and sheet; the real card list belongs to the Connections page. */
function Harness({
  onOpenAccount,
  openId: initial,
}: {
  onOpenAccount?: () => void;
  openId?: string;
}) {
  const apps = useAgentApps("host");
  const [openId, setOpenId] = React.useState<string | null>(initial ?? null);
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
          oauthOptions={apps.oauthOptions}
          active={apps.active}
          pending={apps.pendingId === open.definition.id}
          feedback={apps.feedback}
          onClose={() => setOpenId(null)}
          onManage={(input) => apps.manage(open, input)}
          onRecheck={apps.refresh}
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

function renderWith(
  port: ConnectorsPort,
  onOpenAccount?: () => void,
  client?: QueryClient,
  openId?: string,
) {
  hostState.port = port;
  return render(<Harness onOpenAccount={onOpenAccount} openId={openId} />, client);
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

const gmail = (overrides: Partial<ConnectorDefinition> = {}) =>
  definition({
    id: "gmail",
    name: "Gmail",
    category: "Communication",
    description: "Search and read mail, create drafts and change labels.",
    docsUrl: "https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server",
    monogram: "GM",
    availability: "preview",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: true,
    scopes: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.compose",
      "https://www.googleapis.com/auth/gmail.modify",
    ],
    endpoint: { kind: "mcp", transport: "http", url: "https://gmailmcp.googleapis.com/mcp/v1" },
    apiKey: null,
    kindHints: ["read", "write", "send", "delete"],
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

const okManage = () =>
  vi.fn<ConnectorsPort["manage"]>(async (input) => ({
    connectorId: input.connectorId,
    ok: true,
    account: account({ connectorId: input.connectorId, state: "pending" }),
  }));

const openAdvanced = () => fireEvent.click(screen.getByTestId("connector-advanced"));

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  hostState.oauthOptions = false;
});

describe("sign-in options from a newer host (connectorOauthOptions)", () => {
  const keptAccount = account({
    connectorId: "gmail",
    state: "failed",
    authKind: "oauth2",
    managedServer: true,
    clientId: "kept-client",
    clientReusable: true,
    callbackPort: 53682,
  });
  const openGmail = async (manage = okManage(), acct = keptAccount) => {
    renderWith(fakePort({ rows: [{ definition: gmail(), account: acct }], onManage: manage }));
    fireEvent.click(await screen.findByText("Open Gmail"));
    return manage;
  };

  it("an older host: no port field, no prefill, and nothing new in the request", async () => {
    const manage = await openGmail();
    expect(screen.queryByTestId("connector-port")).toBeNull();
    expect(screen.queryByTestId("connector-kept-client")).toBeNull();
    const id = screen.getByLabelText("OAuth client ID") as HTMLInputElement;
    expect(id.value).toBe("");
    type("OAuth client ID", "typed");
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "gmail",
        action: "connect",
        clientId: "typed",
      }),
    );
  });

  it("reuses the kept client without showing editable fields, with the saved port", async () => {
    hostState.oauthOptions = true;
    const manage = await openGmail();
    expect(screen.getByText("Using the client kept-client you entered before.")).toBeTruthy();
    expect(screen.queryByLabelText("OAuth client ID")).toBeNull();
    expect(screen.queryByLabelText("OAuth client secret")).toBeNull();
    // With a fixed port Google may use a Web application client, so the exact address is shown.
    expect(screen.getByText(/Web application or Desktop app/)).toBeTruthy();
    expect(screen.getByTestId("connector-redirect-address").textContent).toBe(
      "http://127.0.0.1:53682/callback",
    );
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "gmail",
        action: "connect",
        reuseClient: true,
        callbackPort: 53682,
      }),
    );
  });

  it("'Use a different client' reveals the fields, ID filled and secret empty, and sends them", async () => {
    hostState.oauthOptions = true;
    const manage = await openGmail();
    fireEvent.click(screen.getByTestId("connector-different-client"));
    expect(screen.queryByTestId("connector-kept-client")).toBeNull();
    expect((screen.getByLabelText("OAuth client ID") as HTMLInputElement).value).toBe(
      "kept-client",
    );
    expect((screen.getByLabelText("OAuth client secret") as HTMLInputElement).value).toBe("");
    type("OAuth client ID", "other-client");
    type("OAuth client secret", "s3cret");
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "gmail",
        action: "connect",
        clientId: "other-client",
        clientSecret: "s3cret",
        callbackPort: 53682,
      }),
    );
  });

  it("an invalid port disables the main action and says why; clearing it lets the host pick", async () => {
    hostState.oauthOptions = true;
    const manage = await openGmail(okManage(), account({ connectorId: "gmail" }));
    openAdvanced();
    expect(screen.getByText(/type Desktop app/)).toBeTruthy();
    expect(screen.queryByTestId("connector-redirect-address")).toBeNull();
    type("OAuth client ID", "typed");
    type("Fixed return port (optional)", "80");
    expect(screen.getByText("Use a whole number from 1024 to 65535.")).toBeTruthy();
    expect((screen.getByTestId("connector-primary") as HTMLButtonElement).disabled).toBe(true);
    type("Fixed return port (optional)", "");
    expect(screen.queryByText("Use a whole number from 1024 to 65535.")).toBeNull();
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "gmail",
        action: "connect",
        clientId: "typed",
      }),
    );
  });

  it("a busy port reads as a sentence, not only a code", async () => {
    hostState.oauthOptions = true;
    const manage = vi.fn<ConnectorsPort["manage"]>(async (input) => ({
      connectorId: input.connectorId,
      ok: false,
      diagnostic: "MCP_OAUTH_PORT_BUSY",
      account: keptAccount,
    }));
    await openGmail(manage);
    fireEvent.click(screen.getByTestId("connector-primary"));
    expect(await screen.findByText(/That return port is already in use/)).toBeTruthy();
  });

  it("opens the console link the host catalogue publishes", async () => {
    const consoleUrl = "https://console.example.com/clients";
    renderWith(
      fakePort({
        rows: [{ definition: gmail({ consoleUrl }), account: account({ connectorId: "gmail" }) }],
      }),
    );
    fireEvent.click(await screen.findByText("Open Gmail"));
    openAdvanced();
    fireEvent.click(screen.getByTestId("connector-console"));
    expect(openExternalUrl).toHaveBeenCalledWith(consoleUrl);
  });
});

describe("setup: one main action and guided steps", () => {
  it("walks Gmail through its vendor requirements, client and sign-in with a single main action", async () => {
    const manage = okManage();
    renderWith(
      fakePort({
        rows: [{ definition: gmail(), account: account({ connectorId: "gmail" }) }],
        onManage: manage,
      }),
    );
    fireEvent.click(await screen.findByText("Open Gmail"));
    // The bring-your-own-client steps are folded, with no main button that could not work.
    expect(screen.queryByText("Create an OAuth client")).toBeNull();
    expect(screen.queryByTestId("connector-primary")).toBeNull();
    openAdvanced();
    // Four ordered steps, from the catalogue.
    for (const title of [
      "Check what the vendor requires",
      "Create an OAuth client",
      "Paste the client ID",
      "Sign in",
    ]) {
      expect(screen.getByText(title)).toBeTruthy();
    }
    // The Google client type is spelled out; no copyable redirect is offered for it.
    expect(screen.getByText(/type Desktop app/)).toBeTruthy();
    expect(screen.queryByTestId("connector-redirect-address")).toBeNull();
    fireEvent.click(screen.getByTestId("connector-console"));
    expect(openExternalUrl).toHaveBeenCalledWith(
      "https://console.cloud.google.com/apis/credentials",
    );
    // No menu and no peer buttons on a fresh app, and the developer detail is closed.
    const footer = screen.getByTestId("sheet-footer");
    expect(within(footer).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText(/Server: gmailmcp/)).toBeNull();
    expect(screen.queryByText("Remove")).toBeNull();
    expect(screen.queryByText("Refresh sign-in")).toBeNull();

    const primary = screen.getByTestId("connector-primary");
    expect(primary.textContent).toBe("Sign in with Gmail");
    expect((primary as HTMLButtonElement).disabled).toBe(true);
    type("OAuth client ID", "client-123");
    type("OAuth client secret", "s3cret");
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "gmail",
        action: "connect",
        clientId: "client-123",
        clientSecret: "s3cret",
      }),
    );
  });

  it("offers a copyable redirect address for a vendor that is not Google", async () => {
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition({
              authKinds: ["oauth2"],
              requiresOwnOAuthClient: true,
              apiKey: null,
            }),
            account: account(),
          },
        ],
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    openAdvanced();
    expect(screen.getByTestId("connector-redirect-address").textContent).toBe(
      "http://127.0.0.1/callback",
    );
    fireEvent.click(screen.getByTestId("connector-redirect-copy"));
    await waitFor(() => expect(copyToClipboard).toHaveBeenCalledWith("http://127.0.0.1/callback"));
    expect(await screen.findByText("Copied")).toBeTruthy();
    fireEvent.click(screen.getByTestId("connector-console"));
    expect(openExternalUrl).toHaveBeenCalledWith("https://github.com/settings/developers");
  });

  it("connects with a key without expecting the key back, then waits for sign-in", async () => {
    const manage = vi.fn<ConnectorsPort["manage"]>(async (input) => ({
      connectorId: input.connectorId,
      ok: true,
      account: account({ connectorId: input.connectorId, state: "pending", keySaved: true }),
    }));
    renderWith(fakePort({ onManage: manage }));
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByTestId("connector-mode-key"));
    expect(screen.getByText("Create a key at github.com.")).toBeTruthy();
    const primary = screen.getByTestId("connector-primary");
    expect(primary.textContent).toBe("Connect");
    expect((primary as HTMLButtonElement).disabled).toBe(true);
    type("GitHub key", "ghp_secret_value");
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "github",
        action: "connect",
        key: "ghp_secret_value",
      }),
    );
    expect((await screen.findAllByText("Waiting for sign-in")).length).toBeGreaterThan(0);
    expect(screen.getByText(/Finish signing in in the browser on Studio/)).toBeTruthy();
    expect(screen.getByTestId("connector-primary").textContent).toBe("Check sign-in");
    // The setup form is gone once the account is waiting.
    expect(screen.queryByTestId("connector-setup")).toBeNull();
  });

  it("refreshes this computer's app commands after a change (ADR-0333)", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderWith(fakePort(), undefined, client);
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByTestId("connector-mode-key"));
    type("GitHub key", "ghp_secret_value");
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["connectors", "agent-apps", "host"] }),
    );
  });

  it("shows what agents can do, including the kinds with no earlier copy", async () => {
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition({ kindHints: ["read", "write", "send", "delete", "other"] }),
            account: account(),
          },
        ],
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    const block = within(screen.getByTestId("connector-permissions"));
    for (const text of [
      "Read and search",
      "Create and change",
      "Send for you",
      "Delete",
      "Other actions",
    ]) {
      expect(block.getByText(new RegExp(text))).toBeTruthy();
    }
    expect(block.getByText(/Amble asks before each action/)).toBeTruthy();
  });

  it("keeps the guide in the corner and server, scopes and account link behind a toggle", async () => {
    const openAccount = vi.fn();
    renderWith(
      fakePort({ rows: [{ definition: gmail(), account: account({ connectorId: "gmail" }) }] }),
      openAccount,
    );
    fireEvent.click(await screen.findByText("Open Gmail"));
    expect(screen.queryByTestId("connector-details")).toBeNull();
    fireEvent.click(screen.getByTestId("connector-details-toggle"));
    const details = within(screen.getByTestId("connector-details"));
    expect(details.getByText("Server: gmailmcp.googleapis.com")).toBeTruthy();
    expect(details.getByText(/Read your mail/)).toBeTruthy();
    expect(details.getByText(/Create drafts and send mail/)).toBeTruthy();
    expect(details.getByText(/Change labels and move mail/)).toBeTruthy();
    fireEvent.click(details.getByText("Account and shared links"));
    expect(openAccount).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("connector-card-gmail-guide"));
    expect(openExternalUrl).toHaveBeenCalledWith(
      "https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server",
    );
  });
});

describe("a stuck account always has a way forward", () => {
  it("signs in again after an expired sign-in instead of dead-ending at Disconnect", async () => {
    const manage = okManage();
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition({ authKinds: ["oauth2"], apiKey: null }),
            account: account({ state: "needs-sign-in", authKind: "oauth2", managedServer: true }),
          },
        ],
        onManage: manage,
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(screen.getByText(/Your sign-in to GitHub ended or failed/)).toBeTruthy();
    expect(screen.getByTestId("connector-primary").textContent).toBe(
      "serviceConnections.actions.continueWith",
    );
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({ connectorId: "github", action: "connect" }),
    );
  });

  it("replaces a key the vendor rejected", async () => {
    const manage = okManage();
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition({ authKinds: ["api-key"] }),
            account: account({
              state: "failed",
              authKind: "api-key",
              keySaved: true,
              managedServer: true,
            }),
          },
        ],
        onManage: manage,
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(screen.getByText(/did not accept the saved key/)).toBeTruthy();
    expect(screen.getByTestId("connector-primary").textContent).toBe("Replace key");
    type("GitHub key", "ghp_new");
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "github",
        action: "connect",
        key: "ghp_new",
      }),
    );
  });

  it("lets a person choose a key after disconnecting a sign-in on an app that offers both", async () => {
    // The host keeps the last auth kind on a disconnected record; it must not pin the form.
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition(),
            account: account({ state: "not-connected", authKind: "oauth2" }),
          },
        ],
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(screen.queryByLabelText("GitHub key")).toBeNull();
    fireEvent.click(screen.getByTestId("connector-mode-key"));
    expect(screen.getByLabelText("GitHub key")).toBeTruthy();
    expect(screen.getByTestId("connector-primary").textContent).toBe("Connect");
  });

  it("starts a stuck sign-in over from the menu, or cancels it", async () => {
    const manage = okManage();
    renderWith(
      fakePort({
        rows: [
          {
            definition: definition({ authKinds: ["oauth2"], apiKey: null }),
            account: account({ state: "pending", authKind: "oauth2", managedServer: true }),
          },
        ],
        onManage: manage,
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByTestId("connector-menu-start-over"));
    expect(screen.getByTestId("connector-primary").textContent).toBe(
      "serviceConnections.actions.continueWith",
    );
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({ connectorId: "github", action: "connect" }),
    );
    manage.mockClear();
    fireEvent.click(screen.getByTestId("connector-menu-cancel-sign-in"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({ connectorId: "github", action: "disconnect" }),
    );
  });
});

describe("waiting for sign-in", () => {
  it("notices a sign-in that finishes in the computer's browser, without pressing anything", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let finished = false;
    const load = vi.fn(async () => ({
      rows: [
        {
          definition: definition({ authKinds: ["oauth2"], apiKey: null }),
          account: account(
            finished
              ? { state: "connected", verified: true, authKind: "oauth2", managedServer: true }
              : { state: "pending", authKind: "oauth2", managedServer: true },
          ),
        },
      ],
    }));
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderWith({ load, manage: okManage() }, undefined, client, "github");
    expect(await screen.findByText(/Finish signing in in the browser on Studio/)).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
    finished = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SIGN_IN_POLL_MS + 50);
    });
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(1));
    expect(await screen.findByText(/Connected\. Agents on Studio can use GitHub/)).toBeTruthy();
    // Composers learn about the new app without waiting for a manual change.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["connectors", "agent-apps", "host"] });
    // Polling stops once the sign-in is done.
    const calls = load.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SIGN_IN_POLL_MS * 3);
    });
    expect(load.mock.calls.length).toBe(calls);
  });

  it("does not poll an app that is not waiting", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const load = vi.fn(async () => ({ rows: [row()] }));
    renderWith({ load, manage: okManage() }, undefined, undefined, "github");
    await screen.findByTestId("connector-sheet-github");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SIGN_IN_POLL_MS * 3);
    });
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("connected apps and the menu", () => {
  const connected = (overrides: Partial<ConnectorAccountSummary> = {}): ConnectorRow => ({
    definition: definition(),
    account: account({ state: "connected", keySaved: true, managedServer: true, ...overrides }),
  });

  it("tests an untested connection with the one main action and shows the failure code", async () => {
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
    expect(screen.getByTestId("connector-primary").textContent).toBe("Test connection");
    expect(screen.queryByTestId("connector-menu-test")).toBeNull();
    fireEvent.click(screen.getByTestId("connector-primary"));
    expect(
      (await screen.findAllByText("Something went wrong (CONNECTOR_TEST_FAILED).")).length,
    ).toBeGreaterThan(0);
  });

  it("has no main action once verified, and keeps Test, Reconnect and the rest in the menu", async () => {
    renderWith(fakePort({ rows: [connected({ verified: true, authKind: "oauth2" })] }));
    fireEvent.click(await screen.findByText("Open GitHub"));
    expect(screen.queryByTestId("connector-primary")).toBeNull();
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Test connection",
      "Refresh sign-in",
      "Sign in again",
      "Disconnect",
      "Remove",
    ]);
    expect(screen.getByLabelText("More actions")).toBeTruthy();
  });

  it("runs Test and Refresh from the menu", async () => {
    const manage = vi.fn<ConnectorsPort["manage"]>(async (input) => ({
      connectorId: input.connectorId,
      ok: true,
      account: connected({ verified: true, authKind: "oauth2" }).account,
    }));
    renderWith(
      fakePort({ rows: [connected({ verified: true, authKind: "oauth2" })], onManage: manage }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByTestId("connector-menu-test"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({ connectorId: "github", action: "test" }),
    );
    await waitFor(() => expect(screen.getByTestId("connector-menu-refresh")).toBeTruthy());
    fireEvent.click(screen.getByTestId("connector-menu-refresh"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({ connectorId: "github", action: "refresh" }),
    );
  });

  it("opens the key form from Reconnect on a connected key app", async () => {
    const manage = okManage();
    renderWith(
      fakePort({
        rows: [connected({ verified: true, authKind: "api-key" })],
        onManage: manage,
      }),
    );
    fireEvent.click(await screen.findByText("Open GitHub"));
    fireEvent.click(screen.getByTestId("connector-menu-reconnect"));
    expect(screen.getByTestId("connector-primary").textContent).toBe("Replace key");
    type("GitHub key", "ghp_next");
    fireEvent.click(screen.getByTestId("connector-primary"));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        connectorId: "github",
        action: "connect",
        key: "ghp_next",
      }),
    );
  });

  it.each([
    ["Remove", "connector-menu-remove", "delete", "Remove GitHub?"],
    ["Disconnect", "connector-menu-disconnect", "disconnect", "Disconnect GitHub?"],
  ])(
    "asks before %s and reloads the list after, so an app the host no longer lists goes",
    async (_label, testID, action, title) => {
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
        load: async () => ({ rows: removed ? [] : [connected({ verified: true })] }),
        manage,
      });
      fireEvent.click(await screen.findByText("Open GitHub"));
      // Declining changes nothing.
      vi.mocked(confirmDialog).mockResolvedValueOnce(false);
      fireEvent.click(screen.getByTestId(testID));
      await waitFor(() =>
        expect(confirmDialog).toHaveBeenCalledWith(
          expect.objectContaining({ title, destructive: true }),
        ),
      );
      expect(manage).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId(testID));
      await waitFor(() => expect(manage).toHaveBeenCalledWith({ connectorId: "github", action }));
      await waitFor(() => expect(screen.queryByText("Open GitHub")).toBeNull());
    },
  );
});

describe("tool list (ADR-0334)", () => {
  const dialog = (state: ConnectorAccountSummary["state"], onOpenAgentApp = () => undefined) =>
    render(
      <ConnectionToolsSheet
        id="github"
        name="GitHub"
        accountTools={[]}
        accountInstalled={false}
        agentApp={{ definition: definition(), account: account({ state, verified: true }) }}
        serverId="host"
        computerName="Studio"
        onOpenAgentApp={onOpenAgentApp}
        onClose={() => undefined}
      />,
    );

  it("lists a connected app's tools and offers to manage them", () => {
    const open = vi.fn();
    dialog("connected", open);
    expect(screen.getByTestId("connector-tools-github")).toBeTruthy();
    expect(screen.getByText("Search code")).toBeTruthy();
    fireEvent.click(screen.getByText("Manage app tools"));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("shows no tool list before the app is connected, only the way to set it up", () => {
    dialog("needs-sign-in");
    expect(screen.queryByTestId("connector-tools-github")).toBeNull();
    expect(
      screen.getByText("Connect its app tools to see what GitHub's server offers."),
    ).toBeTruthy();
    expect(screen.getByText("Set up app tools")).toBeTruthy();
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
