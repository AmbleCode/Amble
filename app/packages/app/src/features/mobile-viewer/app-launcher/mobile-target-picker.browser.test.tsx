import React, { act } from "react";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
// The checkmark is hit-tested, so it needs a drawn glyph with a box.
vi.mock("lucide-react-native/icons/check", async () => ({
  default: (await import("lucide-react")).Check,
}));
vi.mock("@/features/app-development/app-preview", async () => ({
  MobileDevelopmentIndicator: () => null,
  PreviewErrorCodes: {},
  PreviewTargetsPanel: () => null,
  cancelPreviewScreenshot: () => null,
  requestPreviewScreenshot: () => null,
  useAppDiagnosis: () => ({}),
  useAttachScreenshot: () => undefined,
  usePreviewCaptureStore: () => undefined,
  useWorkspaceCommandSelection: () => undefined,
  ...(await import("../../app-development/app-preview/default-script")),
  isPerClientPreview: () => false,
  PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE: "",
  closeStudioPreviewsForHost: () => 0,
  openStudioPreview: async () => undefined,
  startProjectPreview: async () => undefined,
  launchWorkspacePreview: async () => undefined,
}));
vi.mock("@/stores/session-store-hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store-hooks")>()),
  useWorkspace: (serverId: string, workspaceId: string) =>
    fixture.workspaces[`${serverId}:${workspaceId}`] ?? null,
  useWorkspaceFields: () => ({}),
  useWorkspaceExists: () => false,
  useHasHydratedWorkspaces: () => true,
  useHydratedWorkspaceServerIds: (ids: string[]) => ids,
  useWorkspaceDirectoryServerIds: (ids: string[]) => ids,
  useWorkspaceDirectory: () => ({}),
  useWorkspaceStructure: () => ({ projects: [], workspaces: [] }),
  useWorkspaceKeys: () => [],
  useRecommendedProjectPaths: () => [],
  useProjectRootPaths: () => [],
  useHasWorkspaces: () => false,
}));
vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  ...(await import("../client-preview/phone-v1")),
  phonePreviewV1Unavailable: () => fixture.phoneUnavailable,
  createRemotePreviewSharing: () => null,
  ReceivedAppsScreen: () => null,
  ViewerHome: () => null,
  ViewerDesktopSection: () => null,
  SharedWithYouSection: () => null,
  SharedAppTile: () => null,
  SHARED_APP_SCOPE_NOTICE: "",
  HostedSharedNativeViewer: () => null,
  classifyViewerRecovery: () => "none",
  extractPreviewCode: () => null,
  ViewerRecoveryNotice: () => null,
  previewEnrollmentDiagnostic: () => null,
  clientPreviewInvitationLink: () => "",
  parseClientPreviewInvitation: () => null,
  getClientPreviewBridge: () => null,
  getNativeSimulatorBridge: () => null,
  AccountPreviewRestoreWatch: () => null,
  openRemotePreview: async () => undefined,
  subscribePreviewWorkspaceRequests: () => () => undefined,
  capturePreviewViewport: async () => false,
  closeActivePreview: async () => undefined,
  canCapturePreviewViewport: () => false,
  subscribePreviewDiagnostics: () => () => undefined,
  getPreviewDiagnostics: () => [],
  PREVIEW_QUICK_ACCESS_LIMITS: {},
  updatePreviewQuickAccess: () => undefined,
  subscribePreviewQuickAccessActions: () => () => undefined,
  presentWorkspacePreview: async () => undefined,
  SimulatorView: () => null,
  connectSimulatorBridge: () => () => undefined,
  usePairLinkIntake: () => undefined,
  useSavedSharedApps: () => ({ status: "idle", apps: [] }),
}));
vi.mock("@/features/remote-desktop/remote-app", async () => ({
  ...(await import("../../remote-desktop/remote-app/app-icon")),
  isSpecificAppStreamAvailable: () => fixture.specificAppAvailable,
  REMOTE_APP_IOS_V1_MESSAGE:
    "Individual app streaming is unavailable on iPhone and iPad in this release. Whole desktop is still available.",
}));

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  phoneUnavailable: false,
  connected: true,
  specificAppAvailable: true,
  nativePreview: true,
  select: vi.fn(),
  workspaces: {} as Record<string, { projectId: string; scripts: WorkspaceScriptPayload[] }>,
  sources: Array.from({ length: 24 }, (_, index) => ({
    sourceId: `saved-${index}`,
    kind: "file" as const,
    title: `Saved App ${index}`,
    detail: "Windows app",
  })) as StreamSource[],
  client: null as null | { listStreamApps: () => Promise<unknown> },
  otherClient: null as null | { listStreamApps: () => Promise<unknown> },
}));
fixture.client = { listStreamApps: async () => ({ sources: fixture.sources }) };
fixture.otherClient = {
  listStreamApps: async () => ({
    sources: [
      { sourceId: "other-app", kind: "file", title: "Other computer app", detail: "Mac app" },
    ],
  }),
};

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: (id: string) => (id === "srv-other" ? fixture.otherClient : fixture.client),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeConnectionStatus: () => (fixture.connected ? "online" : "offline"),
  useHostRuntimeConnectionStatuses: () => ({}),
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsDirectoryLoading: () => false,
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeLastError: () => null,
  useHostRuntimeSnapshot: () => null,
  useHostRegistryLoaded: () => true,
  useHostRegistryStatus: () => "ready",
  useHostMutations: () => ({}),
  useHostConfirmation: () => ({ confirm: async () => true }),
  isHostRuntimeConnected: () => fixture.connected,
  isHostRuntimeDirectoryLoading: () => false,
  getHostRuntimeConnectionStatusSince: () => null,
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
  useHosts: () => [],
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_id: string, feature: string) =>
    feature === "nativePreviewTabs" ? fixture.nativePreview : true,
  useHostFeatureMap: () => new Map(),
  useHostFeatureAvailability: () => true,
  useHostFeatureAvailabilityMap: () => new Map(),
  hostSupportsFeature: () => true,
  selectHostFeature: () => true,
}));
vi.mock("./default-targets", () => ({
  useAppTargetPreferencesReady: () => true,
  useAppTargetPreferences: (selector: (state: object) => unknown) =>
    selector({ byHost: {}, select: fixture.select }),
}));
vi.mock("react-native-unistyles", async () => {
  const actual =
    await vi.importActual<typeof import("react-native-unistyles")>("react-native-unistyles");
  const themes = await import("@/styles/theme");
  const currentTheme = (): Theme =>
    fixture.mode === "dark" ? themes.darkTheme : themes.lightTheme;
  return {
    ...actual,
    useUnistyles: () => ({ theme: currentTheme(), rt: {} }),
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(currentTheme()),
          ...uniProps?.(currentTheme()),
        });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: Theme) => object)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => Reflect.get(styles(currentTheme()), key) })
          : styles,
    },
  };
});

import { MobileAppTargetPicker } from "./mobile-target-picker";
import { usePreviewDefaultScripts } from "../../app-development/app-preview/default-script";
import { previewProjectKey } from "../../app-development/app-preview/targets/model";

const container = document.createElement("div");
document.body.appendChild(container);
const registriesRoot = createRegistriesRoot(container);
// The compact picker presents in a bottom sheet, which needs the app's sheet provider above it.
const root = {
  render: (node: React.ReactNode) =>
    registriesRoot.render(<BottomSheetModalProvider>{node}</BottomSheetModalProvider>),
  unmount: () => registriesRoot.unmount(),
};
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const previewScript = (
  scriptName: string,
  type: "service" | "script" = "service",
): WorkspaceScriptPayload => ({
  scriptName,
  type,
  hostname: "localhost",
  port: type === "service" ? 3000 : null,
  lifecycle: "stopped",
  health: null,
  proxyUrl: null,
  terminalId: null,
  exitCode: null,
});
beforeEach(async () => {
  fixture.select.mockClear();
  fixture.connected = true;
  fixture.nativePreview = true;
  await usePreviewDefaultScripts.persist.rehydrate();
  usePreviewDefaultScripts.setState({ byProject: {} });
  fixture.workspaces = {
    "srv-test:workspace-a": {
      projectId: "project-a",
      scripts: [
        previewScript("web"),
        previewScript("landing"),
        previewScript("test", "script"),
        previewScript("lint", "script"),
        previewScript("background-worker", "script"),
        { ...previewScript("running-without-endpoint"), lifecycle: "running", port: null },
        {
          ...previewScript("auto-port-preview"),
          port: null,
          localProxyUrl: null,
          publicProxyUrl: null,
        },
      ],
    },
  };
});
afterEach(async () => {
  await act(async () => root.render(null));
});
afterAll(() => {
  root.unmount();
  container.remove();
});

test("compact App target picker keeps choices and search usable without starting capture", async () => {
  await page.viewport(320, 640);
  container.style.cssText = "width:320px;max-width:100%;background:#171717";
  await act(async () => root.render(<MobileAppTargetPicker serverId="srv-test" />));
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  // The compact sheet is a web bottom sheet with no dialog role; its title marks it as open.
  await expect.element(page.getByText("Open app or desktop", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Choose Whole desktop" })).toBeVisible();
  await page.getByLabelText("Search Quick Access apps").fill("APP 23");
  await expect.element(page.getByRole("button", { name: "Choose Saved App 23" })).toBeVisible();
  await page.screenshot({
    path: "../../../../.vitest-screenshots/mobile-app-target-picker-320.png",
  });
  expect(fixture.select).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Choose Saved App 23" }).click();
  expect(fixture.select).toHaveBeenCalledOnce();
  expect(fixture.select).toHaveBeenCalledWith("srv-test", {
    kind: "host-app",
    sourceId: "saved-23",
  });
});

test("choosing Native preview saves the simulator destination for the host", async () => {
  fixture.select.mockClear();
  await act(async () =>
    root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-a" />),
  );
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  await expect.element(page.getByRole("button", { name: "Choose Native preview" })).toBeEnabled();
  await page.getByRole("button", { name: "Choose Native preview" }).click();
  expect(fixture.select).toHaveBeenCalledExactlyOnceWith("srv-test", { kind: "native-preview" });
});

test("Native preview explains an unavailable simulator instead of saving the choice", async () => {
  fixture.nativePreview = false;
  fixture.select.mockClear();
  await act(async () =>
    root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-a" />),
  );
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  const native = page.getByRole("button", { name: "Choose Native preview" });
  await expect.element(native).toBeDisabled();
  await expect.element(page.getByText(/Update Amble on this computer/)).toBeVisible();
  expect(fixture.select).not.toHaveBeenCalled();
  fixture.nativePreview = true;
});

test("an open picker never offers the previous computer's saved app after a host switch", async () => {
  fixture.select.mockClear();
  await act(async () => root.render(<MobileAppTargetPicker serverId="srv-test" />));
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  await expect.element(page.getByRole("button", { name: "Choose Saved App 0" })).toBeVisible();
  await act(async () => root.render(<MobileAppTargetPicker serverId="srv-other" />));
  expect(page.getByRole("button", { name: "Choose Saved App 0" })).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Choose Other computer app" }))
    .toBeVisible();
  await page.getByRole("button", { name: "Choose Other computer app" }).click();
  expect(fixture.select).toHaveBeenCalledWith("srv-other", {
    kind: "host-app",
    sourceId: "other-app",
  });
});

test("phone V1 keeps the saved project choice visible but unavailable beside working destinations", async () => {
  fixture.phoneUnavailable = true;
  fixture.select.mockClear();
  await act(async () => root.render(<MobileAppTargetPicker serverId="srv-test" />));
  await page.getByRole("button", { name: /App opens: Project preview unavailable/ }).click();
  const project = page.getByRole("button", { name: "Project app preview (Choose a preview)" });
  await expect.element(project).toBeVisible();
  await expect.element(project).toBeDisabled();
  await expect.element(page.getByText(/Project app preview is incomplete/)).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Choose Whole desktop" })).toBeVisible();
  expect(fixture.select).not.toHaveBeenCalled();
  fixture.phoneUnavailable = false;
});

function expectWithin(element: Element, boundary: DOMRect) {
  const box = element.getBoundingClientRect();
  // Names the element and both boxes, for layouts that differ between platforms.
  const where = `${element.outerHTML.slice(0, 200)} box=${JSON.stringify(box)} within=${JSON.stringify(boundary)}`;
  expect(box.width).toBeGreaterThan(0);
  expect(box.height).toBeGreaterThan(0);
  expect(box.left, where).toBeGreaterThanOrEqual(boundary.left - 1);
  expect(box.right, where).toBeLessThanOrEqual(boundary.right + 1);
  expect(box.top, where).toBeGreaterThanOrEqual(boundary.top - 1);
  expect(box.bottom, where).toBeLessThanOrEqual(boundary.bottom + 1);
}

async function expectPreviewMenuFits(selectedName: string, longName: string) {
  const popup = page.getByTestId("combobox-desktop-container");
  await expect.element(popup).toBeVisible();
  await vi.waitFor(() => {
    const panel = popup.element().getBoundingClientRect();
    expect(panel.width).toBeGreaterThan(0);
    expect(panel.left).toBeGreaterThanOrEqual(0);
    expect(panel.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
    expect(panel.top).toBeGreaterThanOrEqual(0);
    expect(panel.bottom).toBeLessThanOrEqual(window.innerHeight);
    const selected = page.getByRole("option", { name: selectedName, exact: true }).element();
    expectWithin(selected, panel);
    const check = selected.querySelector("svg.lucide-check");
    if (!check) throw new Error("The selected preview must have a visible checkmark");
    expectWithin(check, panel);
    const checkBox = check.getBoundingClientRect();
    expect(
      selected.contains(
        document.elementFromPoint(
          checkBox.left + checkBox.width / 2,
          checkBox.top + checkBox.height / 2,
        ),
      ),
    ).toBe(true);
    const longOption = page.getByRole("option", { name: longName, exact: true }).element();
    expectWithin(longOption, panel);
    const label = popup.getByText(longName, { exact: true }).element();
    expect(label.textContent).toBe(longName);
    expectWithin(label, longOption.getBoundingClientRect());
  });
}

test.each([
  { width: 320, mode: "dark" as const },
  { width: 390, mode: "light" as const },
  { width: 1024, mode: "dark" as const },
])(
  "project preview dropdown filters services and saves the choice at $width px in $mode",
  async ({ width, mode }) => {
    fixture.mode = mode;
    const longName =
      "A preview with a very long name that should remain readable on a narrow phone";
    fixture.workspaces["srv-test:workspace-a"]!.scripts.push(previewScript(longName));
    await page.viewport(width, 844);
    container.style.cssText = `width:${width}px;max-width:100%`;
    document.body.style.backgroundColor = (
      mode === "dark" ? darkTheme : lightTheme
    ).colors.surface1;
    await act(async () =>
      root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-a" />),
    );
    await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
    await page.getByRole("button", { name: "Project app preview (web)" }).click();
    await expect.element(page.getByRole("option", { name: "landing", exact: true })).toBeVisible();
    expect(page.getByRole("option", { name: "test", exact: true })).not.toBeInTheDocument();
    expect(page.getByRole("option", { name: "lint", exact: true })).not.toBeInTheDocument();
    expect(
      page.getByRole("option", { name: "background-worker", exact: true }),
    ).not.toBeInTheDocument();
    expect(
      page.getByRole("option", { name: "running-without-endpoint", exact: true }),
    ).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("option", { name: "auto-port-preview", exact: true }))
      .toBeVisible();
    expect(fixture.select).not.toHaveBeenCalled();
    await expectPreviewMenuFits("web", longName);
    await page.screenshot({
      path: `../../../../../../../output/preview-destination-dropdown-20261018/dropdown-${width}-${mode}.png`,
    });
    await page.getByRole("option", { name: "landing", exact: true }).click();
    expect(
      usePreviewDefaultScripts.getState().byProject[previewProjectKey("srv-test", "project-a")],
    ).toEqual({ scriptName: "landing" });
    expect(fixture.select).toHaveBeenCalledExactlyOnceWith("srv-test", { kind: "project-preview" });
    await act(async () => root.render(null));
    await act(async () =>
      root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-a" />),
    );
    await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
    await expect
      .element(page.getByRole("button", { name: "Project app preview (landing)" }))
      .toBeVisible();
    await page.getByRole("button", { name: "Project app preview (landing)" }).click();
    await page.getByPlaceholder("Search previews").fill(longName);
    const longOption = page.getByRole("option", { name: longName, exact: true });
    await expect.element(longOption).toBeVisible();
    await expect
      .element(page.getByRole("option", { name: "landing", exact: true }))
      .not.toBeInTheDocument();
    const row = longOption.element();
    const rowBox = row.getBoundingClientRect();
    expect(rowBox.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
    expect(
      row.contains(document.elementFromPoint(rowBox.right - 2, rowBox.top + rowBox.height / 2)),
    ).toBe(true);
    expect(fixture.select).toHaveBeenCalledOnce();
    expect(
      usePreviewDefaultScripts.getState().byProject[previewProjectKey("srv-test", "project-a")],
    ).toEqual({ scriptName: "landing" });
    await longOption.click({ position: { x: rowBox.width - 2, y: rowBox.height / 2 } });
    expect(fixture.select).toHaveBeenCalledTimes(2);
    expect(fixture.select).toHaveBeenLastCalledWith("srv-test", { kind: "project-preview" });
    expect(
      usePreviewDefaultScripts.getState().byProject[previewProjectKey("srv-test", "project-a")],
    ).toEqual({ scriptName: longName });
    await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
    await page.getByRole("button", { name: `Project app preview (${longName})` }).click();
    await expectPreviewMenuFits(longName, longName);
    await page.screenshot({
      path: `../../../../../../../output/preview-destination-dropdown-20261018/dropdown-long-selected-${width}-${mode}.png`,
    });
  },
);

test("an offline computer keeps the preview selector disabled without saving a choice", async () => {
  fixture.connected = false;
  await act(async () =>
    root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-a" />),
  );
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  await expect
    .element(page.getByRole("button", { name: "Project app preview (web)" }))
    .toBeDisabled();
  await expect
    .element(page.getByText("Connect to this computer to choose a preview."))
    .toBeVisible();
  expect(fixture.select).not.toHaveBeenCalled();
});

test("terminal-only projects show an empty preview state", async () => {
  fixture.workspaces["srv-test:workspace-a"]!.scripts = [previewScript("build", "script")];
  await act(async () =>
    root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-a" />),
  );
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  await expect
    .element(page.getByRole("button", { name: "Project app preview (Choose a preview)" }))
    .toBeDisabled();
  await expect
    .element(page.getByText("No visual previews are configured for this project."))
    .toBeVisible();
  expect(fixture.select).not.toHaveBeenCalled();
});

test("changing project closes the old dropdown and keeps preview preferences isolated", async () => {
  fixture.workspaces["srv-test:workspace-b"] = {
    projectId: "project-b",
    scripts: [previewScript("other-preview")],
  };
  await act(async () =>
    root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-a" />),
  );
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  await page.getByRole("button", { name: "Project app preview (web)" }).click();
  await expect.element(page.getByRole("option", { name: "landing", exact: true })).toBeVisible();
  await act(async () =>
    root.render(<MobileAppTargetPicker serverId="srv-test" workspaceId="workspace-b" />),
  );
  expect(page.getByRole("option", { name: "landing", exact: true })).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Project app preview (other-preview)" }).click();
  await page.getByRole("option", { name: "other-preview", exact: true }).click();
  expect(usePreviewDefaultScripts.getState().byProject).toEqual({
    [previewProjectKey("srv-test", "project-b")]: { scriptName: "other-preview" },
  });
});

test("iOS V1 hides individual-app choices while keeping whole desktop available", async () => {
  fixture.specificAppAvailable = false;
  fixture.select.mockClear();
  await act(async () => root.render(<MobileAppTargetPicker serverId="srv-test" />));
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  await expect.element(page.getByText(/Individual app streaming is unavailable/)).toBeVisible();
  expect(page.getByRole("button", { name: "Choose Saved App 0" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Choose Whole desktop" })).toBeVisible();
  expect(fixture.select).not.toHaveBeenCalled();
  fixture.specificAppAvailable = true;
});

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL5sAAAAASUVORK5CYII=";

test.each([
  { width: 320, mode: "dark" as const },
  { width: 390, mode: "light" as const },
  { width: 1024, mode: "dark" as const },
])("saved app icons and fallbacks fit $width px in $mode", async ({ width, mode }) => {
  fixture.mode = mode;
  fixture.select.mockClear();
  fixture.sources = [
    { sourceId: "github", kind: "file", title: "GitHub Desktop", iconPngDataUrl: png },
    { sourceId: "unity", kind: "unity-project", title: "Unity" },
    {
      sourceId: "broken",
      kind: "command",
      title: "Unreadable icon",
      iconPngDataUrl: "data:image/png;base64,AAAA",
    },
    {
      sourceId: "long",
      kind: "file",
      title: "An application with a very long saved name that must keep its icon visible",
    },
  ];
  await page.viewport(width, 844);
  const theme = mode === "dark" ? darkTheme : lightTheme;
  document.body.style.backgroundColor = theme.colors.surface1;
  container.style.cssText = `width:${width}px;max-width:100%`;
  await act(async () => root.render(<MobileAppTargetPicker serverId="srv-icons" />));
  await page.getByRole("button", { name: /App opens: Project app preview/ }).click();
  await expect.element(page.getByRole("img", { name: "GitHub Desktop app icon" })).toBeVisible();
  const image = page.getByRole("img", { name: "GitHub Desktop app icon" }).element();
  await vi.waitFor(() => {
    const decoded = image instanceof HTMLImageElement ? image : image.querySelector("img");
    expect(decoded?.complete).toBe(true);
    expect(decoded?.naturalWidth).toBe(1);
  });
  for (const title of ["Unity", "Unreadable icon", fixture.sources[3]!.title]) {
    const fallback = page.getByRole("img", { name: `${title} default app icon` });
    await expect.element(fallback).toBeVisible();
    expect(fallback.element().querySelector("[data-icon]")).not.toBeNull();
  }
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  expect(fixture.select).not.toHaveBeenCalled();
  await page.screenshot({
    path: `../../../../../../../output/mobile-target-icons-20261009/picker-${width}-${mode}.png`,
  });
  await page.getByRole("button", { name: "Choose GitHub Desktop" }).click();
  expect(fixture.select).toHaveBeenCalledExactlyOnceWith("srv-icons", {
    kind: "host-app",
    sourceId: "github",
  });
});
