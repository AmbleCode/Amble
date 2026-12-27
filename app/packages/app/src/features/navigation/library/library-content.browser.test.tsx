import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { CoreRegistriesProvider } from "@/core-actions/testing";
import { page } from "vitest/browser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { UnistylesRuntime } from "react-native-unistyles";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Theme } from "@/styles/theme";
import { LibraryContent, type LibraryContentProps } from "./library-content";
import {
  FirstLoadWalkthroughButton,
  createFirstLoadWalkthroughOffer,
} from "@/features/navigation/product-help";
import { LibraryConnectionNotices } from "./library-connection-notice";
import { LibraryProjectMenu } from "./library-project-menu";
import { LibraryNoComputerActions } from "./no-computer-actions";

import type { LibraryProjectView, LibraryWorkspaceView } from "./model";

const appearance = vi.hoisted(() => ({
  mode: null as "light" | "dark" | null,
  compact: false,
  initialConnectionPending: false,
  connectionListeners: new Set<() => void>(),
}));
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
vi.mock("@/features/navigation/branding", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/navigation/branding")>()),
  LYRE_WEBSITE_URL: "https://www.amblecode.com/",
  withReferralCode: (url: string) => url,
}));

// The connection notice reads the host runtime; the browser project supplies the real notice
// chrome and fixes the status/error so a pairing failure is what the capture shows.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [],
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeIsConnected: () => false,
  useHostRuntimeConnectionStatus: vi.fn(() => "offline"),
  useHostRuntimeLastError: vi.fn(() => "OWNER_ADMISSION_DENIED"),
  useHostRuntimeIsInitialConnectionPending: () =>
    React.useSyncExternalStore(
      (listener) => {
        appearance.connectionListeners.add(listener);
        return () => appearance.connectionListeners.delete(listener);
      },
      () => appearance.initialConnectionPending,
      () => appearance.initialConnectionPending,
    ),
  getHostRuntimeStore: () => ({ getClient: () => null }),
  isHostRuntimeConnected: () => false,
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
  Redirect: () => null,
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
vi.mock("@/features/mobile-viewer/client-preview/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/mobile-viewer/client-preview/platform")>()),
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
    name: "lyre",
    projectKind: "git",
    iconWorkingDir: "/tmp/lyre",
    hosts: [{ serverId: "host-a", projectId: "proj-1", iconWorkingDir: "/tmp/lyre" }],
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

function makeWorkspace(overrides: Partial<LibraryWorkspaceView> = {}): LibraryWorkspaceView {
  return {
    key: "host-a:ws-1",
    workspaceId: "ws-1",
    serverId: "host-a",
    name: "main",
    title: null,
    branch: "main",
    statusBucket: "done",
    statusEnteredAt: null,
    lastPromptPreview: null,
    hasRunningScripts: false,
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
    // The query client sits outside the sheet and portal hosts, as in the app, so menus reach it.
    <QueryClientProvider client={queryClient}>
      <CoreRegistriesProvider>
        <LibraryContent {...props} />
      </CoreRegistriesProvider>
    </QueryClientProvider>
  );
}

function mount(props: LibraryContentProps): HTMLDivElement {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(library(props)));
  mounted.push({ root, container });
  return container;
}

// Each test queries the whole page, so no earlier render may stay mounted.
afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.style.zoom = "";
});

function rowBoxes(container: HTMLElement): DOMRect[] {
  return [...container.querySelectorAll<HTMLElement>('[data-testid^="library-project-row-"]')].map(
    (row) => row.getBoundingClientRect(),
  );
}

function setupBoxes(container: HTMLElement): DOMRect[] {
  return [...container.querySelectorAll<HTMLElement>('[data-testid^="library-setup-"]')].map(
    (card) => card.getBoundingClientRect(),
  );
}

it.each([1200, 360])(
  "first-load Library offers one quiet walkthrough button at %spx",
  async (width) => {
    await page.viewport(width, 800);
    let seen: string | null = null;
    const offer = createFirstLoadWalkthroughOffer({
      read: async () => seen,
      markOffered: async () => {
        seen = "1";
      },
    });
    const open = vi.fn();
    const props = makeProps({
      isCompact: width < 500,
      hasHosts: false,
      projects: [],
      totalProjectCount: 0,
      hostFilterHosts: [],
      firstLoadHelp: (
        <FirstLoadWalkthroughButton offer={offer} centered={width < 500} onOpen={open} />
      ),
    });
    const container = mount(props);
    await act(async () => offer.initialize());
    const button = page.getByRole("button", { name: "Need a walkthrough?", exact: true });
    await expect.element(button).toBeVisible();
    expect(open).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="product-walkthrough"]')).toBeNull();
    const bounds = container
      .querySelector('[data-testid="first-load-walkthrough"]')!
      .getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(width);
    if (width < 500) {
      expect(Math.abs((bounds.left + bounds.right) / 2 - width / 2)).toBeLessThan(2);
    } else {
      expect(bounds.left).toBeGreaterThan(width / 2);
      expect(bounds.top).toBeLessThan(80);
    }
    await page.screenshot({
      path: `output/walkthrough-first-load-20261008/library-first-load-${width}.png`,
    });
    await button.click();
    expect(open).toHaveBeenCalledOnce();
    expect(container.querySelector('[data-testid="first-load-walkthrough"]')).toBeNull();
    expect(container.querySelector('[data-testid="library-scroll"]')).not.toBeNull();
  },
);

function distinctRounded(values: readonly number[]): number {
  return new Set(values.map((value) => Math.round(value))).size;
}

/** The project list stays one column: every row shares the same horizontal rails. */
function expectRowsShareOneRail(container: HTMLElement): void {
  const rows = rowBoxes(container);
  expect(rows.length).toBe(4);
  expect(distinctRounded(rows.map((row) => row.left))).toBe(1);
  expect(distinctRounded(rows.map((row) => row.width))).toBe(1);
}

function expectProjectTextColumnsAlign(container: HTMLElement): void {
  for (const column of ["identity", "work"] as const) {
    const cells = [
      ...container.querySelectorAll<HTMLElement>(`[data-testid^="library-project-${column}-"]`),
    ];
    expect(cells.length).toBe(4);
    const lefts = cells.map((cell) => Math.round(cell.getBoundingClientRect().left));
    expect(lefts).toEqual(Array(cells.length).fill(lefts[0]));
  }
}

/** Setup cards stay inside the phone viewport and wrap instead of clipping. */
function expectSetupCardsWrapInside(container: HTMLElement, viewportWidth: number): void {
  const cards = setupBoxes(container);
  expect(cards.length).toBe(3);
  for (const card of cards) {
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(viewportWidth);
  }
  expect(distinctRounded(cards.map((card) => card.top))).toBeGreaterThan(1);
}

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

for (const mode of ["light", "dark"] as const) {
  for (const width of [390, 1280]) {
    it(`groups Projects filters and retains search at ${width}px in ${mode}`, async () => {
      appearance.mode = mode;
      appearance.compact = width < 900;
      await page.viewport(width, 900);
      const props = makeProps({ isCompact: appearance.compact });
      const container = mount(props);
      container.style.width = `${width}px`;
      expect(container.querySelector('[data-testid="library-projects-heading"]')).toBeNull();
      if (!appearance.compact) expect(container.textContent).toContain("Your projects");
      expect(container.querySelector('[data-testid="library-projects"]')).not.toBeNull();
      const input = container.querySelector<HTMLInputElement>('[data-testid="library-search"]')!;
      const field = input.parentElement!;
      const filters = container.querySelector<HTMLElement>('[data-testid="library-filters"]')!;
      await vi.waitFor(() => {
        expect(field.getBoundingClientRect().height).toBe(filters.getBoundingClientRect().height);
      });
      const fieldBox = field.getBoundingClientRect();
      const filterBox = filters.getBoundingClientRect();
      expect(fieldBox.height).toBeGreaterThanOrEqual(32);
      expect(fieldBox.right).toBeLessThanOrEqual(width);
      expect(filterBox.right).toBeLessThanOrEqual(width);
      expect(input.getBoundingClientRect().height).toBeLessThan(fieldBox.height);
      if (!appearance.compact) {
        const description = [...container.querySelectorAll<HTMLElement>("div")].find(
          (element) =>
            element.textContent === "Pick up where you left off, or start something new.",
        )!;
        expect(fieldBox.top).toBeGreaterThan(description.getBoundingClientRect().bottom);
        expect(fieldBox.top).toBe(filterBox.top);
        for (const button of filters.querySelectorAll<HTMLElement>('[role="button"]')) {
          const buttonBox = button.getBoundingClientRect();
          expect(buttonBox.height).toBeLessThan(fieldBox.height);
          expect(buttonBox.top).toBeGreaterThan(filterBox.top);
          expect(buttonBox.bottom).toBeLessThan(filterBox.bottom);
        }
      }
      await page.getByTestId("library-search").fill("Harbor");
      expect(props.onQueryChange).toHaveBeenLastCalledWith("Harbor");
      expect(input.value).toBe("Harbor");
      expect(field.getBoundingClientRect().height).toBe(fieldBox.height);
      props.query = "Harbor";
      for (const value of ["recent", "running", "all"] as const) {
        await page.getByTestId(`library-filter-${value}`).click();
        expect(props.onFilterChange).toHaveBeenLastCalledWith(value);
        props.filter = value;
        await act(async () => mounted.at(-1)!.root.render(library(props)));
        expect(
          container
            .querySelector(`[data-testid="library-filter-${value}"]`)
            ?.getAttribute("aria-selected"),
        ).toBe("true");
        expect(filters.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
        expect(input.value).toBe("Harbor");
        expect(filters.getBoundingClientRect().height).toBe(filterBox.height);
      }
      await page.screenshot({
        path: `../../../../../../../output/projects-filter-grouped-20261022/${mode}-${width}.png`,
        element: document.body,
      });
    });
  }
}

describe("first launch without a setup guide", () => {
  for (const mode of ["light", "dark"] as const) {
    for (const width of [320, 390, 1024]) {
      it(`${mode} ${width}px Library has a reachable primary action for each fresh state`, async () => {
        await page.viewport(width, 900);
        UnistylesRuntime.setTheme(mode);
        for (const hasHosts of [false, true]) {
          const props = makeProps({
            isCompact: width < 720,
            hasHosts,
            projects: [],
            totalProjectCount: 0,
            hostFilterHosts: hasHosts ? [{ serverId: "host-a", label: "Studio Mac" }] : [],
            connectedHostCount: hasHosts ? 1 : 0,
            chatComposer: hasHosts ? <textarea data-testid="library-chat-composer" /> : undefined,
            noComputerActions: <LibraryNoComputerActions />,
          });
          const container = mount(props);
          const state = hasHosts ? "projects" : "hosts";
          const action = page.getByTestId(`library-empty-${state}-action`);
          await expect.element(action).toBeVisible();
          if (!hasHosts) {
            expect(container.textContent).toContain("Your browser needs an Amble host");
            expect(container.textContent).toContain("pairing link or QR code");
            expect(action.element().textContent).toBe("Connect to a host");
            await page.screenshot({
              path: `../../../../../../../output/browser-host-first-open-20261017/${mode}-${width}.png`,
              element: document.body,
            });
          } else {
            expect(container.textContent).not.toContain("Your browser needs an Amble host");
          }
          const box = action.element().getBoundingClientRect();
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.right).toBeLessThanOrEqual(width);
          // The default button of docs/design.md: 44px touch-sized, 32px under a pointer.
          expect(box.height).toBe(width < 720 ? 44 : 32);
          expect(container.querySelector('[data-testid="library-search"]')).toBeNull();
          expect(container.querySelector('[data-testid="library-setup-add-project"]')).toBeNull();
          expect(container.querySelector('[data-testid="library-chat-composer"]') !== null).toBe(
            hasHosts,
          );
          await action.click();
          expect(hasHosts ? props.onCreateProject : props.onAddComputer).toHaveBeenCalledOnce();
          if (!hasHosts) {
            expect(container.querySelector('[data-testid="library-setup"]')).toBeNull();
            expect(container.querySelector('[data-testid="library-local-project"]')).toBeNull();
            await expect.element(page.getByTestId("library-get-desktop")).toBeVisible();
          }
          await page.screenshot({
            path: `../../../../../../../output/setup-computer-link-20261009/ui/download-library-${state}-${mode}-${width}.png`,
            element: container,
          });
          act(() => mounted.pop()!.root.unmount());
          container.remove();
        }
      });
    }
  }
});

describe("LibraryContent in a real browser", () => {
  it.each([900, 1024, 1200, 1440])(
    "aligns the status badge and Open on the same row at %ipx",
    async (width) => {
      await page.viewport(width, 700);
      const container = mount(
        makeProps({
          projects: [
            makeProject({
              viewKey: "alignment",
              statusBucket: "done",
              running: false,
              workspaces: [makeWorkspace({ lastPromptPreview: "Review the first screen" })],
            }),
          ],
        }),
      );
      container.style.width = `${width - 280}px`;
      const status = container.querySelector<HTMLElement>(
        '[data-testid="library-project-status-alignment"]',
      )!;
      const cue = container.querySelector<HTMLElement>(
        '[data-testid="library-project-cue-alignment"]',
      )!;
      // A preceding compact capture changes the viewport. RN Web publishes
      // dimensions asynchronously, so retain the same settled alignment bound.
      await expect
        .poll(() => {
          const badgeBox = status.firstElementChild!.getBoundingClientRect();
          const cueBox = cue.getBoundingClientRect();
          return Math.abs((badgeBox.top + badgeBox.bottom - cueBox.top - cueBox.bottom) / 2);
        })
        .toBeLessThanOrEqual(5);
    },
  );

  it("moves the conversation below status without overlapping actions at 1024", async () => {
    await page.viewport(1024, 700);
    const container = mount(
      makeProps({
        projects: [
          makeProject({
            viewKey: "narrow",
            name: "A project with a long descriptive name",
            runningScripts: true,
            workspaces: [
              makeWorkspace({
                lastPromptPreview: "Continue the long conversation on app navigation",
              }),
            ],
          }),
        ],
      }),
    );
    container.style.width = "740px"; // Approximate the content beside the desktop sidebar.
    // React Native Web publishes viewport changes asynchronously. Measure the
    // settled responsive row instead of the preceding desktop-width render.
    await expect
      .poll(() => {
        const identity = container.querySelector<HTMLElement>(
          '[data-testid="library-project-identity-narrow"]',
        )!;
        const work = container.querySelector<HTMLElement>(
          '[data-testid="library-project-work-narrow"]',
        )!;
        return work.getBoundingClientRect().top >= identity.getBoundingClientRect().bottom;
      })
      .toBe(true);
    const row = container.querySelector<HTMLElement>('[data-testid="library-project-row-narrow"]')!;
    const identity = container.querySelector<HTMLElement>(
      '[data-testid="library-project-identity-narrow"]',
    )!;
    const work = container.querySelector<HTMLElement>(
      '[data-testid="library-project-work-narrow"]',
    )!;
    const status = container.querySelector<HTMLElement>(
      '[data-testid="library-project-status-narrow"]',
    )!;
    const cue = container.querySelector<HTMLElement>('[data-testid="library-project-cue-narrow"]')!;
    // The composed "Shared with you" section measures its own width and settles on a second
    // pass, so the row geometry below is read after the frame that lands it. The thresholds
    // are unchanged; only the settling is waited for.
    await vi.waitFor(() => {
      expect(work.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        identity.getBoundingClientRect().bottom,
      );
    });
    expect(status.getBoundingClientRect().right).toBeLessThanOrEqual(
      cue.getBoundingClientRect().left,
    );
    expect(cue.getBoundingClientRect().right).toBeLessThanOrEqual(
      row.getBoundingClientRect().right,
    );
  });

  it("keeps the distinct computer, workspace count and time above the conversation on a phone", async () => {
    await page.viewport(402, 874);
    const container = mount(
      makeProps({
        isCompact: true,
        hostNamesByServerId: new Map([["host-a", "Robinsons MacBook Air"]]),
        hostFilterHosts: [
          { serverId: "host-a", label: "Robinsons MacBook Air" },
          { serverId: "host-b", label: "Other Mac" },
        ],
        projects: [
          makeProject({
            viewKey: "phone",
            name: "demo-expo-app",
            workspaceCount: 1,
            workspaces: [makeWorkspace({ lastPromptPreview: "Visual QA sample conversation" })],
          }),
          makeProject({
            viewKey: "other-phone",
            hosts: [{ serverId: "host-b", projectId: "proj-2", iconWorkingDir: "/tmp/other" }],
          }),
        ],
        totalProjectCount: 2,
      }),
    );
    const identity = container.querySelector<HTMLElement>(
      '[data-testid="library-project-identity-phone"]',
    )!;
    const context = identity.children[1] as HTMLElement;
    const work = container.querySelector<HTMLElement>(
      '[data-testid="library-project-work-phone"]',
    )!;
    const row = container.querySelector<HTMLElement>('[data-testid="library-project-row-phone"]')!;
    expect(context.textContent).toContain("Robinsons MacBook Air");
    expect(context.getBoundingClientRect().height).toBeGreaterThan(12);
    expect(context.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      work.getBoundingClientRect().top,
    );
    expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(72);
    expect(row.getBoundingClientRect().height).toBeLessThanOrEqual(120);
  });

  it("omits a shared computer and keeps workspace metadata readable before wrapping status", async () => {
    await page.viewport(360, 800);
    const container = mount(
      makeProps({
        isCompact: true,
        hostCard: <div>Studio Mac</div>,
        hostNamesByServerId: new Map([["host-a", "Studio Mac"]]),
        projects: [makeProject({ viewKey: "single-phone", workspaceCount: 123 })],
      }),
    );
    const identity = container.querySelector<HTMLElement>(
      '[data-testid="library-project-identity-single-phone"]',
    )!;
    const status = container.querySelector<HTMLElement>(
      '[data-testid="library-project-status-single-phone"]',
    )!;
    expect(identity.textContent).not.toContain("Studio Mac");
    expect(identity.textContent).toContain("123 workspaces");
    const meta = status.previousElementSibling as HTMLElement;
    expect(meta.getBoundingClientRect().width).toBeGreaterThan(65);
    expect(status.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      meta.getBoundingClientRect().left,
    );
  });

  it("renders one compact project list, the setup shortcuts and community at desktop width", async () => {
    await page.viewport(1280, 900);
    const container = mount(
      makeProps({
        hostNamesByServerId: new Map([["host-a", "Studio Mac"]]),
        projects: [
          makeProject({
            viewKey: "p-1",
            name: "Harbor",
            workspaceCount: 2,
            workspaces: [
              makeWorkspace({
                lastPromptPreview: "Polish the app navigation",
                statusEnteredAt: new Date("2026-09-22T10:00:00.000Z"),
              }),
              makeWorkspace({ key: "host-a:ws-2", workspaceId: "ws-2", name: "docs" }),
            ],
          }),
          makeProject({
            viewKey: "p-2",
            name: "ConciergePlanner",
            workspaceCount: 1,
            runningScripts: true,
            running: true,
            workspaces: [makeWorkspace({ lastPromptPreview: "Calendar integration" })],
          }),
          makeProject({
            viewKey: "p-3",
            name: "AmbleCode",
            onlineHostCount: 0,
            workspaceCount: 2,
            statusBucket: "running",
            running: true,
          }),
          makeProject({ viewKey: "p-4", name: "Fieldnote", workspaceCount: 1 }),
        ],
      }),
    );
    expect(container.querySelector('[data-testid="library-screen"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="library-projects"]')).not.toBeNull();
    expect(container.textContent).toContain("Your projects");
    expect(container.textContent).not.toContain("Start something new");
    expect(container.textContent).toContain("Scripts running");
    expect(container.textContent).toContain("Unavailable");
    expect(container.querySelector('[data-testid="library-resume"]')).toBeNull();
    expect(container.textContent).not.toContain("Continue working");

    await vi.waitFor(() => expectRowsShareOneRail(container));
    expectProjectTextColumnsAlign(container);
    // The four setup shortcuts share one row at desktop width.
    const setup = setupBoxes(container);
    expect(setup.length).toBe(3);
    expect(container.querySelector('[data-testid="library-continue-conversation"]')).toBeNull();
    expect(distinctRounded(setup.map((card) => card.top))).toBe(1);
    await page.screenshot({
      path: "../../../../../../../output/ui-library-redesign-20260922/library-desktop-1280.png",
      element: document.body,
    });
  });

  it("keeps a real connection notice above the list when one is composed", async () => {
    await page.viewport(1280, 900);
    const container = mount(
      makeProps({
        attentionHostCount: 1,
        connectionNotices: (
          <LibraryConnectionNotices
            hosts={[{ serverId: "host-b", label: "WORKSTN-7K2Q9D4" }]}
            onRetry={vi.fn()}
            onReview={vi.fn()}
            onOpenDetails={vi.fn()}
          />
        ),
      }),
    );
    expect(container.textContent).toContain("WORKSTN-7K2Q9D4 needs attention");
    expect(container.textContent).toContain("The computer refused this connection");
    expect(container.textContent).toContain("Projects on this computer are unavailable");
    expect(container.textContent).toContain("1 needs attention");
    // A pairing failure offers the connection review and details, not a retry claim.
    expect(
      container.querySelector('[data-testid="library-connection-review-host-b"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="library-connection-details-host-b"]'),
    ).not.toBeNull();
    expect(container.querySelector('[data-testid="library-connection-retry-host-b"]')).toBeNull();
    await page.screenshot({
      path: "../../../../../../../output/ui-library-redesign-20260922/library-connection-notice-1280.png",
      element: document.body,
    });
  });

  it.each([
    [320, "dark"],
    [1280, "light"],
  ] as const)(
    "keeps startup quiet and retains the Library when recovery appears at %ipx",
    async (width, mode) => {
      await page.viewport(width, 900);
      UnistylesRuntime.setTheme(mode);
      appearance.compact = width < 600;
      appearance.initialConnectionPending = true;
      const props = makeProps({
        isCompact: appearance.compact,
        query: "keep this search",
        projects: [makeProject({ viewKey: "p-1" })],
        connectedHostCount: 0,
        connectionNotices: (
          <LibraryConnectionNotices
            hosts={[{ serverId: "host-b", label: "Studio computer with a long name" }]}
            onRetry={vi.fn()}
            onReview={vi.fn()}
            onOpenDetails={vi.fn()}
          />
        ),
      });
      const container = mount(props);
      const originalRow = container.querySelector('[data-testid="library-project-row-p-1"]');
      expect(originalRow).not.toBeNull();
      expect(
        container.querySelector('[data-testid="library-connection-notice-host-b"]'),
      ).toBeNull();
      expect(container.textContent).not.toContain("needs attention");
      await page.screenshot({
        path: `../../../../../../../output/startup-connection-warnings-20261013/library-initial-${width}.png`,
        element: document.body,
      });
      act(() => {
        appearance.initialConnectionPending = false;
        for (const listener of appearance.connectionListeners) listener();
        mounted[mounted.length - 1]!.root.render(library({ ...props, attentionHostCount: 1 }));
      });
      expect(
        container.querySelector('[data-testid="library-connection-notice-host-b"]'),
      ).not.toBeNull();
      expect(container.querySelector('[data-testid="library-project-row-p-1"]')).toBe(originalRow);
      expect(container.querySelector<HTMLInputElement>("input")!.value).toBe("keep this search");
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      const notice = container
        .querySelector<HTMLElement>('[data-testid="library-connection-notice-host-b"]')!
        .getBoundingClientRect();
      const actions = container.querySelectorAll<HTMLElement>(
        '[data-testid="library-connection-notice-host-b"] [role="button"]',
      );
      // Wake, Review and Details, all inside the notice.
      expect([...actions].map((action) => action.getAttribute("data-testid"))).toEqual([
        "library-connection-wake-host-b",
        "library-connection-review-host-b",
        "library-connection-details-host-b",
      ]);
      for (const action of actions) {
        const bounds = action.getBoundingClientRect();
        expect(bounds.right).toBeLessThanOrEqual(notice.right);
        expect(bounds.bottom).toBeLessThanOrEqual(notice.bottom);
      }
      await page.screenshot({
        path: `../../../../../../../output/startup-connection-warnings-20261013/library-recovery-${width}.png`,
        element: document.body,
      });
    },
  );

  it("stacks row information and wraps the setup shortcuts at phone width", async () => {
    await page.viewport(390, 850);
    const props = makeProps({
      isCompact: true,
      renderProjectActions: (project) => <LibraryProjectMenu project={project} />,
      hostCard: <div data-testid="host-card" />,
      hostNamesByServerId: new Map([["host-a", "Studio Mac"]]),
      projects: [
        makeProject({
          viewKey: "p-1",
          name: "A project with a deliberately long name that must not clip",
          workspaceCount: 2,
          workspaces: [
            makeWorkspace({
              lastPromptPreview: "Polish the app navigation and keep every row readable",
              statusEnteredAt: new Date("2026-09-22T10:00:00.000Z"),
            }),
          ],
        }),
        makeProject({ viewKey: "p-2", name: "Studio" }),
      ],
    });
    const container = mount(props);
    expect(container.querySelector('[data-testid="host-card"]')).not.toBeNull();
    expect(container.querySelector("input")?.getAttribute("placeholder")).toBe("Find a project…");
    expect(container.querySelectorAll('[data-testid^="library-project-"]').length).toBeGreaterThan(
      2,
    );
    await vi.waitFor(() => expectSetupCardsWrapInside(container, 390));
    // A setup card grows to hold its description; the text never leaves the card box.
    const cardNodes = [
      ...container.querySelectorAll<HTMLElement>('[data-testid^="library-setup-"]'),
    ];
    for (const card of cardNodes) {
      const text = card.lastElementChild as HTMLElement | null;
      expect(text).not.toBeNull();
      expect(text!.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        card.getBoundingClientRect().bottom + 1,
      );
    }
    // The row itself is the primary action; the kebab is the only trailing control.
    const primaryAction = [...container.querySelectorAll<HTMLElement>("[data-testid]")].find(
      (node) => node.getAttribute("data-testid") === "library-project-primary-p-1",
    );
    expect(primaryAction).not.toBeUndefined();
    const row = container.querySelector<HTMLElement>('[data-testid="library-project-row-p-1"]')!;
    expect(row.querySelector('[data-testid="library-project-cue-p-1"]')).toBeNull();
    const identity = row.querySelector<HTMLElement>(
      '[data-testid="library-project-identity-p-1"]',
    )!;
    const menu = row.querySelector<HTMLElement>('[data-testid="library-project-menu-p-1"]')!;
    expect(menu).not.toBeNull();
    const actionBox = primaryAction!.getBoundingClientRect();
    const menuBox = menu.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    expect(actionBox.right).toBeLessThanOrEqual(menuBox.left);
    expect(menuBox.right).toBeLessThanOrEqual(rowBox.right);
    expect(actionBox.right).toBeLessThanOrEqual(rowBox.right);
    expect(identity.getBoundingClientRect().bottom).toBeLessThanOrEqual(actionBox.bottom);
    await page.screenshot({
      path: "../../../../../../../output/ui-library-redesign-20260922/library-compact-390.png",
      element: document.body,
    });

    for (const [width, zoom] of [
      [320, "1"],
      [390, "1.5"],
    ] as const) {
      await page.viewport(width, 850);
      document.body.style.zoom = zoom;
      const currentRow = row.getBoundingClientRect();
      const currentAction = primaryAction!.getBoundingClientRect();
      const currentMenu = menu.getBoundingClientRect();
      const currentIdentity = identity.getBoundingClientRect();
      expect(currentAction.right).toBeLessThanOrEqual(currentMenu.left);
      expect(currentMenu.right).toBeLessThanOrEqual(currentRow.right);
      expect(currentIdentity.bottom).toBeLessThanOrEqual(currentAction.bottom);
      expect(
        primaryAction!.contains(
          document.elementFromPoint(
            currentAction.x + currentAction.width / 2,
            currentAction.y + currentAction.height / 2,
          ),
        ),
      ).toBe(true);
      expect(
        menu.contains(
          document.elementFromPoint(
            currentMenu.x + currentMenu.width / 2,
            currentMenu.y + currentMenu.height / 2,
          ),
        ),
      ).toBe(true);
    }
    document.body.style.zoom = "";
    act(() => primaryAction!.click());
    expect(props.onOpenProject).toHaveBeenCalledOnce();
    await act(async () => menu.click());
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="library-project-menu-pin-p-1"]')).not.toBeNull(),
    );
  });

  it("renders the distinct empty states", () => {
    const noHosts = mount(makeProps({ hasHosts: false }));
    expect(noHosts.querySelector('[data-testid="library-empty-hosts"]')).not.toBeNull();
    act(() => mounted[mounted.length - 1]!.root.unmount());

    const noProjects = mount(makeProps({ projects: [], totalProjectCount: 0 }));
    expect(noProjects.querySelector('[data-testid="library-empty-projects"]')).not.toBeNull();
    act(() => mounted[mounted.length - 1]!.root.unmount());

    const noMatch = mount(makeProps({ projects: [], totalProjectCount: 3 }));
    expect(noMatch.querySelector('[data-testid="library-empty-match"]')).not.toBeNull();
  });

  it("keeps cached projects scrollable while another computer loads", async () => {
    await page.viewport(390, 844);
    const props = makeProps({
      isCompact: true,
      hostCard: <div>Studio Mac</div>,
      projects: Array.from({ length: 12 }, (_, index) =>
        makeProject({ viewKey: `phone-scroll-${index}`, name: `Project ${index + 1}` }),
      ),
      totalProjectCount: 12,
    });
    const container = mount(props);
    container.style.cssText = "display: flex; flex-direction: column; width: 390px; height: 844px";
    const scroll = container.querySelector<HTMLElement>('[data-testid="library-scroll"]')!;
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    scroll.scrollTop = 300;
    act(() => mounted[mounted.length - 1]!.root.render(library({ ...props, isLoading: true })));
    expect(scroll.scrollTop).toBe(300);
    expect(container.querySelector('[data-testid="library-projects"]')).not.toBeNull();
    scroll.scrollTop = scroll.scrollHeight;
    expect(scroll.scrollTop).toBeGreaterThan(0);
    await page.screenshot({
      path: "../../../../../../../output/ui-library-redesign-20260922/library-partial-loading-390.png",
      element: document.body,
    });
  });

  it("composes the shared-with-you section between the project list and the setup rows", async () => {
    await page.viewport(1024, 900);
    const container = mount(makeProps());
    await vi.waitFor(() =>
      expect(container.querySelector('[data-testid="shared-with-you"]')?.textContent).toContain(
        "Stockroom",
      ),
    );
    const list = container.querySelector('[data-testid="library-projects"]')!;
    const section = container.querySelector('[data-testid="shared-with-you"]')!;
    const setup = container.querySelector('[data-testid="library-setup"]')!;
    expect(list.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(section.compareDocumentPosition(setup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The section opens through the app-only viewer route; it is not a project row.
    expect(section.querySelector('[data-testid="library-project-row-"]')).toBeNull();
    await page.screenshot({
      path: "../../../../../../../output/viewer-app-home-20260929/shared-with-you-library-screen-1024px.png",
      element: document.body,
    });
  });
});

// The explicit compact-breakpoint/theme fixture is independent of the existing
// default-theme desktop geometry selection above.
describe("compact status localization audit", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`audit compact failed Library label remains translated in ${mode}`, async () => {
      appearance.mode = mode;
      appearance.compact = true;
      await page.viewport(391, 801);
      const container = mount(
        makeProps({
          isCompact: true,
          projects: [
            makeProject({
              viewKey: "audit-failed",
              statusBucket: "failed",
              running: false,
              failed: true,
              failedCount: 2,
            }),
          ],
        }),
      );
      const badge = container.querySelector<HTMLElement>(
        '[data-testid="library-project-status-audit-failed"]',
      )!;
      expect(badge.textContent).toContain("Failed");
      expect(badge.textContent).toContain("2");
      expect(badge.textContent).not.toContain("library.status.");
      await page.screenshot({
        path: `../../../../../../../output/guided-ui-receiving-20261011/library-failed-${mode}-391.png`,
        element: document.body,
      });
    });
  }
});

const RETAINED_EDITOR_STYLE = { flex: 1, minHeight: 0 };

describe("retained Library fullscreen composer", () => {
  for (const [mode, width] of [
    ["light", 390],
    ["dark", 1100],
  ] as const) {
    it(`keeps the draft mounted while expanding and returning at ${width}px ${mode}`, async () => {
      appearance.mode = mode;
      appearance.compact = width < 900;
      await page.viewport(width, 844);
      const props = makeProps({
        isCompact: width < 900,
        projects: [],
        totalProjectCount: 0,
        chatComposer: (
          <textarea data-testid="retained-library-draft" style={RETAINED_EDITOR_STYLE} />
        ),
      });
      const container = mount(props);
      container.style.cssText = `display:flex;flex-direction:column;width:${width}px;height:844px`;
      const editor = container.querySelector<HTMLTextAreaElement>(
        '[data-testid="retained-library-draft"]',
      )!;
      editor.value = "Keep this unsent draft";
      const root = mounted[mounted.length - 1]!.root;
      act(() => root.render(library({ ...props, chatComposerFullscreen: true })));
      await vi.waitFor(() => expect(editor.getBoundingClientRect().height).toBeGreaterThan(700));
      expect(container.querySelector('[data-testid="retained-library-draft"]')).toBe(editor);
      expect(editor.value).toBe("Keep this unsent draft");
      expect(
        container
          .querySelector<HTMLElement>('[data-testid="library-empty-projects"]')!
          .getBoundingClientRect().height,
      ).toBe(0);
      await page.screenshot({
        path: `../../../../../../../output/paseo-intake-20261015/library-fullscreen-${mode}-${width}.png`,
        element: document.body,
      });
      act(() => root.render(library(props)));
      expect(container.querySelector('[data-testid="retained-library-draft"]')).toBe(editor);
      expect(editor.value).toBe("Keep this unsent draft");
      expect(
        container
          .querySelector<HTMLElement>('[data-testid="library-empty-projects"]')!
          .getBoundingClientRect().height,
      ).toBeGreaterThan(0);
    });
  }
});
