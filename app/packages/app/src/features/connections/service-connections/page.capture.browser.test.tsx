import React, { type CSSProperties, type ElementType } from "react";
import { cleanup, fireEvent, render as baseRender } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import { darkTheme, lightTheme } from "@/styles/theme";

// PORT: icons render through lucide-react below; the stubbed react-native-svg covers SvgXml and the
// shapes. Importing the web elements from a factory deadlocks because they import this module again.
vi.mock("lucide-react-native", async () => import("lucide-react"));

const SHOTS = "../../../../../../../output/connections-visual-20261031";

// The page reads through the shared fetch-query hooks, which need a client.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const render = (ui: React.ReactElement) =>
  baseRender(ui, {
    wrapper: ({ children }: { children?: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

const fixture = vi.hoisted(() => ({
  connections: [] as ServiceConnectionSummary[],
  loading: false,
  isError: false,
  isConnected: true,
  scheme: "light" as "light" | "dark",
  largeText: false,
  agentRows: [] as never[],
  compact: false,
  canStart: true,
  signInRoute: { computerName: "Studio", viaRelay: true, appOnComputer: false },
}));

const frameStyleLight = {
  width: 960,
  maxWidth: "100%",
  boxSizing: "border-box",
  paddingHorizontal: 16,
  paddingTop: 24,
  paddingBottom: 16,
  backgroundColor: lightTheme.colors.surface0,
} as const;
const frameStyleCompact = {
  width: 400,
  maxWidth: "100%",
  boxSizing: "border-box",
  paddingHorizontal: 16,
  paddingTop: 24,
  paddingBottom: 16,
  backgroundColor: lightTheme.colors.surface0,
} as const;
const frameStyleDark = {
  ...frameStyleLight,
  backgroundColor: darkTheme.colors.surface0,
} as const;

vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const { SERVICE_CONNECTIONS_COPY } = await import("@/i18n/resources/service-connections");
  const copy = SERVICE_CONNECTIONS_COPY.en;
  function translate(key: string, options?: Record<string, unknown>): string {
    const parts = key.split(".");
    const root =
      parts[0] === "serviceConnections"
        ? copy
        : parts[0] === "settings" || parts[0] === "common"
          ? en
          : null;
    if (!root) return key;
    let node: unknown = root;
    for (const part of parts.slice(parts[0] === "serviceConnections" ? 1 : 0)) {
      if (typeof node !== "object" || node === null) return key;
      node = (node as Record<string, unknown>)[part];
    }
    if (typeof node !== "string") return key;
    return node.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options?.[name] ?? ""));
  }
  return {
    useTranslation: () => ({ t: translate, i18n: { language: "en" } }),
    initReactI18next: { type: "3rdParty", init() {} },
  };
});
vi.mock("@/constants/layout", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/constants/layout")>();
  return { ...original, useIsCompactFormFactor: () => fixture.compact };
});
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => undefined) }));
vi.mock("./access-overview", () => ({ AccessOverview: () => null }));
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
vi.mock("@/features/chat-agents/slack-agent", () => ({
  SlackAgentSection: () => (
    <div style={{ padding: 16, border: "1px solid #ddd", borderRadius: 12 }}>
      <strong>Amble in Slack</strong>
      <div style={{ opacity: 0.7 }}>
        Add Amble to a Slack workspace and choose where it replies.
      </div>
    </div>
  ),
}));
vi.mock("@/features/chat-agents/channel-agent", () => ({
  channelPlatformName: (platform: string) => platform,
  ChannelAgentSection: () => (
    <div style={{ padding: 16, border: "1px solid #ddd", borderRadius: 12, marginTop: 12 }}>
      <strong>Amble in Teams, Discord and Telegram</strong>
      <div style={{ opacity: 0.7 }}>
        Run Amble from a chat platform this computer already hosts.
      </div>
    </div>
  ),
}));
vi.mock("@/desktop/hooks/use-integration-connections", () => ({
  useIntegrationConnections: () => ({
    connections: null,
    isLoading: false,
    supported: true,
    supportsProvider: () => true,
    save: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/components/ui/form-field", async () => {
  const ReactModule = await import("react");
  function MockFormTextInput({
    onChangeText,
    placeholder,
    accessibilityLabel,
    testID,
  }: {
    onChangeText?: (value: string) => void;
    placeholder?: string;
    accessibilityLabel?: string;
    testID?: string;
  }) {
    return (
      <input
        data-testid={testID}
        aria-label={accessibilityLabel}
        placeholder={placeholder}
        onChange={(event) => onChangeText?.(event.target.value)}
      />
    );
  }
  return {
    FormTextInput: MockFormTextInput,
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
        { style: { display: "grid", gap: 6 } },
        ReactModule.createElement("span", { style: { fontWeight: 500 } }, label),
        hint ? ReactModule.createElement("span", { style: { opacity: 0.7 } }, hint) : null,
        error ? ReactModule.createElement("span", { role: "alert" }, error) : null,
        children,
      ),
  };
});
vi.mock("./use-service-connections", () => ({
  useServiceConnections: () => ({
    connections: fixture.connections,
    isLoading: fixture.loading,
    isError: fixture.isError,
    isConnected: fixture.isConnected,
    supported: true,
    integrationsSupported: true,
    canStartOAuthOnThisDevice: fixture.canStart,
    signInRoute: fixture.signInRoute,
    saveClient: vi.fn(),
    saveAccessToken: vi.fn(async () => ({ status: "error", code: "invalid_token", message: "" })),
    startingProviderId: null,
    attempt: null,
    startOAuth: vi.fn(async () => undefined),
    reopenSignIn: vi.fn(async () => undefined),
    dismissAttempt: vi.fn(),
    disconnect: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const theme = () => {
    const base = fixture.scheme === "dark" ? themes.darkTheme : themes.lightTheme;
    if (!fixture.largeText) return base;
    return {
      ...base,
      fontSize: Object.fromEntries(
        Object.entries(base.fontSize).map(([key, value]) => [key, Math.round(value * 1.45)]),
      ),
    };
  };
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy(
              {},
              {
                get: (_target, key) => factory(theme())[key],
              },
            )
          : factory,
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    },
    withUnistyles:
      (Component: ElementType, mapping?: (theme: unknown) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...mapping?.(theme())} {...uniProps?.(theme())} {...props} />
      ),
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: fixture.scheme, getTheme: theme },
  };
});

const { ServiceConnectionsPage } = await import("./page");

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

const representativeConnections: ServiceConnectionSummary[] = [
  connection({
    providerId: "gmail",
    displayName: "Gmail",
    category: "email",
    status: "connected",
    accountLabel: "team@an-example-organization.test",
  }),
  connection({
    providerId: "outlook",
    displayName: "Outlook Mail",
    category: "email",
    status: "unavailable",
    unavailableReason: "oauth_not_configured",
  }),
  connection({
    providerId: "google-calendar",
    displayName: "Google Calendar",
    category: "calendar",
    status: "connected",
  }),
  connection({
    providerId: "microsoft-calendar",
    displayName: "Outlook Calendar",
    category: "calendar",
    status: "needs_reauth",
  }),
  connection({
    providerId: "google-drive",
    displayName: "Google Drive",
    category: "files",
    status: "connected",
  }),
  connection({ providerId: "google-docs", displayName: "Google Docs", category: "files" }),
  connection({ providerId: "google-sheets", displayName: "Google Sheets", category: "files" }),
  connection({ providerId: "google-tasks", displayName: "Google Tasks", category: "projects" }),
  connection({ providerId: "google-contacts", displayName: "Google Contacts", category: "email" }),
  connection({ providerId: "onenote", displayName: "OneNote", category: "files" }),
  connection({ providerId: "sharepoint", displayName: "SharePoint", category: "files" }),
  connection({
    providerId: "microsoft-todo",
    displayName: "Microsoft To Do",
    category: "projects",
  }),
  connection({
    providerId: "microsoft-contacts",
    displayName: "Outlook Contacts",
    category: "email",
  }),
  connection({
    providerId: "slack",
    displayName: "Slack",
    category: "messaging",
    authKind: "token",
    status: "connected",
  }),
  connection({
    providerId: "microsoft-teams",
    displayName: "Microsoft Teams",
    category: "messaging",
    authKind: "token",
    status: "connected",
  }),
  connection({
    providerId: "discord",
    displayName: "Discord",
    category: "messaging",
    authKind: "token",
  }),
  connection({
    providerId: "linear",
    displayName: "Linear",
    category: "projects",
    authKind: "token",
  }),
  connection({
    providerId: "github",
    displayName: "GitHub",
    category: "projects",
    authKind: "token",
  }),
  connection({
    providerId: "gitlab",
    displayName: "GitLab",
    category: "projects",
    authKind: "token",
  }),
  connection({ providerId: "jira", displayName: "Jira", category: "projects", authKind: "token" }),
  connection({
    providerId: "asana",
    displayName: "Asana",
    category: "projects",
    authKind: "token",
  }),
  connection({
    providerId: "trello",
    displayName: "Trello",
    category: "projects",
    authKind: "token",
  }),
  connection({ providerId: "notion", displayName: "Notion", category: "files", authKind: "token" }),
  connection({
    providerId: "airtable",
    displayName: "Airtable",
    category: "files",
    authKind: "token",
  }),
  connection({
    providerId: "sentry",
    displayName: "Sentry",
    category: "projects",
    authKind: "token",
  }),
  connection({ providerId: "figma", displayName: "Figma", category: "files", authKind: "token" }),
];

function renderPage() {
  let frameStyle: CSSProperties = frameStyleLight;
  if (fixture.compact) frameStyle = frameStyleCompact;
  else if (fixture.scheme === "dark") frameStyle = frameStyleDark;
  return render(
    <div data-testid="capture-frame" style={frameStyle}>
      <ServiceConnectionsPage serverId="host" />
    </div>,
  );
}

async function capture(view: ReturnType<typeof renderPage>, name: string) {
  const frame = view.container.querySelector<HTMLElement>('[data-testid="capture-frame"]');
  if (!frame) throw new Error("capture frame missing");
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await page.screenshot({ path: `${SHOTS}/${name}.png`, element: frame });
}

beforeEach(() => {
  document.body.style.margin = "0";
  fixture.connections = representativeConnections;
  fixture.loading = false;
  fixture.isError = false;
  fixture.isConnected = true;
  fixture.scheme = "light";
  fixture.compact = false;
  fixture.largeText = false;
  fixture.canStart = true;
  fixture.signInRoute = { computerName: "Studio", viaRelay: true, appOnComputer: false };
});

afterEach(() => {
  cleanup();
  document.body.style.margin = "";
});

describe("Connections visual captures", () => {
  test("desktop populated light and dark", async () => {
    await page.viewport(1280, 2400);
    const light = renderPage();
    await capture(light, "settings-service-connections-desktop-light-populated-20261031-r6");
    expect(light.getByTestId("service-connections-search")).toBeTruthy();
    cleanup();

    fixture.scheme = "dark";
    const dark = renderPage();
    await capture(dark, "settings-service-connections-desktop-dark-populated-20261031-r6");
    cleanup();
  });

  test("connected-only filter", async () => {
    await page.viewport(1280, 1200);
    const view = renderPage();
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    await capture(view, "settings-service-connections-desktop-light-installed-20261031-r6");
    expect(view.queryByText("Figma")).toBeNull();
    cleanup();
  });

  test("compact populated and enlarged text", async () => {
    fixture.compact = true;
    await page.viewport(400, 3600);
    const compact = renderPage();
    await capture(compact, "settings-service-connections-compact-light-populated-20261031-r6");
    cleanup();

    fixture.largeText = true;
    await page.viewport(400, 4200);
    const large = renderPage();
    await capture(large, "settings-service-connections-compact-light-enlarged-text-20261031-r6");
    cleanup();
  });

  test("search-active desktop", async () => {
    await page.viewport(1280, 1200);
    const view = renderPage();
    fireEvent.change(view.getByTestId("service-connections-search"), {
      target: { value: "google" },
    });
    await capture(view, "settings-service-connections-desktop-light-search-20261031-r6");
    expect(view.queryByText("Slack")).toBeNull();
  });

  test("application detail sheet", async () => {
    await page.viewport(1280, 1200);
    const view = renderPage();
    fireEvent.click(view.getByTestId("service-connection-slack"));
    await capture(view, "settings-service-connections-desktop-light-detail-20261031-r6");
    expect(view.getByTestId("service-connection-sheet-slack")).toBeTruthy();
    cleanup();
  });

  test("sign-in sheet: local, blocked and manual token", async () => {
    await page.viewport(1280, 1000);
    fixture.connections = [
      connection({
        providerId: "outlook",
        displayName: "Outlook Mail",
        category: "email",
        contentReadable: true,
      }),
    ];
    const shoot = async (name: string) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await page.screenshot({ path: `${SHOTS}/connection-sheet-${name}.png` });
    };
    const open = (scheme: "light" | "dark" = "light") => {
      fixture.scheme = scheme;
      const view = renderPage();
      fireEvent.click(view.getAllByTestId("service-connection-outlook")[0]!);
      return view;
    };

    open();
    await shoot("sign-in-light");
    cleanup();

    fixture.canStart = false;
    const relay = open();
    expect(relay.getByTestId("service-connection-outlook-remote-sign-in")).toBeTruthy();
    await shoot("relay-light");
    cleanup();
    open("dark");
    await shoot("relay-dark");
    cleanup();

    fixture.signInRoute = { computerName: "Studio", viaRelay: true, appOnComputer: true };
    open();
    await shoot("on-computer-light");
    cleanup();

    fixture.canStart = true;
    const advanced = open();
    fireEvent.click(advanced.getByTestId("service-connection-outlook-advanced-toggle"));
    fireEvent.change(advanced.getByTestId("service-connection-outlook-access-token-input"), {
      target: { value: "00000000-1111-2222-3333-444444444444" },
    });
    fireEvent.click(advanced.getByTestId("service-connection-outlook-access-token-save"));
    await advanced.findByRole("alert");
    await shoot("token-refused-light");
    cleanup();
  });

  test("empty and error states", async () => {
    await page.viewport(1280, 1200);
    fixture.connections = [];
    const empty = renderPage();
    await capture(empty, "settings-service-connections-desktop-light-empty-20261031-r6");
    cleanup();

    fixture.isError = true;
    const failed = renderPage();
    await capture(failed, "settings-service-connections-desktop-light-error-20261031-r6");
    cleanup();
  });
});
