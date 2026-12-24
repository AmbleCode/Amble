import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { page } from "vitest/browser";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Theme } from "@/styles/theme";
import { LibraryContent, type LibraryContentProps } from "./library-content";
import type { LibraryProjectView } from "./model";

const appearance = vi.hoisted(() => ({ mode: null as "light" | "dark" | null, compact: false }));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    UnistylesRuntime: {
      ...original.UnistylesRuntime,
      setTheme: (mode: "light" | "dark") => {
        appearance.mode = mode;
      },
    },
    useUnistyles: () =>
      appearance.mode
        ? { theme: theme(), rt: { breakpoint: appearance.compact ? "xs" : undefined } }
        : original.useUnistyles(),
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        const baseline = original.StyleSheet.create(
          styles as Parameters<typeof original.StyleSheet.create>[0],
        );
        const current = () => (appearance.mode ? styles(theme()) : baseline);
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(current(), key),
            ownKeys: () => Reflect.ownKeys(current()),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(current(), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...(appearance.mode ? { ...mapping?.(theme()), ...uniProps?.(theme()) } : {}),
        });
      },
  };
});

// The link uses branding's public constant; its unused logo/asset exports require
// Expo's native asset registry, outside this rendered Library fixture.
vi.mock("@/features/navigation/branding", () => ({
  AMBLE_WEBSITE_URL: "https://www.amblecode.com/",
}));

// The connection notice reads the host runtime; the browser project supplies the real notice
// chrome and fixes the status/error so a pairing failure is what the capture shows.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeIsConnected: () => false,
  useHostRuntimeConnectionStatus: vi.fn(() => "offline"),
  useHostRuntimeLastError: vi.fn(() => "OWNER_ADMISSION_DENIED"),
  getHostRuntimeStore: () => ({ getClient: () => null }),
}));

vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ show: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));

vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLocalDaemonServerId: () => "host-local",
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: "host-local" }),
  useIsLocalDaemon: (serverId: string) => serverId === "host-local",
}));

vi.mock("@/workspace/open-in-file-manager/menu-item", () => ({
  OpenInFileManagerMenuItem: () => null,
}));

/**
 * The shared HostPicker pulls in the host runtime, whose module graph reaches `router` from
 * expo-router — not exported by the browser test runtime's expo-router stub. The picker's own
 * route browser test covers the real control; here only the trigger this feature renders matters.
 */
vi.mock("@/components/hosts/host-picker", () => ({
  ALL_HOSTS_OPTION_ID: "__all_hosts__",
  getHostPickerLabel: (
    hosts: { label: string; serverId: string }[],
    value: string,
    config?: { allHostLabel?: string },
  ) =>
    value === "__all_hosts__"
      ? (config?.allHostLabel ?? "All hosts")
      : (hosts.find((host) => host.serverId === value)?.label ?? "Host"),
  HostPicker: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

// LibraryContent reaches workspace-navigation utilities, so the real expo-router
// module must not load in the browser project (the unit setup mocks it there).
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), navigate: vi.fn() },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), navigate: vi.fn() }),
  usePathname: () => "/",
  // The composed "Shared with you" section re-reads its local saved list on focus. There is
  // no navigator here, so focus is simply "mounted" and it reads once.
  useFocusEffect: (effect: () => () => void) => {
    React.useEffect(effect, [effect]);
  },
}));

/**
 * The composed "Shared with you" section reads the device's saved app list through the
 * client-preview bridge. That is a local read; the Library itself never touches a host, so
 * the capture below is also the evidence that nothing here probes one.
 */
vi.mock("@/features/mobile-viewer/client-preview/platform", () => ({
  getClientPreviewBridge: () => ({
    connections: async () => [
      { connectionId: "shared-1", label: "Stockroom" },
      { connectionId: "shared-2", label: "Field Notes — coastal survey" },
      { connectionId: "shared-3", label: "Daybook" },
      { connectionId: "shared-4", label: "Harbour Charts" },
    ],
    hostState: async () => ({ targets: [], devices: [] }),
  }),
}));

function makeProject(overrides: Partial<LibraryProjectView> = {}): LibraryProjectView {
  return {
    viewKey: '["host-a","proj-1"]',
    name: "amble",
    projectKind: "git",
    iconWorkingDir: "/tmp/amble",
    hosts: [{ serverId: "host-a", projectId: "proj-1", iconWorkingDir: "/tmp/amble" }],
    onlineHostCount: 1,
    workspaces: [],
    workspaceCount: 2,
    statusBucket: "running",
    statusKnown: true,
    statusIncomplete: false,
    running: true,
    runningScripts: false,
    needsInput: false,
    ready: false,
    failed: false,
    hasAttention: false,
    attentionCount: 0,
    needsInputCount: 0,
    failedCount: 0,
    readyCount: 0,
    lastActivityAt: null,
    ...overrides,
  };
}

function makeProps(overrides: Partial<LibraryContentProps> = {}): LibraryContentProps {
  return {
    isCompact: false,
    query: "",
    onQueryChange: vi.fn(),
    filter: "all",
    onFilterChange: vi.fn(),
    projects: [makeProject()],
    totalProjectCount: 1,
    iconDataByViewKey: new Map(),
    hostFilterHosts: [{ serverId: "host-a", label: "studio-mac" }],
    connectedHostCount: 1,
    attentionHostCount: 0,
    onSelectHost: vi.fn(),
    onSetupProviders: vi.fn(),
    onPairDevice: vi.fn(),
    isLoading: false,
    hasHosts: true,
    onAddComputer: vi.fn(),
    onCreateProject: vi.fn(),
    onOpenProject: vi.fn(),
    onOpenProjectDetails: vi.fn(),
    onRefresh: vi.fn(),
    renderProjectActions: () => <div data-testid="row-actions" />,
    hostCard: null,
    community: <div data-testid="community" />,
    ...overrides,
  };
}

interface Mounted {
  root: Root;
  container: HTMLDivElement;
}

const mounted: Mounted[] = [];
const queryClient = new QueryClient();

function library(props: LibraryContentProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <LibraryContent {...props} />
    </QueryClientProvider>
  );
}

function mount(props: LibraryContentProps): HTMLDivElement {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRegistriesRoot(container);
  act(() => root.render(library(props)));
  mounted.push({ root, container });
  return container;
}

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
afterEach(() => {
  for (const item of mounted.splice(0)) {
    act(() => item.root.unmount());
    item.container.remove();
  }
  appearance.mode = null;
  appearance.compact = false;
  queryClient.clear();
});
it.each([
  [320, "light"],
  [390, "dark"],
  [1280, "dark"],
] as const)("stable computer labels retain placements at %ipx %s", async (width, mode) => {
  await page.viewport(width, 1000);
  appearance.mode = mode;
  appearance.compact = width < 720;
  const host = { serverId: "host-a", projectId: "project-a", iconWorkingDir: "/project" };
  const project = makeProject({
    viewKey: "dup",
    name: "Field Notes",
    hosts: [
      host,
      host,
      { ...host, projectId: "second-placement" },
      host,
      { ...host, serverId: "host-b" },
    ],
    workspaceCount: 4,
    onlineHostCount: 2,
  });
  const props = makeProps({
    isCompact: width < 720,
    projects: [project],
    totalProjectCount: 1,
    hostNamesByServerId: new Map([
      ["host-a", "Main PC"],
      ["host-b", "Laptop"],
    ]),
    hostFilterHosts: [
      { serverId: "host-a", label: "Main PC" },
      { serverId: "host-b", label: "Laptop" },
    ],
  });
  const container = mount(props);
  const row = container.querySelector<HTMLElement>('[data-testid="library-project-row-dup"]')!;
  if (width < 720) {
    expect(row.textContent?.match(/Main PC/g)).toHaveLength(1);
    expect(row.textContent?.match(/Laptop/g)).toHaveLength(1);
  } else {
    expect(row.textContent).toContain("2 computers");
  }
  expect(row.textContent).toContain("4 workspaces");
  const button = container.querySelector<HTMLElement>(
    '[data-testid="library-project-primary-dup"]',
  )!;
  const box = button.getBoundingClientRect();
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(width);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId("library-project-primary-dup").click();
  expect(props.onOpenProject).toHaveBeenCalledExactlyOnceWith(project);
  expect(project.hosts).toHaveLength(5);
  await page.screenshot({
    path: `../../../../../../../output/v018-fixes-20261012/library/library-${width}-${mode}.png`,
  });
});
it("distinct computer IDs retain identical display names", async () => {
  await page.viewport(390, 900);
  const host = { serverId: "host-a", projectId: "project-a", iconWorkingDir: "/project" };
  const container = mount(
    makeProps({
      isCompact: true,
      projects: [
        makeProject({ hosts: [host, host, { ...host, serverId: "host-b" }], onlineHostCount: 2 }),
      ],
      hostNamesByServerId: new Map([
        ["host-a", "Studio"],
        ["host-b", "Studio"],
      ]),
    }),
  );
  const row = container.querySelector('[data-testid^="library-project-row-"]')!;
  expect(row.textContent?.match(/Studio/g)).toHaveLength(2);
});
