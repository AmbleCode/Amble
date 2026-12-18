import React, { type ElementType } from "react";
import { cleanup, fireEvent, render as baseRender } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";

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
  largeText: false,
  agentRows: [] as never[],
  compact: false,
}));

// PORT: icons render through lucide-react below; the stubbed react-native-svg covers SvgXml and the
// shapes. Importing the web elements from a factory deadlocks because they import this module again.
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("react-i18next", async () => {
  const { SERVICE_CONNECTIONS_COPY } = await import("@/i18n/resources/service-connections");
  const copy = SERVICE_CONNECTIONS_COPY.en;
  function translate(key: string, options?: Record<string, unknown>): string {
    if (key === "common.actions.close") return "Close";
    const parts = key.split(".");
    if (parts[0] !== "serviceConnections") return key;
    let node: unknown = copy;
    for (const part of parts.slice(1)) {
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
  SlackAgentSection: () => <div data-testid="slack-agent" />,
}));
vi.mock("@/features/chat-agents/channel-agent", () => ({
  channelPlatformName: (platform: string) => platform,
  ChannelAgentSection: () => <div data-testid="channel-agent" />,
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
        null,
        ReactModule.createElement("span", null, label),
        hint ? ReactModule.createElement("span", null, hint) : null,
        error ? ReactModule.createElement("span", { role: "alert" }, error) : null,
        children,
      ),
  };
});
vi.mock("./use-service-connections", () => ({
  useServiceConnections: () => ({
    connections: fixture.connections,
    isLoading: false,
    isError: false,
    isConnected: true,
    supported: true,
    integrationsSupported: true,
    canStartOAuthOnThisDevice: true,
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
    if (!fixture.largeText) return themes.lightTheme;
    return {
      ...themes.lightTheme,
      fontSize: Object.fromEntries(
        Object.entries(themes.lightTheme.fontSize).map(([key, value]) => [
          key,
          Math.round(value * 1.45),
        ]),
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
    UnistylesRuntime: { themeName: "light", getTheme: theme },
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

const frameStyle = (width: number) =>
  ({
    width,
    maxWidth: "100%",
    boxSizing: "border-box",
    padding: 16,
  }) as const;

const catalog: ServiceConnectionSummary[] = [
  connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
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
  }),
  connection({
    providerId: "google-drive",
    displayName: "Google Drive",
    category: "files",
    status: "connected",
  }),
  connection({ providerId: "notion", displayName: "Notion", category: "files", authKind: "token" }),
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
];

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const MAX_LAYOUT_FRAMES = 120;

/**
 * Waits for fonts, then for a card grid to lay its cards out in `columns` columns. The grid only
 * knows its width after its first layout event, so until then it renders one column; two fixed
 * frames can end before that event under load. Polls once per frame, up to a fixed frame count.
 */
async function gridColumnsSettled(
  findGrid: () => HTMLElement | null,
  columns: number,
): Promise<void> {
  await document.fonts.ready;
  for (let frame = 0; frame < MAX_LAYOUT_FRAMES; frame += 1) {
    await nextFrame();
    const cards = Array.from(findGrid()?.children ?? []) as HTMLElement[];
    const lefts = new Set(cards.map((card) => Math.round(card.getBoundingClientRect().left)));
    if (lefts.size === columns) return;
  }
  throw new Error(`The card grid did not reach ${columns} columns in ${MAX_LAYOUT_FRAMES} frames`);
}

function cardRects(container: HTMLElement): DOMRect[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-testid^="service-connection-"]'))
    .filter((element) => {
      const id = element.getAttribute("data-testid") ?? "";
      return (
        element.tagName === "BUTTON" &&
        !id.endsWith("-open") &&
        !id.endsWith("-action") &&
        !id.includes("-sheet-")
      );
    })
    .map((element) => element.getBoundingClientRect());
}

beforeEach(() => {
  document.body.style.margin = "0";
  fixture.largeText = false;
  fixture.compact = false;
  fixture.connections = catalog;
});

afterEach(() => {
  cleanup();
  document.body.style.margin = "";
});

describe("ServiceConnectionsPage layout", () => {
  test("a 360px compact layout stacks cards and keeps 44px actions", async () => {
    fixture.compact = true;
    await page.viewport(360, 1600);
    const view = render(
      <div data-testid="layout-frame" style={frameStyle(360)}>
        <ServiceConnectionsPage serverId="host" />
      </div>,
    );
    expect(view.getByTestId("layout-frame").scrollWidth).toBeLessThanOrEqual(360);
    const rects = cardRects(view.container);
    expect(rects.length).toBe(catalog.length);
    const lefts = new Set(rects.map((rect) => Math.round(rect.left)));
    expect(lefts.size).toBe(1);
    const firstCard = cardRects(view.container)[0];
    expect(firstCard!.width).toBeGreaterThan(300);
    for (const providerId of ["gmail", "linear", "microsoft-teams"]) {
      const action = view.getByTestId(`service-connection-${providerId}-open`);
      expect(action.getBoundingClientRect().height, providerId).toBeGreaterThanOrEqual(44);
    }
  });

  test("a desktop grid places cards side by side with equal heights per row", async () => {
    await page.viewport(1280, 1200);
    const view = render(
      <div data-testid="layout-frame" style={{ ...frameStyle(960), maxWidth: "none" }}>
        <ServiceConnectionsPage serverId="host" />
      </div>,
    );
    const findGrid = () =>
      view
        .queryByTestId("service-connections-group-email")
        ?.querySelector<HTMLElement>('[data-testid="service-connections-grid"]') ?? null;
    await gridColumnsSettled(findGrid, 2);
    const group = view.getByTestId("service-connections-group-email");
    const grid = group.querySelector<HTMLElement>('[data-testid="service-connections-grid"]');
    const cards = Array.from(grid?.children ?? []) as HTMLElement[];
    expect(cards.length).toBe(2);
    const rects = () => cards.map((card) => card.getBoundingClientRect());
    // The grid sizes itself from its measured width, which can take more than two frames.
    await expect.poll(() => Math.abs(rects()[0]!.top - rects()[1]!.top)).toBeLessThan(2);
    const [left, right] = rects();
    expect(Math.abs(left!.height - right!.height)).toBeLessThan(2);
    expect(Math.round(right!.left - left!.right)).toBe(16);
    expect(left!.width).toBeGreaterThan(400);
    expect(left!.right).toBeLessThanOrEqual(960);
  });

  test("enlarged interface text still fits 360px", async () => {
    fixture.compact = true;
    fixture.largeText = true;
    await page.viewport(360, 2000);
    const view = render(
      <div data-testid="layout-frame" style={frameStyle(360)}>
        <ServiceConnectionsPage serverId="host" />
      </div>,
    );
    expect(view.getByTestId("layout-frame").scrollWidth).toBeLessThanOrEqual(360);
    expect(
      view.getByTestId("service-connection-slack").getBoundingClientRect().right,
    ).toBeLessThanOrEqual(360);
  });

  test("the Connected filter leaves only installed applications", async () => {
    await page.viewport(1280, 1200);
    const view = render(
      <div data-testid="layout-frame" style={frameStyle(960)}>
        <ServiceConnectionsPage serverId="host" />
      </div>,
    );
    fireEvent.click(view.getByTestId("service-connections-view-connected"));
    const ids = Array.from(
      view.container.querySelectorAll<HTMLElement>('[data-testid^="service-connection-"]'),
    )
      .map((element) => element.getAttribute("data-testid") ?? "")
      .filter((id) => !id.endsWith("-open") && !id.includes("-sheet-"));
    expect(ids.sort()).toEqual([
      "service-connection-google-calendar",
      "service-connection-google-drive",
      "service-connection-slack",
    ]);
  });
});
