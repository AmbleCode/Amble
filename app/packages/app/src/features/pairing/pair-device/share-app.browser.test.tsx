import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Text, View } from "react-native";
import { beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import { page, userEvent } from "vitest/browser";
import { ShareAppSheet, ShareAppButton, ShareAppDropdownItem, useShareAppSheet } from "./share-app";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// The global native-icon stub is empty; render the matching web glyphs for appearance checks.
vi.mock("lucide-react-native", async () => await import("lucide-react"));

const fixture = vi.hoisted(() => ({
  mode: "light",
  compact: false,
  enlargedFallback: false,
  shareAllowed: true,
  hostState: vi.fn(),
  viewerApps: vi.fn(),
  selectViewerApp: vi.fn(),
  openPreview: vi.fn(),
  approve: vi.fn(),
  revoke: vi.fn(),
  getItems: vi.fn(),
  streamSources: vi.fn(),
  inventory: false,
  mobileCapture: false,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("@/constants/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/constants/platform")>();
  return { ...actual, getIsElectron: () => !fixture.mobileCapture && actual.getIsElectron() };
});
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => ({ clientPreview: fixture }),
  isElectronRuntime: () => true,
  isElectronRuntimeMac: () => true,
}));
vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  PHONE_PROJECT_PREVIEW_V1_MESSAGE: "",
  PHONE_SHARED_APP_V1_MESSAGE: "",
  SimulatorView: () => null,
  canCapturePreviewViewport: () => null,
  capturePreviewViewport: () => null,
  closeActivePreview: () => null,
  connectSimulatorBridge: () => null,
  getNativeSimulatorBridge: () => null,
  getPreviewDiagnostics: () => null,
  openRemotePreview: () => null,
  parseClientPreviewInvitation: () => null,
  phonePreviewV1Unavailable: () => null,
  presentWorkspacePreview: () => null,
  previewEnrollmentDiagnostic: () => null,
  subscribePreviewDiagnostics: () => null,
  subscribePreviewQuickAccessActions: () => null,
  subscribePreviewWorkspaceRequests: () => null,
  updatePreviewQuickAccess: () => null,
  usePairLinkIntake: () => ({}),
  createRemotePreviewSharing: (
    await import("@/features/mobile-viewer/client-preview/owner-sharing")
  ).createRemotePreviewSharing,
  getClientPreviewBridge: () => fixture,
  clientPreviewInvitationLink: () => "",
}));
vi.mock("@/features/app-development/app-preview/viewing/index", () => ({
  openStudioPreview: fixture.openPreview,
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => false,
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
  useLocalDaemonServerId: () => "local",
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => (fixture.inventory ? inventoryClient : null),
  useHostRuntimeIsConnected: () => true,
}));
const inventoryClient = {
  getPreviewSharedContent: fixture.getItems,
  getPreviewAccessState: fixture.hostState,
  approvePreviewAccess: fixture.approve,
};
vi.mock("@/stores/session-store-hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store-hooks")>()),
  useWorkspaceFields: () => null,
  useWorkspace: () => null,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (select: (state: unknown) => unknown) => {
    // The workspace has an app: Share app renders only for one the host reports.
    const workspaces = new Map([
      ["ws-1", { name: "bookshelf-app", scripts: [{ scriptName: "web", type: "service" }] }],
    ]);
    return select({
      sessions: {
        local: {
          workspaces,
          serverInfo: {
            permissions: fixture.inventory ? ["access.manage"] : undefined,
            features: { shareAppAllowed: fixture.shareAllowed, sharedContent: fixture.inventory },
          },
        },
        remote: {
          workspaces,
          serverInfo: {
            permissions: ["workspace.write"],
            features: { viewerAppSelection: true, previewAccessManagement: true },
          },
        },
      },
    });
  },
}));
vi.mock("@/features/pairing/invitation-link/relay-link", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/pairing/invitation-link/relay-link")>()),
  shareableInvitationLink: () =>
    fixture.inventory ? "https://app.amblecode.com/join#invite=example" : "",
}));
vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
  useNavigation: () => ({
    addListener: () => () => undefined,
    setOptions: () => undefined,
    isFocused: () => true,
    goBack: () => undefined,
    navigate: () => undefined,
    dispatch: () => undefined,
    canGoBack: () => false,
    getState: () => undefined,
  }),
  usePathname: () => "/",
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    back: () => undefined,
    navigate: () => undefined,
    setParams: () => undefined,
    canGoBack: () => false,
  }),
  router: { push: () => undefined },
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: async () => undefined }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
vi.mock("./invitation-qr", () => ({ PairingLinkQr: () => null }));
vi.mock("react-native-safe-area-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-safe-area-context")>()),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return fixture.enlargedFallback
      ? {
          ...theme,
          fontSize: Object.fromEntries(
            Object.entries(theme.fontSize).map(([key, value]) => [key, value * 1.35]),
          ) as typeof theme.fontSize,
          fontFamily: { ...theme.fontFamily, ui: "Arial, sans-serif" },
        }
      : theme;
  };
  return {
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (
        styles:
          | ((theme: typeof darkTheme | typeof lightTheme) => Record<string, unknown>)
          | Record<string, unknown>,
      ) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(current())[key] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const noop = () => {};
const target = { workspaceId: "ws-1", scriptName: "web", title: "AmbleCode" };
const loadingState = { status: "loading" } as const;
const readyState = { status: "ready", target } as const;
const projects = [
  { projectId: "ws-1", title: "Storefront" },
  { projectId: "other", title: "Ledger" },
];
const _readyProjects = { status: "ready", projects } as const;
const buttonHarnessStyle = { alignItems: "flex-start" } as const;

function ShareButtonHarness({ serverId = "local" }: { serverId?: string }) {
  const height = window.innerHeight;
  const rootStyle = React.useMemo(() => ({ height }), [height]);
  return (
    <GestureHandlerRootView style={rootStyle}>
      <BottomSheetModalProvider>
        <View style={buttonHarnessStyle}>
          <ShareAppButton serverId={serverId} workspaceId="ws-1" label="Share app" />
        </View>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

beforeEach(() => {
  fixture.shareAllowed = true;
  fixture.inventory = false;
  fixture.mobileCapture = false;
  fixture.streamSources.mockResolvedValue([]);
});

test.each([320, 1200])("Share app is absent without permission at %ipx", async (width) => {
  await page.viewport(width, 900);
  fixture.compact = width < 500;
  fixture.approve.mockReset();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    for (const mode of ["light", "dark"]) {
      fixture.mode = mode;
      for (const serverId of ["local", "remote"]) {
        fixture.shareAllowed = false;
        await act(async () => root.render(<ShareButtonHarness serverId={serverId} />));
        expect(container.querySelector('[data-testid="workspace-share-app-button"]')).toBeNull();
        expect(container.textContent).not.toContain("Share app");
      }
    }
    expect(fixture.approve).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

function ShareMoreHarness() {
  const share = useShareAppSheet({ serverId: "local", workspaceId: "ws-1" });
  const rootStyle = React.useMemo(() => ({ height: window.innerHeight }), []);
  const pages = React.useMemo(
    () => [{ id: "share-app", title: "Share app", content: share.menu, hoverIntent: false }],
    [share.menu],
  );
  return (
    <GestureHandlerRootView style={rootStyle}>
      <BottomSheetModalProvider>
        <DropdownMenu compactMode="sheet">
          <DropdownMenuTrigger accessibilityRole="button" accessibilityLabel="More">
            <Text>More</Text>
          </DropdownMenuTrigger>
          <DropdownMenuContent width={260} pages={pages} scrollable sheetTitle="Workspace actions">
            <ShareAppDropdownItem label="Share app" />
          </DropdownMenuContent>
        </DropdownMenu>
        {share.sheet}
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

function ShareRefusalHarness({ sharedContent = false }: { sharedContent?: boolean }) {
  const share = useShareAppSheet({
    serverId: "local",
    workspaceId: "ws-1",
    hostName: "Studio computer",
    sharedContent,
  });
  const rootStyle = React.useMemo(() => ({ height: window.innerHeight }), []);
  return (
    <GestureHandlerRootView style={rootStyle}>
      <BottomSheetModalProvider>
        <button type="button" onClick={share.openSheet}>
          Open share
        </button>
        {share.sheet}
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

async function captureSharingState(frame: string) {
  await expect
    .poll(
      () =>
        document.getAnimations().filter((animation) => animation.playState === "running").length,
    )
    .toBe(0);
  await page.screenshot({ path: `../../../../.vitest-screenshots/shared-content-${frame}.png` });
}

test.each([
  { width: 1440, mode: "dark", slug: "desktop-dark" },
  { width: 1440, mode: "light", slug: "desktop-light" },
  { width: 390, mode: "dark", slug: "phone" },
])(
  "Shared Content lists items and keeps unavailable grants at $slug",
  async ({ width, mode, slug }) => {
    await i18n.changeLanguage("en");
    await page.viewport(width, 900);
    fixture.mode = mode;
    fixture.compact = width < 500;
    fixture.inventory = true;
    fixture.mobileCapture = fixture.compact;
    const live = { ...target, title: "Bookshelf" };
    const video = {
      workspaceId: "ws-1",
      scriptName: "opaque-video-key",
      addonId: "video-editor",
      title: "Bookshelf walkthrough",
      kind: "video",
      bytes: 3300,
      durationSeconds: 102,
    };
    fixture.hostState.mockResolvedValue({
      targets: [
        live,
        { ...live, scriptName: "published", title: "Bookshelf 1.4.0", publishedBuild: true },
      ],
      devices: [
        { ...live, id: "app-device", label: "Sam’s Mac" },
        { ...video, id: "video-device", label: "Alex’s iPad" },
        {
          workspaceId: "ws-1",
          scriptName: "opaque-missing-key",
          id: "missing-device",
          label: "Casey’s phone",
        },
      ],
      remotePreview: true,
    });
    fixture.viewerApps.mockResolvedValue({ selections: [live] });
    fixture.getItems.mockReset().mockResolvedValue([video]);
    fixture.streamSources.mockResolvedValue([
      { id: "bookshelf-stream", displayLabel: "Bookshelf window" },
    ]);
    fixture.approve.mockReset().mockResolvedValue({ code: "test-invitation", offer: {} });
    fixture.revoke.mockReset().mockResolvedValue(undefined);
    const container = document.createElement("div");
    container.style.background = mode === "dark" ? "#141618" : "#fafafa";
    document.body.append(container);
    const root = createRoot(container);
    try {
      // Capture the existing production sheet before switching to the same workspace inventory.
      await act(async () => root.render(<ShareRefusalHarness key="before" />));
      await page.getByRole("button", { name: "Open share" }).click();
      await expect.element(page.getByTestId("workspace-share-app-label")).toBeVisible();
      await captureSharingState(`before-${slug}`);
      await act(async () => root.render(<ShareRefusalHarness key="after" sharedContent />));
      await page.getByRole("button", { name: "Open share" }).click();
      const sheet = page.getByTestId("workspace-share-app-sheet");
      const videoRow = sheet.getByRole("button", { name: "Bookshelf walkthrough", exact: true });
      await expect.element(videoRow).toBeVisible();
      await expect
        .element(sheet.getByRole("button", { name: "Bookshelf 1.4.0", exact: true }))
        .toBeVisible();
      await expect.element(sheet.getByTestId("shared-content-unavailable")).toBeVisible();
      expect(sheet.element().textContent).not.toContain("opaque-");
      expect(fixture.approve).not.toHaveBeenCalled();
      if (slug === "desktop-dark") {
        await videoRow.click();
        await expect.element(sheet.getByText("Alex’s iPad", { exact: true })).toBeVisible();
        await sheet.getByTestId("workspace-share-app-label").fill("Maya");
        await sheet.getByTestId("workspace-share-app-create").click();
        await expect.element(sheet.getByTestId("workspace-share-app-copy")).toBeVisible();
        expect(fixture.approve).toHaveBeenCalledWith({
          workspaceId: "ws-1",
          scriptName: video.scriptName,
          label: "Maya",
        });
      } else if (slug === "desktop-light") {
        await sheet.getByTestId("workspace-share-app-label").fill("Jordan’s laptop");
      }
      await captureSharingState(`after-${slug}`);
      await sheet.getByTestId("shared-content-unavailable").click();
      await expect.element(sheet.getByText("Casey’s phone", { exact: true })).toBeVisible();
      await expect
        .element(sheet.getByText("Invitations unavailable", { exact: true }))
        .toBeVisible();
      await sheet.getByRole("button", { name: "Revoke", exact: true }).click();
      await expect
        .poll(() => fixture.revoke.mock.calls)
        .toEqual([[{ deviceId: "missing-device" }]]);
      await expect.element(sheet.getByTestId("shared-content-unavailable")).not.toBeInTheDocument();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([
  { width: 320, mode: "dark" },
  { width: 320, mode: "light" },
  { width: 960, mode: "dark" },
  { width: 960, mode: "light" },
])(
  "specific app refusal preserves the label and manual retry at $width/$mode",
  async ({ width, mode }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    fixture.compact = width < 500;
    fixture.mode = mode;
    fixture.enlargedFallback = true;
    fixture.hostState.mockResolvedValue({ targets: [target], devices: [] });
    fixture.viewerApps.mockResolvedValue({ selections: [target] });
    fixture.approve.mockReset().mockRejectedValueOnce(new Error("WEB_ACCESS_UNAVAILABLE"));
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<ShareRefusalHarness />));
      await page.getByRole("button", { name: "Open share", exact: true }).click();
      const label = page.getByTestId("workspace-share-app-label");
      await label.fill("Alex");
      const create = page.getByTestId("workspace-share-app-create");
      await create.click();
      await expect
        .element(page.getByTestId("workspace-share-app-status"))
        .toHaveTextContent("Web Access is off");
      await expect
        .element(page.getByTestId("workspace-share-app-status"))
        .toHaveTextContent("no invitation was created");
      await expect.element(label).toHaveValue("Alex");
      await expect.element(create).toBeEnabled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      expect(fixture.approve).toHaveBeenCalledOnce();
      await expect
        .poll(
          () =>
            document.getAnimations().filter((animation) => animation.playState === "running")
              .length,
        )
        .toBe(0);
      await page.screenshot({
        path: `../../../../../../../output/v019-release/fixes/share-message/refused-${width}-${mode}.png`,
      });
      fixture.approve.mockResolvedValueOnce({ code: "test-invitation", offer: {} });
      await create.click();
      await expect.poll(() => fixture.approve.mock.calls.length).toBe(2);
    } finally {
      fixture.enlargedFallback = false;
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([1440, 360])(
  "Share app opens the invitation form from the dropdown and supported More presentation at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    fixture.compact = width < 500;
    fixture.hostState.mockResolvedValue({ targets: [target], devices: [] });
    fixture.viewerApps.mockResolvedValue({ selections: [target] });
    fixture.approve.mockReset();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const mode of ["light", "dark"]) {
        fixture.mode = mode;
        // The browser runner replaces the native bottom-sheet presenter with null.
        // Verify the real compact web dropdown; More's native sheet composition
        // remains covered by header units and requires installed-device acceptance.
        for (const surface of width < 500 ? ["button"] : ["button", "more"]) {
          await act(async () =>
            root.render(
              surface === "button" ? (
                <ShareButtonHarness key={`${mode}-${surface}`} />
              ) : (
                <ShareMoreHarness key={`${mode}-${surface}`} />
              ),
            ),
          );
          if (surface === "button") {
            await page.getByTestId("workspace-share-app-button").click();
          } else {
            await page.getByRole("button", { name: "More", exact: true }).click();
            await page.getByTestId("workspace-header-share-app").click();
          }
          const action = page.getByTestId("viewer-app-invite");
          await expect.element(action).toBeVisible();
          await expect.element(action).toHaveTextContent("Share app…");
          await expect.element(action).toHaveTextContent("Create an invitation for someone.");
          expect(action.element().querySelector("svg")).not.toBeNull();
          expect(fixture.approve).not.toHaveBeenCalled();
          await expect
            .poll(() => {
              const surfaceElement = action
                .element()
                .closest<HTMLElement>('[data-menu-surface="true"]')!;
              for (
                let ancestor: HTMLElement | null = surfaceElement;
                ancestor;
                ancestor = ancestor.parentElement
              ) {
                if (window.getComputedStyle(ancestor).opacity !== "1") return false;
                if (ancestor.getAnimations().some((animation) => animation.playState === "running"))
                  return false;
              }
              return true;
            })
            .toBe(true);
          await page.screenshot({
            path: `../../../../.vitest-screenshots/share-app-dropdown-${surface}-${mode}-${width}.png`,
          });
          await action.click();
          await expect.element(page.getByTestId("workspace-share-app-create")).toBeVisible();
          await expect.element(page.getByTestId("workspace-share-app-label")).toBeVisible();
          await expect
            .element(page.getByTestId("workspace-share-app-target"))
            .toHaveTextContent(target.title);
          expect(fixture.approve).not.toHaveBeenCalled();
          await expect.element(action).not.toBeInTheDocument();
          await page.getByTestId("workspace-share-app-cancel").click();
        }
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

async function expectPreviewActionInsideMenu() {
  await expect
    .poll(() => {
      const action = page
        .getByRole("menuitem", { name: "Preview selected app", exact: true })
        .element();
      const menu = action.closest<HTMLElement>('[data-menu-surface="true"]')!;
      const actionRect = action.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      return (
        actionRect.top >= menuRect.top &&
        actionRect.bottom <= menuRect.bottom &&
        menuRect.top >= 0 &&
        menuRect.bottom <= window.innerHeight &&
        menuRect.left >= 0 &&
        menuRect.right <= window.innerWidth
      );
    })
    .toBe(true);
}

test.each([1440, 320])(
  "selecting and previewing a built app stays readable at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1100);
    fixture.compact = width < 500;
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const build = {
      workspaceId: "ws-1",
      scriptName: "amble-local-publish:notes",
      title: "Field notes for the international research and operations team",
      publishedBuild: true as const,
      buildVersion: { appId: "notes" },
    };
    const saved = {
      ...build,
      scriptName: `${build.scriptName}@retained-release`,
      buildVersion: {
        appId: "notes",
        releaseId: "retained-release",
        createdAt: "2026-10-03T10:00:00.000Z",
      },
    };
    const create = vi.fn();
    fixture.hostState.mockResolvedValue({
      targets: [target, build, saved, { ...target, scriptName: "mobile-web", title: "mobile-web" }],
      devices: [],
    });
    fixture.viewerApps.mockResolvedValue({ selections: [] });
    fixture.selectViewerApp.mockResolvedValue({ changed: true, viewers: 2 });
    fixture.openPreview.mockReset().mockResolvedValue(undefined);
    try {
      for (const mode of ["light", "dark"]) {
        fixture.mode = mode;
        await act(async () => root.render(<ShareButtonHarness key={mode} />));
        await page.getByTestId("workspace-share-app-button").click();
        const choice = page.getByRole("menuitem", {
          name: new RegExp(`${build.title}.*Always use latest`),
        });
        await expect.element(page.getByText("Development preview", { exact: true })).toBeVisible();
        await expect
          .element(page.getByRole("menuitem", { name: /Saved build retained/ }))
          .toBeVisible();
        const builtHeading = page.getByText("Built apps", { exact: true }).element();
        const devHeading = page.getByText("Development preview", { exact: true }).element();
        expect(
          builtHeading.compareDocumentPosition(devHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        await choice.click();
        await expect
          .element(page.getByTestId("viewer-app-choice-status"))
          .toHaveTextContent("Existing viewers");
        await expect.element(choice).toHaveAttribute("aria-checked", "true");
        expect(choice.element().querySelector("svg")).not.toBeNull();
        expect(fixture.selectViewerApp).toHaveBeenCalledWith({
          workspaceId: "ws-1",
          scriptName: build.scriptName,
          expectedScriptName: null,
          includeBuildVersions: true,
        });
        expect(create).not.toHaveBeenCalled();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
        // Locator clicks scroll automatically. Check the complete bottom action before a
        // click can hide a clipped menu behind that behavior.
        await expectPreviewActionInsideMenu();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/viewer-app-choice-${mode}-${width}.png`,
        });
        await page.screenshot({
          element: page
            .getByRole("menuitem", { name: "Preview selected app", exact: true })
            .element()
            .closest<HTMLElement>('[data-menu-surface="true"]')!,
          path: `../../../../.vitest-screenshots/viewer-app-choice-menu-${mode}-${width}.png`,
        });
        await page.getByRole("menuitem", { name: "Preview selected app", exact: true }).click();
        expect(fixture.openPreview).toHaveBeenCalledWith(
          expect.objectContaining({
            remoteTarget: { serverId: "local", workspaceId: "ws-1", scriptName: build.scriptName },
          }),
        );
        fixture.viewerApps.mockResolvedValue({ selections: [build] });
        await page.getByTestId("workspace-share-app-button").click();
        await page.getByRole("menuitem", { name: /Saved build retained/ }).click();
        expect(fixture.selectViewerApp).toHaveBeenLastCalledWith({
          workspaceId: "ws-1",
          scriptName: saved.scriptName,
          expectedScriptName: build.scriptName,
          includeBuildVersions: true,
        });
        fixture.viewerApps.mockResolvedValue({ selections: [] });
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([1440, 320])(
  "searching development scripts selects and previews the exact app at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    fixture.compact = width < 500;
    const build = {
      ...target,
      scriptName: "amble-local-publish:notes",
      title: "Notes build",
      publishedBuild: true,
    };
    const scripts = Array.from({ length: 20 }, (_, index) => ({
      ...target,
      scriptName: `web-${index + 1}`,
      title: index === 16 ? "International reporting service" : `Development service ${index + 1}`,
      available: index !== 19,
    }));
    fixture.hostState.mockResolvedValue({ targets: [build, ...scripts], devices: [] });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const mode of ["light", "dark"]) {
        fixture.mode = mode;
        fixture.viewerApps.mockResolvedValue({ selections: [build] });
        fixture.selectViewerApp.mockReset().mockResolvedValue({ changed: true, viewers: 2 });
        fixture.openPreview.mockReset().mockResolvedValue(undefined);
        await act(async () => root.render(<ShareButtonHarness key={mode} />));
        await page.getByTestId("workspace-share-app-button").click();
        await expect
          .element(page.getByTestId("viewer-app-script-picker"))
          .toHaveTextContent("Choose a script");
        expect(fixture.selectViewerApp).not.toHaveBeenCalled();
        await page.getByTestId("viewer-app-script-picker").click();
        const search = page.getByPlaceholder("Search scripts…");
        await search.fill("web-20");
        await expect
          .element(page.getByRole("button", { name: "web-20", exact: true }))
          .toBeDisabled();
        await search.fill("no-such-script");
        await expect.element(page.getByText("No matching scripts.", { exact: true })).toBeVisible();
        expect(fixture.selectViewerApp).not.toHaveBeenCalled();
        expect(fixture.openPreview).not.toHaveBeenCalled();
        await userEvent.keyboard("{Escape}");
        await expect.element(search).not.toBeInTheDocument();
        await expect
          .element(page.getByRole("menuitem", { name: /Notes build.*Always use latest/ }))
          .toHaveAttribute("aria-checked", "true");
        await page.getByTestId("viewer-app-script-picker").click();
        await expect.element(search).toHaveValue("");
        await search.fill("reporting");
        await expect
          .element(page.getByRole("button", { name: "web-17", exact: true }))
          .toBeVisible();
        await search.fill("web-17");
        // The search replaces the selector at its position, rather than adding
        // a second search control underneath it.
        await expect
          .poll(() => {
            const selector = page
              .getByTestId("viewer-app-script-picker")
              .element()
              .getBoundingClientRect();
            const popup = page
              .getByTestId("combobox-desktop-container")
              .element()
              .getBoundingClientRect();
            return (
              Math.abs(popup.top - selector.top) < 1 && Math.abs(popup.width - selector.width) < 1
            );
          })
          .toBe(true);
        await expect
          .poll(() => {
            const rect = page
              .getByTestId("combobox-desktop-container")
              .element()
              .getBoundingClientRect();
            return rect.left >= 0 && rect.right <= width && rect.top >= 0 && rect.bottom <= 900;
          })
          .toBe(true);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/viewer-script-search-${mode}-${width}.png`,
        });
        if (width === 1440) await userEvent.keyboard("{Enter}");
        else await page.getByRole("button", { name: "web-17", exact: true }).click();
        await expect
          .element(page.getByTestId("viewer-app-script-picker"))
          .toHaveTextContent("web-17");
        await expect.element(search).not.toBeInTheDocument();
        expect(fixture.selectViewerApp).toHaveBeenCalledExactlyOnceWith({
          workspaceId: "ws-1",
          scriptName: "web-17",
          expectedScriptName: build.scriptName,
          includeBuildVersions: true,
        });
        await expectPreviewActionInsideMenu();
        await page.getByRole("menuitem", { name: "Preview selected app", exact: true }).click();
        expect(fixture.openPreview).toHaveBeenCalledWith(
          expect.objectContaining({
            remoteTarget: { serverId: "local", workspaceId: "ws-1", scriptName: "web-17" },
          }),
        );
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([1440, 320])(
  "the bottom app action remains reachable on a short %ipx screen",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 360);
    fixture.compact = width < 500;
    fixture.mode = "dark";
    fixture.hostState.mockResolvedValue({
      targets: [
        { ...target, scriptName: "web-1" },
        ...Array.from({ length: 12 }, (_, index) => ({
          ...target,
          title: `Saved app ${index + 1}`,
          scriptName: `amble-local-publish:app-${index + 1}`,
          publishedBuild: true,
        })),
      ],
      devices: [],
    });
    fixture.viewerApps.mockResolvedValue({ selections: [{ ...target, scriptName: "web-1" }] });
    fixture.openPreview.mockReset().mockResolvedValue(undefined);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<ShareButtonHarness />));
      await page.getByTestId("workspace-share-app-button").click();
      await expect.element(page.getByTestId("viewer-app-script-picker")).toBeInTheDocument();
      const preview = page.getByRole("menuitem", { name: "Preview selected app", exact: true });
      await expect
        .poll(() => {
          const surface = preview.element().closest<HTMLElement>('[data-menu-surface="true"]')!;
          const rect = surface.getBoundingClientRect();
          return rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight;
        })
        .toBe(true);
      const menu = preview.element().closest<HTMLElement>('[data-menu-surface="true"]')!;
      const scroll = Array.from(menu.querySelectorAll<HTMLElement>("div")).find(
        (element) => getComputedStyle(element).overflowY === "auto",
      )!;
      expect(scroll).toBeDefined();
      expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
      // Scroll the actual viewport before clicking, rather than relying on a locator
      // click to automatically reveal a clipped action.
      await page.elementLocator(scroll).wheel({ delta: { y: scroll.scrollHeight } });
      await expectPreviewActionInsideMenu();
      await expect
        .poll(() => {
          const currentMenu = preview.element().closest<HTMLElement>('[data-menu-surface="true"]')!;
          const currentScroll = Array.from(currentMenu.querySelectorAll<HTMLElement>("div")).find(
            (element) => getComputedStyle(element).overflowY === "auto",
          )!;
          return currentScroll.scrollTop;
        })
        .toBeGreaterThan(0);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/viewer-app-choice-short-${width}.png`,
      });
      await preview.click();
      expect(fixture.openPreview).toHaveBeenCalledWith(
        expect.objectContaining({
          remoteTarget: { serverId: "local", workspaceId: "ws-1", scriptName: "web-1" },
        }),
      );
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([1440, 360])(
  "Share app keeps its rails and settled position at %ipx in both themes",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    fixture.compact = width < 500;
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.height = "900px";
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const mode of ["light", "dark"]) {
        fixture.mode = mode;
        await act(async () =>
          root.render(
            <ShareAppSheet
              key={`${mode}-loading`}
              visible
              onClose={noop}
              state={loadingState}
              label=""
              onLabel={noop}
              busy={false}
              unknown={false}
              status=""
              invitation={null}
              onCreate={noop}
              onCopy={noop}
              onOpenSettings={noop}
              streamChoice=""
              streamSources={[]}
              onStreamChoice={noop}
            />,
          ),
        );
        await expect.element(page.getByTestId("workspace-share-app-sheet")).toBeVisible();
        const overlay = page.getByTestId("workspace-share-app-sheet").element() as HTMLElement;
        const card = overlay.querySelector<HTMLElement>("[role='dialog']")!;
        const loadingTop = card.getBoundingClientRect().top;
        await act(async () =>
          root.render(
            <ShareAppSheet
              key={`${mode}-loading`}
              visible
              onClose={noop}
              state={readyState}
              label=""
              onLabel={noop}
              busy={false}
              unknown={false}
              status=""
              invitation={null}
              onCreate={noop}
              onCopy={noop}
              onOpenSettings={noop}
              streamChoice=""
              streamSources={[]}
              onStreamChoice={noop}
            />,
          ),
        );
        await expect
          .element(page.getByText("Invitation link works once and expires in 5 minutes."))
          .toBeVisible();
        const badge = page.getByText("App-only access").element() as HTMLElement;
        await expect
          .element(page.getByTestId("workspace-share-app-create"))
          .toHaveTextContent("Share Invitation");
        expect(badge.parentElement!.getBoundingClientRect().width).toBeLessThan(160);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
        const loadedTop = card.getBoundingClientRect().top;
        expect(Math.abs(loadedTop - loadingTop)).toBeLessThan(4);
        const headerLeft = (
          page.getByText("Share app").element() as HTMLElement
        ).getBoundingClientRect().left;
        const bodyLeft = (
          page.getByTestId("workspace-share-app-target").element() as HTMLElement
        ).getBoundingClientRect().left;
        expect(Math.abs(bodyLeft - headerLeft)).toBeLessThan(2);
        const manage = page.getByTestId("workspace-share-app-manage").element() as HTMLElement;
        const actions = page.getByTestId("workspace-share-app-cancel").element() as HTMLElement;
        if (fixture.compact)
          expect(manage.getBoundingClientRect().top).toBeGreaterThan(
            actions.getBoundingClientRect().top,
          );
        else
          expect(manage.getBoundingClientRect().right).toBeLessThan(
            actions.getBoundingClientRect().left,
          );
        await page.screenshot({
          path: `../../../../.vitest-screenshots/share-app-${mode}-${width}.png`,
        });
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([1440, 360])(
  "Share app keeps fallback text and actions readable at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    fixture.compact = width < 500;
    fixture.enlargedFallback = true;
    document.body.style.margin = "0";
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const mode of ["light", "dark"]) {
        fixture.mode = mode;
        await act(async () =>
          root.render(
            <ShareAppSheet
              key={`${mode}-enlarged`}
              visible
              onClose={noop}
              state={readyState}
              label=""
              onLabel={noop}
              busy={false}
              unknown={false}
              status=""
              invitation={null}
              onCreate={noop}
              onCopy={noop}
              onOpenSettings={noop}
            />,
          ),
        );
        const manage = page.getByTestId("workspace-share-app-manage");
        const cancel = page.getByTestId("workspace-share-app-cancel");
        const create = page.getByTestId("workspace-share-app-create");
        await expect.element(manage).toBeVisible();
        await expect.element(cancel).toBeVisible();
        await expect.element(create).toBeVisible();
        const manageRect = manage.element().getBoundingClientRect();
        const cancelRect = cancel.element().getBoundingClientRect();
        const createRect = create.element().getBoundingClientRect();
        const footerRect = manage.element().parentElement!.getBoundingClientRect();
        if (fixture.compact) expect(manageRect.top).toBeGreaterThan(cancelRect.top);
        else expect(manageRect.right).toBeLessThan(cancelRect.left);
        expect(cancelRect.right).toBeLessThan(createRect.left);
        for (const rect of [manageRect, cancelRect, createRect]) {
          expect(rect.left).toBeGreaterThanOrEqual(footerRect.left);
          expect(rect.right).toBeLessThanOrEqual(footerRect.right);
        }
        const label = manage.element().querySelector<HTMLElement>('[dir="auto"]')!;
        expect(label.getBoundingClientRect().height).toBeGreaterThan(20);
        expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/share-app-fallback-${mode}-${width}.png`,
        });
      }
    } finally {
      fixture.enlargedFallback = false;
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
