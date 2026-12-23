import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";

// The voice microphone has its own tests; it needs the app's settings and query providers.
// The elevated-input setting asks which daemon is local; these screens have no query client.
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => false,
}));
vi.mock("@/features/remote-desktop/agent-voice", () => ({
  AgentVoiceOverlay: () => null,
  AgentVoiceSettingRow: () => null,
  useViewerAgentContext: () => null,
}));
vi.mock("@/projects/icons", () => ({ useProjectIcons: () => new Map() }));

vi.mock("@/projects/host-projects", () => ({
  useHostProjects: () => [
    { projectName: "Game", hosts: [{ serverId: "host", projectId: "game" }] },
    { projectName: "Tools", hosts: [{ serverId: "host", projectId: "tools" }] },
  ],
  getHostProjectId: (
    project: { hosts: Array<{ serverId: string; projectId: string }> },
    serverId: string,
  ) => project.hosts.find((host) => host.serverId === serverId)?.projectId ?? null,
}));

const fixture = vi.hoisted(() => ({
  client: {
    getDesktopStatus: vi.fn(async () => ({
      availability: { available: true, protocol: "native", busy: false },
    })),
    listStreamApps: vi.fn(async () => ({
      sources: [] as Array<{
        sourceId: string;
        kind: "command";
        title: string;
        iconPngDataUrl: string;
      }>,
    })),
    getDesktopConfig: vi.fn(),
    configureDesktop: vi.fn(),
  },
  config: {
    features: { remoteAccess: { desktop: { enabled: true, minimumRole: "developer" } } },
    remoteDesktop: {
      streamApps: [
        {
          id: "github",
          kind: "unity-project",
          targetRef: "github-desktop",
          displayLabel: "GitHub Desktop for the Very Long Release Review Workspace",
        },
        {
          id: "design",
          kind: "unity-project",
          targetRef: "design-review-application-with-a-deliberately-long-command",
          displayLabel: "Design Review Application with an Exceptionally Long Saved Name",
        },
      ],
    },
  },
  themeMode: "light" as "light" | "dark",
}));

vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const theme = () => (fixture.themeMode === "dark" ? themes.darkTheme : themes.lightTheme);
  const lazy = (styles: unknown) =>
    new Proxy(
      {},
      {
        get: (_target, key) => (styles as (theme: unknown) => object)(theme())[key as never],
        has: (_target, key) => key in (styles as (theme: unknown) => object)(theme()),
        ownKeys: () => Reflect.ownKeys((styles as (theme: unknown) => object)(theme())),
        getOwnPropertyDescriptor: (_target, key) => ({
          ...Object.getOwnPropertyDescriptor((styles as (theme: unknown) => object)(theme()), key),
          configurable: true,
        }),
      },
    );
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: theme().colorScheme, setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({ activeConnection: { type: "directTcp" } }),
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => true,
  useHostFeatureAvailability: () => true,
}));
vi.mock("@/features/host-presence/update-notices/standing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/host-presence/update-notices/standing")>()),
  useHostOutdatedFor: () => false,
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({ config: fixture.config, isLoading: false, patchConfig: vi.fn() }),
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } },
    }),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/remote-desktop/host-apps", () => ({ HostAppPickerSheet: () => null }));
vi.mock("@/features/remote-routes/host-remote-access-policy/viewer-grants", () => ({
  ViewerDesktopGrants: () => null,
}));
vi.mock("lucide-react-native", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("lucide-react-native");
  const paths: Record<string, string> = {
    Info: "M10 9v5m0-8v1 M10 2a8 8 0 1 0 0 16a8 8 0 1 0 0-16",
    ChevronRight: "M7 4l6 6-6 6",
    Plus: "M10 3v14M3 10h14",
    Trash2: "M4 5h12M7 5V3h6v2M6 5l1 12h6l1-12",
    FolderOpen: "M2 6h6l2-3h7v5M2 6v11h15l2-9H7l-2 3",
  };
  const icon = (name: string) =>
    function Icon({
      size = 16,
      color = "currentColor",
      style,
    }: {
      size?: number;
      color?: string;
      style?: React.CSSProperties;
    }) {
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 20 20"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={style}
          aria-hidden="true"
        >
          <path d={paths[name]} />
        </svg>
      );
    };
  return {
    ...actual,
    Info: icon("Info"),
    ChevronRight: icon("ChevronRight"),
    Plus: icon("Plus"),
    Trash2: icon("Trash2"),
    FolderOpen: icon("FolderOpen"),
  };
});
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({
      t: (key: string) =>
        key
          .split(".")
          .reduce<unknown>(
            (node, part) =>
              node && typeof node === "object"
                ? (node as Record<string, unknown>)[part]
                : undefined,
            en,
          ) ?? key,
    }),
  };
});

import { HostRemoteAccessPolicy } from "../../remote-routes/host-remote-access-policy/section";
import { RemoteDesktopSection } from "@/screens/settings/remote-desktop-section";
import { DesktopSettings } from "./settings";

const title = "Robinson's PC with an Exceptionally Long Computer Name for Remote Work";
const titleStyle = {
  fontFamily: lightTheme.fontFamily.ui,
  fontSize: 24,
  marginBottom: 8,
  overflowWrap: "anywhere" as const,
};

afterEach(() => {
  document.body.style.margin = "";
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1280, 390, 320]) {
    test(`remote desktop settings fit ${width}px in ${scheme}`, async () => {
      await page.viewport(width, 900);
      fixture.themeMode = scheme;
      const iconBytes = new Uint8Array(
        await (
          await fetch(new URL("../../../../assets/images/editor-apps/vscode.png", import.meta.url))
        ).arrayBuffer(),
      );
      fixture.client.listStreamApps.mockResolvedValue({
        sources: [
          {
            sourceId: "github",
            kind: "command",
            title: "GitHub Desktop",
            iconPngDataUrl: `data:image/png;base64,${btoa(String.fromCharCode(...iconBytes))}`,
          },
        ],
      });
      const theme = scheme === "dark" ? darkTheme : lightTheme;
      document.body.style.margin = "0";
      document.body.style.backgroundColor = theme.colors.surface0;
      const container = document.createElement("div");
      container.style.boxSizing = "border-box";
      container.style.width = "100%";
      container.style.maxWidth = "760px";
      container.style.margin = "0 auto";
      container.style.padding = width <= 390 ? "16px" : "24px";
      container.style.color = theme.colors.foreground;
      document.body.append(container);
      const root = createRoot(container);
      try {
        await act(async () =>
          root.render(
            <QueryClientProvider client={new QueryClient()}>
              <div style={titleStyle}>{title}</div>
              <DesktopSettings serverId="host" showSummary>
                <HostRemoteAccessPolicy
                  serverId="host"
                  hostLabel={title}
                  capabilities={["desktop"]}
                  variant="remote-desktop"
                />
              </DesktopSettings>
              <RemoteDesktopSection serverId="host" />
            </QueryClientProvider>,
          ),
        );
        await expect
          .element(page.getByTestId("remote-desktop-summary"))
          .toHaveTextContent("Connected \u00b7 Screen sharing ready");
        await expect
          .element(page.getByText("Ready. View and control this computer's screen."))
          .toBeVisible();
        await expect
          .element(page.getByRole("button", { name: "Open Remote Desktop" }))
          .not.toBeInTheDocument();
        await expect.element(page.getByTestId("remote-desktop-app-add-button")).toBeVisible();
        await expect.element(page.getByTestId("remote-desktop-app-edit-github")).toBeVisible();
        // Amble's per-capability role selectors (Who can view/control: Full Access, Developer,
        // Viewer) were replaced in this port: there is no Developer role, so the remote-desktop
        // card shows the owner-only note instead of a threshold control.
        await expect.element(page.getByTestId("host-remote-access-card")).toBeVisible();
        expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
        await page.getByText(title).hover();
        const icon = container.querySelector<HTMLImageElement>('[aria-label$="app icon"] img');
        await expect.poll(() => icon?.naturalWidth).toBeGreaterThan(0);
        expect(container.querySelector('[aria-label$="default app icon"] svg')).not.toBeNull();
        await page.screenshot({
          path: `../../../../../../../output/desktop-control-permission-20261013/remote-desktop-settings-${scheme}-${width}.png`,
        });
        if (width === 1280) {
          await page.getByTestId("remote-desktop-task-info").hover();
          await expect
            .element(
              page.getByText("Amble captures this computer's screen directly", { exact: false }),
            )
            .toBeVisible();
          await expect
            .element(page.getByText("Control also requires viewing permission", { exact: false }))
            .toBeVisible();
        }
      } finally {
        await act(async () => root.unmount());
        container.remove();
      }
    });
  }
}

test("an absent sharing flag cannot claim a disconnected screen is sharing", async () => {
  const enabled = fixture.config.features.remoteAccess.desktop.enabled;
  delete (fixture.config.features.remoteAccess.desktop as { enabled?: boolean }).enabled;
  fixture.client.getDesktopStatus.mockResolvedValueOnce({
    availability: {
      available: false,
      protocol: "native",
      busy: false,
      nativeHostState: "disconnected",
    },
  } as Awaited<ReturnType<typeof fixture.client.getDesktopStatus>>);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <DesktopSettings serverId="host" showSummary />
        </QueryClientProvider>,
      ),
    );
    await expect
      .element(page.getByTestId("remote-desktop-summary"))
      .toHaveTextContent("Screen sharing disconnected");
    await expect
      .element(
        page.getByText(
          "Screen sharing is disconnected on this computer. Reconnect Amble here, then try again.",
        ),
      )
      .toBeVisible();
    expect(container.textContent).not.toContain("Sharing on");
    expect(fixture.client.getDesktopStatus).toHaveBeenCalled();
  } finally {
    fixture.config.features.remoteAccess.desktop.enabled = enabled;
    await act(async () => root.unmount());
    container.remove();
  }
});
