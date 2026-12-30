import { act, createElement, useMemo, useCallback, useState, type ElementType } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserPaneChrome } from "@/desktop/browser/pane/index.electron";
import { createBrowserRecord } from "@/desktop/browser/store/state";
import { RetainedPanel } from "@/components/retained-panel";
import { darkTheme } from "@/styles/theme";
import { StudioFrame } from "./presentation-frame.web";
import { StudioToolbar } from "./toolbar";
import { UnifiedPreviewFrame } from "./unified-preview";
import type { PreviewLayout } from "./unified-preview-state";

const recorded = vi.hoisted(() => ({
  available: false,
  open: vi.fn(),
  inputs: [] as Array<{
    serverId: string;
    workspaceId: string;
    url: string;
    active: boolean;
    privatePreview?: boolean;
  }>,
}));
// The recorder has its own model, wrapper and real sheet suites. This boundary
// checks the existing toolbar's ownership of its entry and sheet lifetime.
vi.mock("@/features/verification/recorded-checks", async () => {
  const { useState: useRecordedState, createElement: createRecordedElement } =
    await import("react");
  return {
    useRecordedChecks(input: (typeof recorded.inputs)[number]) {
      const [visible, setVisible] = useRecordedState(false);
      recorded.inputs.push(input);
      return {
        available: recorded.available,
        disabledReason: recorded.available ? null : "Choose a running local web app.",
        open() {
          recorded.open();
          setVisible(true);
        },
        sheet: visible
          ? createRecordedElement(
              "div",
              { "data-testid": "recorded-check-sheet-fixture" },
              "Recorder sheet",
            )
          : null,
      };
    },
  };
});

vi.mock("@/constants/platform", async (original) => ({
  ...(await original<object>()),
  getIsElectron: () => true,
  isWeb: true,
}));
vi.mock("@/panels/pane-context", async (original) => ({
  ...(await original<object>()),
  usePaneContext: () => ({
    workspace: { serverId: "host", workspaceId: "workspace" },
    target: { kind: "browser", browserId: "preview" },
  }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: vi.fn(),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeIsConnected: () => true,
  useHosts: () => [],
  useHostRuntimeClient: () => ({}),
}));
vi.mock("./screenshot", () => ({ attachViewportScreenshot: vi.fn() }));
vi.mock("@/stores/session-store-hooks", async (original) => ({
  ...(await original<object>()),
  useWorkspace: () => ({
    projectId: "project",
    scripts: [{ scriptName: "preview", type: "service", lifecycle: "running" }],
  }),
  useWorkspaceDirectory: () => "/fixture/project",
}));
vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ show: vi.fn(), error: vi.fn() }),
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useSegments: () => [],
}));
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: vi.fn() }));
vi.mock("./diagnosis", () => ({
  useAppDiagnosis: () => ({ askAgent: vi.fn(), pending: false }),
}));
vi.mock("./presentation", () => ({
  useStudioExpansion: () => ({ expanded: false, toggle: vi.fn() }),
}));
vi.mock("@/features/app-development/app-preview", async () => ({
  ...(await import("./dimensions")),
  ...(await import("./device-sizes")),
  ...(await import("./expanded-controls")),
  ...(await import("./presentation")),
}));
vi.mock("react-i18next", async (importOriginal) => {
  const labels: Record<string, string> = {
    "workspace.browser.controls.back": "Back",
    "workspace.browser.controls.forward": "Forward",
    "workspace.browser.controls.refresh": "Reload preview",
    "workspace.browser.devices.label": "Preview dimensions",
  };
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
    useTranslation: () => ({ t: (key: string) => labels[key] ?? key }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  const { useWindowDimensions } = await import("react-native");
  return {
    useUnistyles: () => ({
      theme,
      rt: { breakpoint: useWindowDimensions().width < 720 ? "sm" : "lg" },
    }),
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: typeof theme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(theme) });
      },
    UnistylesRuntime: { themeName: "dark" },
    StyleSheet: {
      create: <T,>(styles: T | ((value: typeof theme) => T)) =>
        typeof styles === "function" ? (styles as (value: typeof theme) => T)(theme) : styles,
    },
  };
});

const container = document.createElement("div");
container.id = "root";
document.body.append(container);
const root = createRegistriesRoot(container);
const queryClient = new QueryClient();
const noop = () => {};
const sidebarStyle = { width: 280, flexShrink: 0, color: darkTheme.colors.foregroundMuted };
const statusStyle = {
  ...sidebarStyle,
  fontFamily: darkTheme.fontFamily.ui,
  fontSize: darkTheme.fontSize.sm,
};
const visibleLayoutStyle = { display: "flex", flex: 1, minWidth: 0 };
const hiddenLayoutStyle = { ...visibleLayoutStyle, display: "none" };
const iconStyle = {
  width: 28,
  height: 28,
  alignItems: "center",
  justifyContent: "center",
} as const;
const iconStyleFn = () => iconStyle;
const urlInputRef = { current: null };
const viewport = { mode: "fixed", width: 390, height: 844 } as const;
const privateBrowser = {
  ...createBrowserRecord({ browserId: "preview", initialUrl: "http://localhost:3000", now: 0 }),
  profilePartition: "amble-private-preview",
};

const urlBrowser = createBrowserRecord({
  browserId: "preview",
  initialUrl: "http://evaluator.10.0.0.3.nip.io:3015/__fixture/login?role=evaluator",
  now: 0,
});
const customViewport = { mode: "fixed", width: 1280, height: 900 } as const;
// The pane owns the toolbar's available width; `#root` is a flex row here.
const columnStyle = { display: "flex", flexDirection: "column", width: "100%" } as const;
const urlInputStyle = {
  flex: 1,
  minWidth: 0,
  fontSize: darkTheme.fontSize.base,
  color: darkTheme.colors.foreground,
} as const;

/** The URL-bar chrome, as the desktop browser pane shows it outside Studio's fit-to-pane view. */
function UrlBarChrome({ active = true }: { active?: boolean }) {
  return (
    <BrowserPaneChrome
      browserId="preview"
      active={active}
      viewport={customViewport}
      browser={urlBrowser}
      handleChromeLayout={noop}
      fitToPane={false}
      compact={false}
      narrowChrome={false}
      selectedDeviceSizeId={null}
      handleSelectDeviceSize={noop}
      handleViewportChange={noop}
      baseIconButtonStyle={iconStyleFn}
      backIconButtonStyle={iconStyleFn}
      forwardIconButtonStyle={iconStyleFn}
      toolbarActions={null}
      serverId="host"
      workspaceId="workspace"
      handleBack={noop}
      handleForward={noop}
      handleRefresh={noop}
      setDraftUrl={noop}
      handleUrlBarFocus={noop}
      handleNavigateDraftUrl={noop}
      urlInputRef={urlInputRef}
      urlInputStyle={urlInputStyle}
      draftUrl={urlBrowser.url}
      handleOpenDevTools={noop}
      handleToggleElementSelector={noop}
      handleToggleScreenshot={noop}
      handleAttachPage={noop}
      handleOpenVisualControls={noop}
      selectorMode={null}
      handleOpenFind={noop}
      pageZoom={100}
      handleZoom={noop}
    />
  );
}

function CompleteToolbar({ compact, custom = false }: { compact: boolean; custom?: boolean }) {
  const toolbarActions = useMemo(() => <StudioToolbar compact serviceScriptName="preview" />, []);
  return (
    <BrowserPaneChrome
      browserId="preview"
      active
      viewport={custom ? customViewport : viewport}
      browser={privateBrowser}
      handleChromeLayout={noop}
      fitToPane
      compact={compact}
      narrowChrome={false}
      selectedDeviceSizeId={custom ? null : "iphone-14"}
      handleSelectDeviceSize={noop}
      handleViewportChange={noop}
      baseIconButtonStyle={iconStyleFn}
      backIconButtonStyle={iconStyleFn}
      forwardIconButtonStyle={iconStyleFn}
      toolbarActions={toolbarActions}
      serverId="host"
      workspaceId="workspace"
      handleBack={noop}
      handleForward={noop}
      handleRefresh={noop}
      setDraftUrl={noop}
      handleUrlBarFocus={noop}
      handleNavigateDraftUrl={noop}
      urlInputRef={urlInputRef}
      urlInputStyle={undefined}
      draftUrl=""
      handleOpenDevTools={noop}
      handleToggleElementSelector={noop}
      handleToggleScreenshot={noop}
      handleAttachPage={noop}
      handleOpenVisualControls={noop}
      selectorMode={null}
      handleOpenFind={noop}
      pageZoom={100}
      handleZoom={noop}
    />
  );
}

function UnifiedToolbar({
  compact,
  custom,
  paneWidth,
  status,
  running = true,
}: {
  compact: boolean;
  custom: boolean;
  paneWidth: number;
  status?: string;
  running?: boolean;
}) {
  const [layout, setLayout] = useState<PreviewLayout>("script");
  const paneStyle = useMemo(() => ({ ...columnStyle, width: paneWidth }), [paneWidth]);
  const renderScript = useCallback(
    () => (
      <>
        {status ? (
          <div role="status" style={statusStyle}>
            {status}
          </div>
        ) : null}
        {running ? <CompleteToolbar compact={compact} custom={custom} /> : null}
        <input
          aria-label="Shared row app draft"
          data-testid="shared-row-app-draft"
          defaultValue=""
        />
      </>
    ),
    [compact, custom, status, running],
  );
  const renderNative = useCallback(
    () => <input aria-label="Native app draft" defaultValue="" />,
    [],
  );
  return (
    <div style={paneStyle}>
      <UnifiedPreviewFrame
        layout={layout}
        onLayoutChange={setLayout}
        compact={compact}
        renderScript={renderScript}
        renderNative={renderNative}
      />
    </div>
  );
}

async function renderUnifiedToolbar(
  width: number,
  paneWidth = width,
  custom = false,
  status?: string,
  running = true,
) {
  await page.viewport(width, 800);
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.surface0;
  container.style.cssText = "display:flex;width:100%;height:800px;";
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <UnifiedToolbar
          compact={paneWidth < 720}
          custom={custom}
          paneWidth={paneWidth}
          status={status}
          running={running}
        />
      </QueryClientProvider>,
    ),
  );
}

function expectStackedHeaderCentered() {
  const frame = page.getByTestId("unified-preview-frame").element().getBoundingClientRect();
  const choices = page
    .getByTestId("unified-preview-layout-switch")
    .element()
    .getBoundingClientRect();
  const center = (frame.left + frame.right) / 2;
  expect(Math.abs((choices.left + choices.right) / 2 - center)).toBeLessThan(1);
  const lines = new Map<number, DOMRect[]>();
  for (const child of page.getByTestId("preview-controls").element().children) {
    if (getComputedStyle(child).display === "none") continue;
    const bounds = child.getBoundingClientRect();
    if (!bounds.width) continue;
    const line = Math.round(bounds.top + bounds.height / 2);
    lines.set(line, [...(lines.get(line) ?? []), bounds]);
  }
  for (const line of lines.values()) {
    const left = Math.min(...line.map((bounds) => bounds.left));
    const right = Math.max(...line.map((bounds) => bounds.right));
    expect(Math.abs((left + right) / 2 - center)).toBeLessThan(1);
  }
}

test.each([1879, 800, 390])(
  "view options and the production controls share available space at %s px",
  async (width) => {
    await renderUnifiedToolbar(width);
    const frame = page.getByTestId("unified-preview-frame").element();
    const nav = page.getByTestId("unified-preview-nav").element();
    const row = page.getByTestId("preview-controls").element();
    await expect
      .poll(() => {
        const controls = row.getBoundingClientRect();
        const options = nav.getBoundingClientRect();
        return width === 1879
          ? Math.abs(controls.top - options.top) < 1
          : controls.top >= options.bottom - 1;
      })
      .toBe(true);
    const controls = Array.from(row.children).filter(
      (child) =>
        getComputedStyle(child).display !== "none" && child.getBoundingClientRect().width > 0,
    );
    if (width === 1879) {
      const first = controls[0].getBoundingClientRect();
      const last = controls.at(-1)!.getBoundingClientRect();
      const bounds = frame.getBoundingClientRect();
      expect(
        Math.abs((first.left + last.right) / 2 - (bounds.left + bounds.width / 2)),
      ).toBeLessThan(1);
      const choices = page
        .getByTestId("unified-preview-layout-switch")
        .element()
        .getBoundingClientRect();
      expect(choices.left).toBeLessThanOrEqual(bounds.left + 8);
      expect(choices.right).toBeLessThan(first.left);
      expect(
        Math.abs(choices.top + choices.height / 2 - (first.top + first.height / 2)),
      ).toBeLessThan(1);
    } else {
      expectStackedHeaderCentered();
    }
    for (const label of ["Script", "Both", "Native", "Stop app", "Expand preview"]) {
      await expect.element(page.getByRole("button", { name: label, exact: true })).toBeVisible();
    }
    await page.screenshot({
      path: `../../../../../../../output/preview-shared-row-20261017/toolbar-${width}.png`,
    });
  },
);

test("a narrow pane keeps separate rows on a large screen", async () => {
  await renderUnifiedToolbar(1879, 800);
  const nav = page.getByTestId("unified-preview-nav").element().getBoundingClientRect();
  const row = page.getByTestId("preview-controls").element().getBoundingClientRect();
  expect(row.top).toBeGreaterThanOrEqual(nav.bottom - 1);
  expectStackedHeaderCentered();
});

test.each([1879, 800, 390])(
  "status text stays to the right of the preview choices through startup at %s px",
  async (width) => {
    const status = "Checking preview availability before the app starts…";
    await renderUnifiedToolbar(width, width, false, status, false);
    const draft = page.getByTestId("shared-row-app-draft");
    await draft.fill("keep this startup draft");
    const assertStatusBesideChoices = async () => {
      await expect.element(page.getByRole("status")).toBeVisible();
      await expect
        .poll(() => {
          const nav = page.getByTestId("unified-preview-nav").element().getBoundingClientRect();
          const choices = page
            .getByTestId("unified-preview-layout-switch")
            .element()
            .getBoundingClientRect();
          const statusNode = page.getByRole("status").element();
          const range = document.createRange();
          range.selectNodeContents(statusNode);
          const lines = Array.from(range.getClientRects());
          return (
            Math.abs(statusNode.getBoundingClientRect().top - nav.top) < 1 &&
            lines.length > 0 &&
            lines.every((line) => line.left > choices.right && line.right <= width + 1)
          );
        })
        .toBe(true);
    };
    await assertStatusBesideChoices();
    await page.screenshot({
      path: `../../../../../../../output/preview-status-inline-20261018/startup-${width}.png`,
    });
    await renderUnifiedToolbar(width, width, false);
    const controls = page.getByTestId("preview-controls").element();
    // A late notice takes the shared row while the browser controls stay mounted below.
    await renderUnifiedToolbar(width, width, false, status);
    await assertStatusBesideChoices();
    expect(page.getByTestId("preview-controls").element()).toBe(controls);
    await expect.element(draft).toHaveValue("keep this startup draft");
    await page.screenshot({
      path: `../../../../../../../output/preview-status-inline-20261018/status-${width}.png`,
    });
    await renderUnifiedToolbar(width, width, false, status, false);
    await assertStatusBesideChoices();
    await expect.element(draft).toHaveValue("keep this startup draft");
    const statusNode = page.getByRole("status").element() as HTMLElement;
    await renderUnifiedToolbar(width);
    await expect.poll(() => statusNode.style.paddingInlineStart).toBe("");
    expect(statusNode.style.width).toBe("280px");
    if (width === 1879) {
      await expect
        .poll(() =>
          Math.abs(
            page.getByTestId("preview-controls").element().getBoundingClientRect().top -
              page.getByTestId("unified-preview-nav").element().getBoundingClientRect().top,
          ),
        )
        .toBeLessThan(1);
    }
  },
);

test("resizing and changing views preserve app and dimension drafts", async () => {
  await renderUnifiedToolbar(2200, 2200, true);
  const row = page.getByTestId("preview-controls").element();
  const draft = page.getByTestId("shared-row-app-draft");
  await draft.fill("keep this app input");
  const input = page.getByRole("textbox", { name: "Preview width", exact: true });
  await input.fill("777");
  const inputNode = input.element();
  await renderUnifiedToolbar(800, 800, true);
  await expect.element(input).toHaveValue("777");
  expect(input.element()).toBe(inputNode);
  expect(page.getByTestId("preview-controls").element()).toBe(row);
  await renderUnifiedToolbar(2200, 2200, true);
  await expect
    .poll(() =>
      Math.abs(
        row.getBoundingClientRect().top -
          page.getByTestId("unified-preview-nav").element().getBoundingClientRect().top,
      ),
    )
    .toBeLessThan(1);
  await expect.element(input).toHaveValue("777");
  await page.getByTestId("unified-preview-layout-both").click();
  const nav = page.getByTestId("unified-preview-nav").element().getBoundingClientRect();
  expect(row.getBoundingClientRect().top).toBeGreaterThanOrEqual(nav.bottom - 1);
  await page.getByTestId("unified-preview-layout-native").click();
  await expect.element(draft).not.toBeVisible();
  await page.getByTestId("unified-preview-layout-script").click();
  await expect.element(draft).toHaveValue("keep this app input");
  await expect.element(input).toHaveValue("777");
  expect(page.getByTestId("preview-controls").element()).toBe(row);
});

afterAll(() => {
  root.unmount();
  queryClient.clear();
  container.remove();
});

afterEach(async () => {
  await act(async () => root.render(null));
  recorded.available = false;
  recorded.open.mockClear();
  recorded.inputs.length = 0;
  container.style.zoom = "";
  container.style.width = "100%";
  document.body.style.margin = "";
  document.body.style.background = "";
});

test("Browser tools opens the recorder outside the dropdown lifetime and forwards current scope", async () => {
  recorded.available = true;
  await page.viewport(1280, 800);
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <UrlBarChrome />
      </QueryClientProvider>,
    ),
  );
  expect(recorded.inputs.at(-1)).toEqual({
    serverId: "host",
    workspaceId: "workspace",
    url: urlBrowser.url,
    active: true,
    privatePreview: false,
  });
  await page.getByTestId("studio-browser-tools").click();
  await page.getByTestId("studio-record-app-flow").click();
  expect(recorded.open).toHaveBeenCalledOnce();
  await expect.element(page.getByTestId("recorded-check-sheet-fixture")).toBeVisible();
  await expect.element(page.getByTestId("studio-record-app-flow")).not.toBeInTheDocument();
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <UrlBarChrome active={false} />
      </QueryClientProvider>,
    ),
  );
  expect(recorded.inputs.at(-1)?.active).toBe(false);
});

test("Open DevTools is a row in the browser tab's Browser tools menu, not a toolbar button", async () => {
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <UrlBarChrome />
      </QueryClientProvider>,
    ),
  );
  const label = "workspace.browser.controls.openDevTools";
  expect(container.querySelector(`[aria-label="${label}"]`)).toBeNull();
  await page.getByTestId("studio-browser-tools").click();
  await expect.element(page.getByTestId("browser-tools-open-devtools")).toBeVisible();
});

test("unavailable recording explains its prerequisite without launching a recorder", async () => {
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <UrlBarChrome />
      </QueryClientProvider>,
    ),
  );
  await page.getByTestId("studio-browser-tools").click();
  await expect.element(page.getByTestId("studio-record-app-flow")).toBeDisabled();
  await expect.element(page.getByText("Choose a running local web app.")).toBeVisible();
  expect(recorded.open).not.toHaveBeenCalled();
});

async function render({
  width = 1280,
  active = true,
  layoutHidden = false,
  expanded = false,
  corner = false,
  complete = false,
}: {
  width?: number;
  active?: boolean;
  layoutHidden?: boolean;
  expanded?: boolean;
  corner?: boolean;
  complete?: boolean;
} = {}) {
  await page.viewport(width, 800);
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.surface0;
  container.style.cssText = "display:flex;width:100%;height:800px;";
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        {width >= 720 ? (
          <aside style={sidebarStyle}>
            Search
            <br />
            Library
            <br />
            Activity
          </aside>
        ) : null}
        <div style={layoutHidden ? hiddenLayoutStyle : visibleLayoutStyle}>
          <RetainedPanel active={active}>
            <StudioFrame
              enabled
              visible
              corner={corner}
              sidePaneId={null}
              expanded={expanded}
              onExitExpanded={noop}
              onShowAgent={noop}
              onShowControls={noop}
              showFloatingActions={false}
            >
              {complete ? (
                <CompleteToolbar compact={width < 720} />
              ) : (
                <StudioToolbar compact serviceScriptName={null} />
              )}
              <input aria-label="Retained preview draft" defaultValue="" />
            </StudioFrame>
          </RetainedPanel>
        </div>
      </QueryClientProvider>,
    ),
  );
}

test("a preview whose anchor has no layout cannot paint controls over the sidebar", async () => {
  await render({ layoutHidden: true });
  await page.screenshot({
    path: "../../../../../../../output/preview-size-compact-20261017/zero-bounds.png",
  });
  await expect.element(page.getByTestId("studio-edit-commands")).not.toBeVisible();
  await render();
  await expect.element(page.getByTestId("studio-toolbar")).toBeVisible();
  expect(page.getByTestId("studio-toolbar").element().getBoundingClientRect().left).toBe(280);
});

test.each([1280, 390])(
  "hidden retained previews hide portaled controls at %s px",
  async (width) => {
    await render({ width });
    const toolbar = page.getByTestId("studio-toolbar").element();
    const draft = page.getByRole("textbox", { name: "Retained preview draft" });
    await draft.fill("keep this draft");
    await render({ width, active: false });
    await expect.element(page.getByTestId("studio-edit-commands")).not.toBeVisible();
    await render({ width });
    await expect.element(page.getByTestId("studio-toolbar")).toBeVisible();
    expect(page.getByTestId("studio-toolbar").element()).toBe(toolbar);
    await expect.element(draft).toHaveValue("keep this draft");
    const bounds = toolbar.getBoundingClientRect();
    expect(bounds.left).toBe(width >= 720 ? 280 : 0);
    expect(bounds.right).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/preview-size-compact-20261017/restored-${width}.png`,
    });
  },
);

test("full-screen and corner controls stay usable and retain their draft", async () => {
  await render();
  const draft = page.getByRole("textbox", { name: "Retained preview draft" });
  await draft.fill("keep full-screen work");
  await render({ expanded: true });
  await expect.element(page.getByTestId("studio-toolbar")).toBeVisible();
  expect(page.getByTestId("studio-toolbar").element().getBoundingClientRect().left).toBe(0);
  await render({ expanded: true, active: false });
  await expect.element(page.getByTestId("studio-edit-commands")).not.toBeVisible();
  const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
  window.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(false);
  await render({ corner: true });
  await expect.element(page.getByTestId("studio-toolbar")).toBeVisible();
  expect(page.getByTestId("studio-toolbar").element().getBoundingClientRect().left).toBeGreaterThan(
    280,
  );
  await expect.element(draft).toHaveValue("keep full-screen work");
});

test.each([320, 390, 768, 1280])(
  "Custom size wraps only when the browser header needs room at %s px",
  async (width) => {
    await page.viewport(width, 400);
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.surface0;
    await act(async () =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <div style={columnStyle}>
            <UrlBarChrome />
          </div>
        </QueryClientProvider>,
      ),
    );
    const rect = (element: Element) => element.getBoundingClientRect();
    const center = (element: Element) => rect(element).top + rect(element).height / 2;
    const back = page.getByRole("button", { name: "Back", exact: true }).element();
    const url = page
      .getByRole("textbox", { name: "workspace.browser.controls.browserUrl" })
      .element();
    const selector = page.getByTestId("studio-dimensions").element();
    const fields = page.getByTestId("studio-custom-dimensions").element();
    const widthInput = page.getByTestId("studio-width").element();
    const heightInput = page.getByTestId("studio-height").element();
    const apply = page.getByTestId("studio-size-apply").element();
    for (const control of [
      back,
      url,
      selector,
      widthInput,
      heightInput,
      apply,
      page.getByTestId("studio-browser-tools").element(),
    ]) {
      expect(rect(control).left).toBeGreaterThanOrEqual(0);
      expect(rect(control).right).toBeLessThanOrEqual(width);
    }
    const minimumInputWidth = width < 720 ? 120 : 80;
    expect(rect(widthInput.parentElement!).width).toBeGreaterThanOrEqual(minimumInputWidth);
    expect(rect(heightInput.parentElement!).width).toBeGreaterThanOrEqual(minimumInputWidth);
    expect(rect(url.parentElement!).width).toBeGreaterThanOrEqual(160);
    // Desktop size controls use compact inline fields; touch fields remain 44px.
    // At 768px secondary tools wrap while Custom fields can stay beside history.
    // 1280px has room for the complete readable row.
    if (width >= 1280) {
      expect(rect(fields).height).toBeLessThanOrEqual(32);
      for (const control of [url, selector, fields]) {
        expect(Math.abs(center(control) - center(back))).toBeLessThanOrEqual(1);
      }
      expect(
        Math.abs(rect(widthInput.parentElement!).bottom - rect(apply).bottom),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(rect(heightInput.parentElement!).bottom - rect(apply).bottom),
      ).toBeLessThanOrEqual(1);
    } else if (width < 768) {
      expect(rect(fields).top).toBeGreaterThanOrEqual(rect(back).bottom);
      expect(rect(apply).height).toBeGreaterThanOrEqual(44);
    } else {
      expect(
        Math.abs(rect(widthInput.parentElement!).bottom - rect(apply).bottom),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(rect(heightInput.parentElement!).bottom - rect(apply).bottom),
      ).toBeLessThanOrEqual(1);
    }
    await expect.element(page.getByTestId("studio-width")).toHaveValue("1280");
    await expect.element(page.getByTestId("studio-height")).toHaveValue("900");
    await page.screenshot({
      path: `../../../../../../../output/preview-size-compact-20261017/url-bar-chrome-${width}.png`,
    });
  },
);

test.each([1530, 390])(
  "the complete production toolbar retains all controls at %s px",
  async (width) => {
    await render({ width, complete: true });
    const labels = [
      "Back",
      "Forward",
      "Reload preview",
      "Attach app screenshot",
      "Run project tests",
      "Stop app",
      "Start commands",
      "Ask agent to fix app",
      "Expand preview",
    ];
    for (const label of labels) {
      const button = page.getByRole("button", { name: label, exact: true });
      await expect.element(button).toBeVisible();
      const bounds = button.element().getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(width >= 720 ? 280 : 0);
      expect(bounds.right).toBeLessThanOrEqual(width);
    }
    if (width >= 720) {
      const row = page.getByTestId("preview-controls").element().getBoundingClientRect();
      for (const button of page
        .getByTestId("preview-controls")
        .element()
        .querySelectorAll('[role="button"]')) {
        const bounds = button.getBoundingClientRect();
        expect(
          Math.abs(bounds.top + bounds.height / 2 - (row.top + row.height / 2)),
          `${button.getAttribute("aria-label")} should center in the toolbar`,
        ).toBeLessThanOrEqual(1);
      }
    }
    await expect.element(page.getByTestId("studio-dimensions")).toBeVisible();
    await expect.element(page.getByTestId("studio-rotate")).toBeVisible();
    await page.screenshot({
      path: `../../../../../../../output/preview-size-compact-20261017/complete-toolbar-${width}.png`,
    });
    await page.screenshot({
      element: page.getByTestId("preview-controls"),
      path: `../../../../../../../output/preview-size-compact-20261017/complete-toolbar-row-${width}.png`,
    });
  },
);

test.each([390, 1530])(
  "the complete Custom toolbar retains readable controls and drafts at %s px",
  async (width) => {
    await page.viewport(width, 400);
    if (width === 1530) {
      container.style.zoom = "1.25";
      // CSS zoom scales this fixture, unlike browser zoom which reduces the
      // available CSS viewport. Keep its physical width inside the viewport.
      container.style.width = "80%";
    }
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.surface0;
    await act(async () =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <div style={columnStyle}>
            <CompleteToolbar compact custom />
          </div>
        </QueryClientProvider>,
      ),
    );
    const widthInput = page.getByTestId("studio-width");
    const heightInput = page.getByTestId("studio-height");
    const apply = page.getByTestId("studio-size-apply");
    const back = page.getByRole("button", { name: "Back", exact: true });
    const expand = page.getByRole("button", { name: "Expand preview", exact: true });
    for (const control of [widthInput, heightInput, apply, back, expand]) {
      await expect.element(control).toBeVisible();
      const bounds = control.element().getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);
    }
    if (width === 1530) {
      const center = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return rect.top + rect.height / 2;
      };
      expect(
        Math.abs(
          center(page.getByTestId("studio-custom-dimensions").element()) - center(back.element()),
        ),
      ).toBeLessThanOrEqual(1);
      expect(Math.abs(center(expand.element()) - center(back.element()))).toBeLessThanOrEqual(1);
    }
    await widthInput.fill("1616");
    await heightInput.fill("1080");
    await page.viewport(width === 390 ? 1530 : 390, 400);
    await expect.element(widthInput).toHaveValue("1616");
    await expect.element(heightInput).toHaveValue("1080");
    const resizedWidth = width === 390 ? 1530 : 390;
    for (const control of [widthInput, heightInput, apply, back, expand]) {
      // RN Web updates responsive controls after the browser resize event.
      await expect
        .poll(() => control.element().getBoundingClientRect().left)
        .toBeGreaterThanOrEqual(0);
      await expect
        .poll(() => control.element().getBoundingClientRect().right)
        .toBeLessThanOrEqual(resizedWidth);
    }
    await page.screenshot({
      path: `../../../../../../../output/preview-size-compact-20261017/custom-resized-from-${width}.png`,
    });
    await page.viewport(width, 400);
    await page.screenshot({
      path: `../../../../../../../output/preview-size-compact-20261017/complete-custom-${width}.png`,
    });
  },
);

test.each([320, 360, 390])(
  "zoomed compact toolbar wraps its actions inside %s px",
  async (width) => {
    await page.viewport(width, 500);
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.surface0;
    container.style.cssText = "display:flex;width:80%;zoom:1.25;";
    await act(async () =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <div style={columnStyle}>
            <CompleteToolbar compact custom />
          </div>
        </QueryClientProvider>,
      ),
    );
    const controls = page.getByTestId("preview-controls").element();
    for (const button of controls.querySelectorAll('[role="button"], button')) {
      const bounds = button.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);
    }
    await page.screenshot({
      path: `../../../../../../../output/preview-size-compact-20261017/zoomed-toolbar-${width}.png`,
    });
  },
);
