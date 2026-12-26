/** @vitest-environment jsdom */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { useSessionStore } from "@/stores/session-store";

const fixture = vi.hoisted(() => ({
  compact: false,
  connections: [] as ServiceConnectionSummary[],
  agentRows: [] as ConnectorRow[],
  agentTools: {} as Record<
    string,
    { name: string; title?: string; description?: string; source: string }[]
  >,
  loading: false,
  isError: false,
  connected: true,
  supported: true,
  integrationsSupported: true,
  canStart: true,
  signInRoute: { computerName: "Studio", viaRelay: true, appOnComputer: false },
  startingProviderId: null as string | null,
  attempt: null as {
    kind: "waiting" | "failed";
    providerId: string;
    attemptId?: string;
    authorizationUrl?: string;
    expiresAt?: string;
    openFailed?: boolean;
    code?: string;
  } | null,
  confirm: true,
  others: {
    items: [] as import("./connected-model").ConnectedItem[],
    checking: false,
    unchecked: false,
    refresh: vi.fn(),
  },
  startOAuth: vi.fn(async () => undefined),
  reopenSignIn: vi.fn(async () => undefined),
  disconnect: vi.fn(async (_connection: ServiceConnectionSummary) => undefined),
  refresh: vi.fn(async () => undefined),
  saveToken: vi.fn(async () => undefined),
  removeToken: vi.fn(async () => undefined),
  saveClient: vi.fn(async () => ({
    status: "saved" as const,
    connection: fixture.connections[0]!,
  })),
  saveAccessToken: vi.fn(async () => ({
    status: "saved" as const,
    connection: fixture.connections[0]!,
  })),
}));

vi.mock("@/features/connections/connectors/use-connectors", () => ({
  useConnectorsPort: () => ({}),
}));
vi.mock("@/features/connections/connectors/use-agent-apps", () => ({
  useAgentApps: () => ({
    rows: fixture.agentRows,
    notice: null,
    computerName: "Studio",
    active: true,
    pendingId: null,
    feedback: null,
    manage: vi.fn(),
    refresh: vi.fn(),
  }),
}));
vi.mock("./api-keys", () => ({ ApiKeys: () => null }));
vi.mock("./password-managers", () => ({
  PasswordManagers: () => <div data-testid="password-managers" />,
}));
vi.mock("./use-connected-items", () => ({ useConnectedItems: () => fixture.others }));
vi.mock("./saved-sign-ins", () => ({ SavedSignIns: () => null }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const ReactModule = await import("react");
  const passthrough =
    (tag: string) =>
    ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
      ReactModule.createElement(tag, { "data-testid": testID }, children);
  // The Connected tab hides setup with a style, so the test DOM has to carry it.
  const view = ({
    children,
    testID,
    style,
  }: {
    children?: React.ReactNode;
    testID?: string;
    style?: { display?: string };
  }) =>
    ReactModule.createElement(
      "div",
      { "data-testid": testID, hidden: style?.display === "none" },
      children,
    );
  return {
    ...actual,
    Platform: { OS: "web", select: (spec: Record<string, unknown>) => spec.web ?? spec.default },
    View: view,
    Text: passthrough("span"),
    Pressable: ({
      children,
      testID,
      onPress,
      accessibilityLabel,
    }: {
      children?:
        | React.ReactNode
        | ((state: { hovered: boolean; pressed: boolean }) => React.ReactNode);
      testID?: string;
      onPress?: () => void;
      accessibilityLabel?: string;
      style?: unknown;
    }) =>
      ReactModule.createElement(
        "button",
        {
          type: "button",
          "data-testid": testID,
          "aria-label": accessibilityLabel,
          onClick: onPress,
        },
        typeof children === "function" ? children({ hovered: false, pressed: false }) : children,
      ),
  };
});
vi.mock("@/styles/settings", () => ({
  settingsStyles: { rowHint: {}, card: {}, row: {}, rowContent: {}, section: {} },
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: vi.fn(async () => fixture.confirm),
}));
vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn(async () => undefined),
}));
vi.mock("@/components/icons/service-brand-marks", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ServiceBrandMark: ({ providerId }: { providerId: string }) => (
    <span data-testid={`brand-${providerId}`} />
  ),
}));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({
    title,
    testID,
    children,
  }: {
    title: string;
    testID?: string;
    children?: React.ReactNode;
  }) => (
    <section data-testid={testID}>
      <h3>{title}</h3>
      {children}
    </section>
  ),
  SettingsCard: ({ testID, children }: { testID?: string; children?: React.ReactNode }) => (
    <div data-testid={testID}>{children}</div>
  ),
  SettingsRow: ({
    label,
    hint,
    labelAccessory,
    children,
  }: {
    label: string;
    hint?: string;
    labelAccessory?: React.ReactNode;
    children?: React.ReactNode;
  }) => (
    <div>
      <span>{label}</span>
      {labelAccessory}
      {hint ? <span>{hint}</span> : null}
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    loading,
    size,
    testID,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    loading?: boolean;
    size?: string;
    testID?: string;
    accessibilityLabel?: string;
  }) => (
    <button
      type="button"
      data-testid={testID}
      data-size={size}
      aria-label={accessibilityLabel}
      disabled={disabled || loading}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label, variant }: { label: string; variant?: string }) => (
    <span data-badge={variant}>{label}</span>
  ),
}));
vi.mock("@/components/ui/form-field", async () => {
  const ReactModule = await import("react");
  return {
    Field: ({
      label,
      hint,
      error,
      children,
    }: {
      label: string;
      hint?: string;
      error?: string | null;
      children?: React.ReactNode;
    }) =>
      ReactModule.createElement(
        "div",
        null,
        ReactModule.createElement("span", null, label),
        hint ? ReactModule.createElement("span", null, hint) : null,
        error ? ReactModule.createElement("span", { role: "alert" }, error) : null,
        children,
      ),
    FormTextInput: ({
      onChangeText,
      placeholder,
      accessibilityLabel,
      testID,
    }: {
      onChangeText?: (value: string) => void;
      placeholder?: string;
      accessibilityLabel?: string;
      testID?: string;
    }) =>
      ReactModule.createElement("input", {
        "data-testid": testID,
        "aria-label": accessibilityLabel,
        placeholder,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
          onChangeText?.(event.target.value),
      }),
  };
});
vi.mock("@/components/ui/text-input", async () => {
  const ReactModule = await import("react");
  return {
    EditingTextInput: ({
      onChangeText,
      placeholder,
      accessibilityLabel,
      testID,
    }: {
      onChangeText?: (value: string) => void;
      placeholder?: string;
      accessibilityLabel?: string;
      testID?: string;
    }) =>
      ReactModule.createElement("input", {
        "data-testid": testID,
        "aria-label": accessibilityLabel,
        placeholder,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
          onChangeText?.(event.target.value),
      }),
  };
});
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    header,
    children,
    footer,
    testID,
  }: {
    header: { title: string };
    children?: React.ReactNode;
    footer?: React.ReactNode;
    testID?: string;
  }) => (
    <div data-testid={testID} data-sheet={header.title}>
      {children}
      {footer}
    </div>
  ),
}));
vi.mock("@/features/chat-agents/slack-agent", () => ({
  SlackAgentSection: ({ serverId }: { serverId: string }) => (
    <div data-testid="slack-agent">{serverId}</div>
  ),
}));
vi.mock("@/features/chat-agents/channel-agent", () => ({
  ChannelAgentSection: ({ serverId }: { serverId: string }) => (
    <div data-testid="channel-agent">{serverId}</div>
  ),
}));
// The tooltip needs a floating host; the button and its accessible name are what is under test.
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TooltipTrigger: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TooltipContent: () => null,
}));
vi.mock("@/features/connections/connectors/use-connector-tools", () => ({
  useConnectorTools: () => ({
    state: { kind: "ready", tools: [{ name: "search_code" }], partial: false },
    retry: () => undefined,
  }),
}));
vi.mock("@/components/ui/search-field", () => ({ SearchField: () => null }));
vi.mock("./use-service-connections", () => ({
  useServiceConnections: () => ({
    connections: fixture.connections,
    agentTools: fixture.agentTools,
    isLoading: fixture.loading,
    isError: fixture.isError,
    isConnected: fixture.connected,
    supported: fixture.supported,
    integrationsSupported: fixture.integrationsSupported,
    canStartOAuthOnThisDevice: fixture.canStart,
    signInRoute: fixture.signInRoute,
    startingProviderId: fixture.startingProviderId,
    attempt: fixture.attempt,
    startOAuth: fixture.startOAuth,
    saveClient: fixture.saveClient,
    saveAccessToken: fixture.saveAccessToken,
    reopenSignIn: fixture.reopenSignIn,
    dismissAttempt: vi.fn(),
    disconnect: fixture.disconnect,
    refresh: fixture.refresh,
  }),
}));
vi.mock("@/desktop/hooks/use-integration-connections", () => ({
  useIntegrationConnections: () => ({
    connections: null,
    isLoading: false,
    supported: fixture.integrationsSupported,
    supportsProvider: () => true,
    save: fixture.saveToken,
    remove: fixture.removeToken,
  }),
}));

const { ServiceConnectionsPage } = await import("./page");
const { openExternalUrl } = await import("@/utils/open-external-url");

function renderPage(
  serverId = "host",
  props: Omit<React.ComponentProps<typeof ServiceConnectionsPage>, "serverId"> = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ServiceConnectionsPage serverId={serverId} {...props} />
    </QueryClientProvider>,
  );
}

function connection(
  patch: Partial<ServiceConnectionSummary> & Pick<ServiceConnectionSummary, "providerId">,
): ServiceConnectionSummary {
  return {
    displayName: patch.providerId,
    category: "files",
    authKind: "oauth",
    status: "not_connected",
    ...patch,
  };
}

const catalog: ServiceConnectionSummary[] = [
  connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
  connection({
    providerId: "google-drive",
    displayName: "Google Drive",
    category: "files",
    status: "connected",
    accountLabel: "ada@example.com",
  }),
  connection({
    providerId: "notion",
    displayName: "Notion",
    category: "files",
    authKind: "token",
  }),
  connection({
    providerId: "slack",
    displayName: "Slack",
    category: "messaging",
    authKind: "token",
    status: "connected",
  }),
  connection({
    providerId: "github",
    displayName: "GitHub",
    category: "projects",
    authKind: "token",
  }),
];

function cardIds(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-testid^="service-connection-"]'))
    .map((element) => element.getAttribute("data-testid") ?? "")
    .filter((id) => !id.startsWith("service-connection-sheet-"))
    .filter((id) => !id.endsWith("-action"))
    .filter((id) => !id.endsWith("-disconnect"))
    .filter((id) => !id.endsWith("-save"))
    .filter((id) => !id.endsWith("-client-save"))
    .filter((id) => !id.endsWith("-client-form"))
    .filter((id) => !id.endsWith("-client-id"))
    .filter((id) => !id.endsWith("-client-id-input"))
    .filter((id) => !id.endsWith("-client-secret"))
    .filter((id) => !id.endsWith("-client-secret-input"))
    .filter((id) => !id.endsWith("-access-token-form"))
    .filter((id) => !id.endsWith("-access-token"))
    .filter((id) => !id.endsWith("-access-token-input"))
    .filter((id) => !id.endsWith("-access-token-save"))
    .filter((id) => !id.endsWith("-access-token-reveal"))
    .filter((id) => !id.endsWith("-reveal"))
    .filter((id) => !id.endsWith("-form"))
    .filter((id) => !id.endsWith("-token"))
    .filter((id) => !id.endsWith("-token-input"))
    .filter((id) => !id.endsWith("-advanced"))
    .filter((id) => !id.endsWith("-advanced-toggle"))
    .filter((id) => !id.endsWith("-remote-sign-in"))
    .filter((id) => !id.endsWith("-guide") && !id.endsWith("-tools"));
}

beforeEach(() => {
  fixture.signInRoute = { computerName: "Studio", viaRelay: true, appOnComputer: false };
  fixture.compact = false;
  fixture.connections = catalog;
  fixture.agentRows = [];
  fixture.agentTools = {};
  fixture.loading = false;
  fixture.isError = false;
  fixture.connected = true;
  fixture.supported = true;
  fixture.integrationsSupported = true;
  fixture.canStart = true;
  fixture.startingProviderId = null;
  fixture.attempt = null;
  fixture.confirm = true;
  fixture.others.items = [];
  fixture.others.checking = false;
  fixture.others.unchecked = false;
  fixture.others.refresh.mockReset();
  fixture.startOAuth.mockReset();
  fixture.reopenSignIn.mockReset();
  fixture.disconnect.mockReset();
  fixture.refresh.mockReset();
  fixture.saveToken.mockReset();
  fixture.removeToken.mockReset();
  fixture.saveClient.mockReset();
  fixture.saveClient.mockImplementation(async () => ({
    status: "saved" as const,
    connection: fixture.connections[0]!,
  }));
  fixture.saveAccessToken.mockReset();
  fixture.saveAccessToken.mockImplementation(async () => ({
    status: "saved" as const,
    connection: fixture.connections[0]!,
  }));
});

afterEach(cleanup);

describe("ServiceConnectionsPage", () => {
  test("renders each service as a card in its category, installed services first", () => {
    const view = renderPage("host");
    expect(view.getByText("serviceConnections.categories.email")).toBeTruthy();
    expect(view.getByText("serviceConnections.categories.files")).toBeTruthy();
    const files = view.getByTestId("service-connections-group-files");
    const order = Array.from(
      files.querySelectorAll<HTMLElement>('[data-testid^="service-connection-"]'),
    )
      .map((element) => element.getAttribute("data-testid"))
      .filter((id) => !id?.endsWith("-open") && !id?.endsWith("-guide"));
    expect(order).toEqual(["service-connection-google-drive", "service-connection-notion"]);
    expect(view.getByTestId("brand-gmail")).toBeTruthy();
  });

  test("the Connected filter keeps only installed services and names the count", () => {
    const view = renderPage("host");
    expect(view.getByTestId("service-connections-view-connected").textContent).toContain("2");
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    expect(cardIds(view.container).sort()).toEqual([
      "service-connection-google-drive",
      "service-connection-slack",
    ]);
  });

  test("the Connected filter explains an empty list instead of looking broken", () => {
    fixture.connections = [connection({ providerId: "gmail", displayName: "Gmail" })];
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    expect(view.getByText("serviceConnections.noInstalled")).toBeTruthy();
  });

  test("search filters the cards and reports no matches", () => {
    fixture.connections = [
      ...catalog,
      connection({
        providerId: "linear",
        displayName: "Linear",
        category: "projects",
        authKind: "token",
      }),
      connection({
        providerId: "trello",
        displayName: "Trello",
        category: "projects",
        authKind: "token",
      }),
      connection({
        providerId: "asana",
        displayName: "Asana",
        category: "projects",
        authKind: "token",
      }),
      connection({
        providerId: "figma",
        displayName: "Figma",
        category: "files",
        authKind: "token",
      }),
    ];
    const view = renderPage("host");
    fireEvent.change(view.getByTestId("service-connections-search"), {
      target: { value: "drive" },
    });
    expect(cardIds(view.container)).toEqual(["service-connection-google-drive"]);
    fireEvent.change(view.getByTestId("service-connections-search"), {
      target: { value: "zzz" },
    });
    expect(view.getByText("serviceConnections.noSearchResults")).toBeTruthy();
  });

  test("opening a card shows the application's identity, capability and vendor", () => {
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    const sheet = view.getByTestId("service-connection-sheet-gmail");
    expect(sheet.getAttribute("data-sheet")).toBe("Gmail");
    expect(within(sheet).getByText("serviceConnections.capabilities.mail")).toBeTruthy();
    expect(within(sheet).getByText("serviceConnections.card.vendorBy")).toBeTruthy();
  });

  test.each([
    { contentReadable: false, shown: true },
    { contentReadable: true, shown: false },
    // An older host does not say, so the sheet claims nothing.
    { contentReadable: undefined, shown: false },
  ])("the unreadable note with contentReadable $contentReadable", ({ contentReadable, shown }) => {
    fixture.connections = [
      connection({ providerId: "gmail", displayName: "Gmail", contentReadable }),
    ];
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    const sheet = view.getByTestId("service-connection-sheet-gmail");
    expect(within(sheet).queryByText("serviceConnections.sheet.authorizationOnly") !== null).toBe(
      shown,
    );
  });

  test("an unavailable service offers the host's OAuth client setup instead of Connect", () => {
    fixture.connections = [
      connection({
        providerId: "google-calendar",
        displayName: "Google Calendar",
        category: "calendar",
        status: "unavailable",
        unavailableReason: "oauth_not_configured",
      }),
    ];
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-google-calendar"));
    expect(view.getByText("serviceConnections.unavailableReasons.oauthNotConfigured")).toBeTruthy();
    expect(view.getByText("serviceConnections.clientSetup.hint")).toBeTruthy();
    expect(
      view.getByTestId("service-connection-google-calendar-client-save").hasAttribute("disabled"),
    ).toBe(true);
    expect(view.queryByTestId("service-connection-google-calendar-action")).toBeNull();
  });

  test("saving an OAuth client sends the trimmed ID to the host for that service", async () => {
    fixture.connections = [
      connection({
        providerId: "google-calendar",
        displayName: "Google Calendar",
        category: "calendar",
        status: "unavailable",
        unavailableReason: "oauth_not_configured",
      }),
    ];
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-google-calendar"));
    fireEvent.change(view.getByTestId("service-connection-google-calendar-client-id-input"), {
      target: { value: "  client-123  " },
    });
    fireEvent.click(view.getByTestId("service-connection-google-calendar-client-save"));
    await waitFor(() =>
      expect(fixture.saveClient).toHaveBeenCalledWith("google-calendar", "client-123", undefined),
    );
  });

  test("an OAuth card offers a pasted token and states the one-hour limit", async () => {
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    // The manual token is the advanced path: nothing of it is on screen until asked for.
    expect(view.queryByTestId("service-connection-gmail-access-token-input")).toBeNull();
    const toggle = view.getByTestId("service-connection-gmail-advanced-toggle");
    expect(
      view.getByTestId("service-connection-gmail-action").compareDocumentPosition(toggle) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(toggle);
    expect(view.getByText("serviceConnections.tokenSetup.hint")).toBeTruthy();
    fireEvent.change(view.getByTestId("service-connection-gmail-access-token-input"), {
      target: { value: "  ya29.test  " },
    });
    fireEvent.click(view.getByTestId("service-connection-gmail-access-token-save"));
    await waitFor(() => expect(fixture.saveAccessToken).toHaveBeenCalledWith("gmail", "ya29.test"));
  });

  test("a remote client can see a service but cannot start loopback sign-in", () => {
    fixture.connections = [
      connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
    ];
    fixture.canStart = false;
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    expect(view.getByTestId("service-connection-gmail-remote-sign-in")).toBeTruthy();
    expect(view.getByText("serviceConnections.remoteSignIn.title")).toBeTruthy();
    expect(view.getByText("serviceConnections.remoteSignIn.relay")).toBeTruthy();
    expect(view.getByTestId("service-connection-gmail-action").hasAttribute("disabled")).toBe(true);
  });

  test.each([
    ["network", { viaRelay: false, appOnComputer: false }],
    ["onComputer", { viaRelay: true, appOnComputer: true }],
  ])("explains a blocked sign-in over the %s route", (key, route) => {
    fixture.connections = [
      connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
    ];
    fixture.canStart = false;
    fixture.signInRoute = { computerName: "Studio", ...route };
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    expect(view.getByText(`serviceConnections.remoteSignIn.${key}`)).toBeTruthy();
  });

  test("connecting starts sign-in on this computer", () => {
    fixture.connections = [
      connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
    ];
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    fireEvent.click(view.getByTestId("service-connection-gmail-action"));
    expect(fixture.startOAuth).toHaveBeenCalledWith("gmail");
  });

  test("a waiting sign-in reopens the browser page", () => {
    fixture.connections = [
      connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
    ];
    fixture.attempt = {
      kind: "waiting",
      providerId: "gmail",
      attemptId: "a",
      authorizationUrl: "https://example.test",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      openFailed: false,
    };
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    fireEvent.click(view.getByTestId("service-connection-gmail-action"));
    expect(fixture.reopenSignIn).toHaveBeenCalled();
  });

  test("a failed sign-in shows the reason inside the application sheet", () => {
    fixture.connections = [
      connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
    ];
    fixture.attempt = { kind: "failed", providerId: "gmail", code: "denied" };
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    expect(view.getByText("serviceConnections.oauth.denied")).toBeTruthy();
  });

  test.each([
    ["ready", "not_connected", null, "action", "serviceConnections.actions.continueWith"],
    ["waiting", "not_connected", "waiting", "action", "serviceConnections.actions.openSignIn"],
    ["failed", "not_connected", "failed", "action", "serviceConnections.actions.continueWith"],
    ["expired", "needs_reauth", null, "action", "serviceConnections.actions.reconnect"],
    ["connected", "connected", null, "disconnect", "serviceConnections.actions.disconnect"],
  ] as const)("the sign-in card when %s", (_name, status, kind, action, label) => {
    fixture.connections = [
      connection({ providerId: "gmail", displayName: "Gmail", category: "email", status }),
    ];
    fixture.attempt = kind ? { kind, providerId: "gmail", code: "denied" } : null;
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-gmail"));
    const card = within(view.getByTestId("sign-in-card"));
    expect(card.getByTestId(`service-connection-gmail-${action}`).textContent).toBe(label);
    if (kind === "failed") {
      expect(card.getByText("serviceConnections.oauth.denied")).toBeTruthy();
    }
  });

  test("a token service saves its access token inline and refreshes the list", async () => {
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-github"));
    fireEvent.change(view.getByTestId("service-connection-github-token-input"), {
      target: { value: "ghp_example" },
    });
    fireEvent.click(view.getByTestId("service-connection-github-save"));
    await Promise.resolve();
    await Promise.resolve();
    expect(fixture.saveToken).toHaveBeenCalledWith("github", "ghp_example");
    expect(fixture.refresh).toHaveBeenCalled();
  });

  test("a rejected token keeps the sheet open and shows the host message", async () => {
    fixture.saveToken.mockRejectedValueOnce(new Error("Slack tokens start with xoxb-."));
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-notion"));
    fireEvent.change(view.getByTestId("service-connection-notion-token-input"), {
      target: { value: "bad" },
    });
    fireEvent.click(view.getByTestId("service-connection-notion-save"));
    await waitFor(() => expect(view.getByText("Slack tokens start with xoxb-.")).toBeTruthy());
    expect(view.getByTestId("service-connection-sheet-notion")).toBeTruthy();
  });

  test("an installed token service disconnects through the integration RPC after confirmation", async () => {
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-slack"));
    fireEvent.click(view.getByTestId("service-connection-slack-disconnect"));
    await Promise.resolve();
    await Promise.resolve();
    expect(fixture.removeToken).toHaveBeenCalledWith("slack");
    expect(fixture.disconnect).not.toHaveBeenCalled();
  });

  test("cancelling the confirmation leaves the connection alone", async () => {
    fixture.confirm = false;
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-google-drive"));
    fireEvent.click(view.getByTestId("service-connection-google-drive-disconnect"));
    await Promise.resolve();
    expect(fixture.disconnect).not.toHaveBeenCalled();
    expect(fixture.removeToken).not.toHaveBeenCalled();
  });

  test("an installed OAuth service can switch to another account", async () => {
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-google-drive"));
    fireEvent.click(view.getByTestId("service-connection-google-drive-switch-account"));
    await vi.waitFor(() => expect(fixture.startOAuth).toHaveBeenCalledWith("google-drive"));
    expect(fixture.disconnect).not.toHaveBeenCalled();
  });

  test("an installed OAuth service disconnects through the connections RPC", async () => {
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-google-drive"));
    fireEvent.click(view.getByTestId("service-connection-google-drive-disconnect"));
    await Promise.resolve();
    await Promise.resolve();
    expect(fixture.disconnect).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: "google-drive" }),
    );
  });

  test("keeps the chat-app connections reachable in every state", () => {
    fixture.supported = false;
    const view = renderPage("host");
    expect(view.getByText("serviceConnections.unsupportedTitle")).toBeTruthy();
    expect(view.getByTestId("slack-agent")).toBeTruthy();
    expect(view.getByTestId("channel-agent")).toBeTruthy();
  });

  test("shows loading, error and empty states truthfully", () => {
    fixture.connections = [];
    const empty = renderPage("host");
    expect(empty.getByText("serviceConnections.emptyTitle")).toBeTruthy();
    empty.unmount();

    fixture.loading = true;
    const loading = renderPage("host");
    expect(loading.getByText("serviceConnections.loading")).toBeTruthy();
    loading.unmount();
    fixture.loading = false;

    fixture.isError = true;
    const error = renderPage("host");
    expect(error.getByText("serviceConnections.errorTitle")).toBeTruthy();
  });
});

function agentApp(
  id: string,
  name: string,
  category: string,
  state: ConnectorRow["account"]["state"] = "not-connected",
): ConnectorRow {
  return {
    definition: {
      id,
      name,
      category,
      description: `${name} tools.`,
      docsUrl: "https://example.com/docs",
      source: "test",
      monogram: name.slice(0, 2),
      availability: "general",
      authKinds: ["oauth2"],
      requiresOwnOAuthClient: false,
      scopes: [],
      endpoint: { kind: "mcp", transport: "http", url: "https://mcp.example.com/mcp" },
      apiKey: null,
      kindHints: ["read"],
    },
    account: { connectorId: id, state, verified: false, keySaved: false, managedServer: false },
  };
}

describe("one app list", () => {
  beforeEach(() => {
    fixture.agentRows = [
      agentApp("github", "GitHub", "Code"),
      agentApp("gmail", "Gmail", "Communication"),
      agentApp("stripe", "Stripe", "Finance"),
    ];
  });

  test("shows each app once and keeps catalogue-only categories", () => {
    const view = renderPage("host");
    expect(view.getAllByTestId("service-connection-github")).toHaveLength(1);
    expect(view.getAllByTestId("service-connection-gmail")).toHaveLength(1);
    const finance = view.getByTestId("service-connections-group-app-finance");
    expect(within(finance).getByTestId("service-connection-stripe")).toBeTruthy();
  });

  test("marks an app with the page's own mark, its bundled logo, or its initial", () => {
    fixture.connections = [];
    fixture.agentRows = [
      agentApp("stripe", "Stripe", "Finance"),
      agentApp("supabase", "Supabase", "Data"),
      agentApp("zz-future-app", "quill", "Data"),
    ];
    const view = renderPage("host");
    expect(view.getByTestId("app-mark-brand-stripe")).toBeTruthy();
    expect(view.getByTestId("app-mark-logo-supabase")).toBeTruthy();
    expect(view.getByTestId("app-mark-initial-zz-future-app").textContent).toBe("Q");

    fireEvent.click(view.getByTestId("service-connection-supabase"));
    const sheet = view.getByTestId("connector-sheet-supabase");
    expect(within(sheet).getByTestId("app-mark-logo-supabase")).toBeTruthy();
  });

  test("opens agent tools first and moves between the two sheets of one app", () => {
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-github"));
    expect(view.getByTestId("connector-sheet-github")).toBeTruthy();
    // The account link is developer-adjacent detail: it sits behind the sheet's details toggle.
    expect(view.queryByText("connectors.openAccount")).toBeNull();
    fireEvent.click(view.getByTestId("connector-details-toggle"));
    fireEvent.click(view.getByText("connectors.openAccount"));
    expect(view.getByTestId("service-connection-sheet-github")).toBeTruthy();
    expect(view.queryByTestId("connector-sheet-github")).toBeNull();
    fireEvent.click(view.getByTestId("service-connection-card-github-tools"));
    fireEvent.click(view.getByTestId("connection-tools-app"));
    expect(view.getByTestId("connector-sheet-github")).toBeTruthy();
    expect(view.queryByTestId("connection-tools-sheet-github")).toBeNull();
  });

  test("opens a one-click account sign-in first, with agent tools behind a button", () => {
    const row = agentApp("gmail", "Gmail", "Communication");
    fixture.agentRows = [
      { ...row, definition: { ...row.definition, requiresOwnOAuthClient: true } },
    ];
    fixture.connections = [
      connection({
        providerId: "gmail",
        displayName: "Gmail",
        category: "email",
        authKind: "oauth",
        status: "not_connected",
      }),
    ];
    const view = renderPage("host");
    fireEvent.click(view.getAllByTestId("service-connection-gmail")[0]);
    const sheet = view.getByTestId("service-connection-sheet-gmail");
    expect(within(sheet).getByTestId("service-connection-gmail-action")).toBeTruthy();
    expect(within(sheet).queryByTestId("service-connection-gmail-client-form")).toBeNull();
    expect(view.queryByTestId("connector-sheet-gmail")).toBeNull();
    fireEvent.click(within(sheet).getByTestId("service-connection-card-gmail-tools"));
    fireEvent.click(view.getByTestId("connection-tools-app"));
    expect(view.getByTestId("connector-sheet-gmail")).toBeTruthy();
  });

  test("opens a card's setup guide and tool list without opening the card", () => {
    fixture.agentTools = {
      "google-drive": [
        { name: "list_files", source: "account" },
        { name: "read_link", title: "Read a link", description: "Reads it.", source: "link" },
      ],
    };
    const view = renderPage("host");
    const guide = view.getByTestId("service-connection-google-drive-guide");
    expect(guide.getAttribute("aria-label")).toBe(
      "settings.integrations.connection.openSetupGuide",
    );
    fireEvent.click(guide);
    expect(openExternalUrl).toHaveBeenCalledWith(
      "https://console.cloud.google.com/apis/credentials",
    );
    fireEvent.click(view.getByTestId("service-connection-google-drive-tools"));
    const dialog = view.getByTestId("connection-tools-sheet-google-drive");
    expect(within(dialog).getByText("List files")).toBeTruthy();
    expect(within(dialog).getByText("list_files")).toBeTruthy();
    expect(within(dialog).getByText("Reads it.")).toBeTruthy();
    expect(within(dialog).getByText("connectors.accountToolsNote")).toBeTruthy();
    // It is connected, so nothing says to connect it first; there is no app server to set up.
    expect(within(dialog).queryByText("connectors.toolsAfterConnect")).toBeNull();
    expect(within(dialog).queryByTestId("connection-tools-app")).toBeNull();
    expect(view.queryByTestId("service-connection-sheet-google-drive")).toBeNull();
  });

  test("keeps the guide and tool buttons at the top of the sheet, and drops the text rows", () => {
    fixture.agentTools = { slack: [{ name: "read_link", source: "link" }] };
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-slack"));
    const sheet = view.getByTestId("service-connection-sheet-slack");
    expect(within(sheet).getByTestId("service-connection-card-slack-guide")).toBeTruthy();
    fireEvent.click(within(sheet).getByTestId("service-connection-card-slack-tools"));
    expect(view.getByTestId("connection-tools-sheet-slack")).toBeTruthy();
    expect(view.queryByText("settings.integrations.connection.setupGuide")).toBeNull();
    expect(view.queryByText("connectors.openAgentTools")).toBeNull();
  });

  test("shows no tool button where there is nothing to list", () => {
    const view = renderPage("host");
    expect(view.getByTestId("service-connection-notion-guide")).toBeTruthy();
    expect(view.queryByTestId("service-connection-notion-tools")).toBeNull();
  });

  test("opens the account connection first when only it is in use", () => {
    fixture.connections = [
      connection({ providerId: "github", displayName: "GitHub", status: "connected" }),
    ];
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connection-github"));
    expect(view.getByTestId("service-connection-sheet-github")).toBeTruthy();
  });

  test("starts a long category short and shows every match when searched or expanded", () => {
    fixture.connections = [];
    fixture.agentRows = Array.from({ length: 12 }, (_, index) =>
      agentApp(`app-${index + 10}`, `App ${index + 10}`, "Finance"),
    );
    const view = renderPage("host");
    expect(view.queryByTestId("service-connection-app-21")).toBeNull();
    fireEvent.change(view.getByTestId("service-connections-search"), {
      target: { value: "app 21" },
    });
    expect(view.getByTestId("service-connection-app-21")).toBeTruthy();
    fireEvent.change(view.getByTestId("service-connections-search"), { target: { value: "" } });
    fireEvent.click(view.getByTestId("service-connections-show-all-app-finance"));
    expect(view.getByTestId("service-connection-app-21")).toBeTruthy();
  });

  test("suggests popular apps to someone who has connected nothing, and opens one's sheet", () => {
    fixture.connections = [];
    fixture.agentRows = [
      agentApp("gmail", "Gmail", "Communication"),
      agentApp("acme", "Acme", "Work"),
    ];
    const view = renderPage("host");
    expect(view.getByTestId("service-connections-popular")).toBeTruthy();
    expect(view.getByTestId("service-connection-popular-gmail")).toBeTruthy();
    expect(view.queryByTestId("service-connection-popular-acme")).toBeNull();
    // A card for an app that is not connected says what it does.
    expect(view.getByTestId("service-connection-popular-gmail-open").textContent).toBe(
      "connectors.cardConnect",
    );
    fireEvent.click(view.getByTestId("service-connection-popular-gmail"));
    expect(view.getByTestId("connector-sheet-gmail")).toBeTruthy();
  });

  test("stops suggesting once an app is connected", () => {
    fixture.connections = [];
    fixture.agentRows = [
      agentApp("gmail", "Gmail", "Communication"),
      agentApp("stripe", "Stripe", "Finance", "connected"),
    ];
    const view = renderPage("host");
    expect(view.queryByTestId("service-connections-popular")).toBeNull();
  });

  test("hides suggestions while searching", () => {
    fixture.connections = [];
    fixture.agentRows = Array.from({ length: 9 }, (_, index) =>
      agentApp(index === 0 ? "gmail" : `app-${index + 10}`, `App ${index}`, "Work"),
    );
    const view = renderPage("host");
    expect(view.getByTestId("service-connections-popular")).toBeTruthy();
    fireEvent.change(view.getByTestId("service-connections-search"), {
      target: { value: "app 3" },
    });
    expect(view.queryByTestId("service-connections-popular")).toBeNull();
    fireEvent.change(view.getByTestId("service-connections-search"), { target: { value: "" } });
    expect(view.getByTestId("service-connections-popular")).toBeTruthy();
  });

  test("counts an app connected through agent tools", () => {
    fixture.connections = [];
    fixture.agentRows = [agentApp("stripe", "Stripe", "Finance", "connected")];
    const view = renderPage("host");
    expect(view.getByTestId("service-connections-view-connected").textContent).toContain("1");
  });

  test("lists only already connected apps on the free plan", () => {
    fixture.agentRows = [
      agentApp("gmail", "Gmail", "Communication"),
      agentApp("stripe", "Stripe", "Finance", "connected"),
    ];
    useSessionStore.setState({
      sessions: { free: { serverInfo: { hostTier: "free" } } },
    } as never);
    const view = renderPage("free");
    expect(view.getByTestId("service-connections-paid-required")).toBeTruthy();
    expect(view.getByTestId("service-connection-stripe")).toBeTruthy();
    expect(view.queryByTestId("service-connection-gmail")).toBeNull();
    expect(view.queryByTestId("service-connection-slack")).toBeNull();
    expect(view.queryByTestId("service-connections-popular")).toBeNull();
  });

  test.each([
    ["a computer that never learned a plan", true, false],
    ["a computer that knows the account is Free", false, true],
  ])("follows the host over its tier: %s", (_name, connectionsIncluded, gated) => {
    useSessionStore.setState({
      sessions: {
        "plan-host": { serverInfo: { hostTier: "free", features: { connectionsIncluded } } },
      },
    } as never);
    const view = renderPage("plan-host");
    expect(view.queryByTestId("service-connections-paid-required") !== null).toBe(gated);
  });
});

const toolSetup = <div data-testid="tool-setup" />;

describe("what the Connected tab holds", () => {
  const bitwarden = {
    key: "password-manager-bitwarden",
    group: "passwordManagers" as const,
    name: "Bitwarden",
    detail: { kind: "unlocked" as "unlocked" | "locked" },
  };

  const hidden = (element: HTMLElement) => element.closest("[hidden]") !== null;
  const count = (view: ReturnType<typeof render>) =>
    view.getByTestId("service-connections-view-connected").textContent;

  test("counts and lists what has no app card, beside the connected apps", () => {
    fixture.others.items = [bitwarden];
    const view = renderPage("host");
    expect(count(view)).toContain("3");
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    expect(fixture.others.refresh).toHaveBeenCalled();
    expect(view.getByText("Bitwarden")).toBeTruthy();
  });

  test("tags a locked password manager, and Manage leads to its unlock", () => {
    fixture.others.items = [{ ...bitwarden, detail: { kind: "locked" } }];
    const view = renderPage("host");
    expect(count(view)).toContain("3");
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    expect(view.getByText("serviceConnections.connected.lockedTag")).toBeTruthy();
    fireEvent.click(view.getByLabelText("serviceConnections.connected.manage Bitwarden"));
    expect(hidden(view.getByTestId("password-managers"))).toBe(false);
  });

  test("leaves every setup section to All connections", () => {
    const view = renderPage("host", { setup: toolSetup });
    const setup = ["slack-agent", "channel-agent", "password-managers", "tool-setup"];
    expect(setup.map((id) => hidden(view.getByTestId(id)))).toEqual([false, false, false, false]);
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    expect(setup.map((id) => hidden(view.getByTestId(id)))).toEqual([true, true, true, true]);
  });

  test("does not say there is nothing when only other connections exist", () => {
    fixture.connections = [connection({ providerId: "gmail", displayName: "Gmail" })];
    fixture.others.items = [bitwarden];
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    expect(view.queryByText("serviceConnections.noInstalled")).toBeNull();
  });

  test("shows no count until every source has answered", () => {
    fixture.others.checking = true;
    const view = renderPage("host");
    expect(count(view)).toBe("serviceConnections.filters.connected");
  });

  test("says what could not be read instead of claiming there is nothing", () => {
    fixture.connections = [connection({ providerId: "gmail", displayName: "Gmail" })];
    fixture.others.unchecked = true;
    const view = renderPage("host");
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    expect(view.getByText("serviceConnections.connected.unchecked")).toBeTruthy();
    expect(view.queryByText("serviceConnections.noInstalled")).toBeNull();
  });
});
