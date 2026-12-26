import { act, createElement, type ElementType, type ReactNode } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { utils, write } from "xlsx";
import { i18n } from "@/i18n/i18next";
import { workspaceRef } from "@/workspace/ref";
import { FilePane } from "@/file-pane/pane";
import { RetainedPanel } from "@/components/retained-panel";
import {
  PaneProvider,
  PaneFocusProvider,
  createPaneFocusContextValue,
  type PaneContextValue,
} from "@/panels/pane-context";
import { SpreadsheetPreview } from "./preview";
import { styledWorkbookFixture, styledOdsFixture } from "./layout-fixtures";
import { unzipSync, zipSync, strToU8 } from "fflate";
import type { FileReadResult } from "@getpaseo/client/internal/daemon-client";
import type { Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => {
  const readFile = vi.fn();
  return {
    filePanelAssociations: {},
    readFile,
    // The source view reads through the revision-aware call; the same bytes answer it.
    readFileConditional: async (cwd: string, path: string) => ({
      status: "modified" as const,
      ...(await readFile(cwd, path)),
    }),
    subscribeFile: vi.fn(),
    dark: false,
    enlarged: false,
    spreadsheetEditing: false,
    confirm: vi.fn(),
    writeFile: vi.fn(),
    clipboard: vi.fn(),
  };
});
vi.mock("@/stores/session-store", async () => {
  const sessionState = () => ({
    sessions: {
      test: {
        client: fixture,
        agentStreamHead: new Map(),
        agentStreamTail: new Map(),
        workspaces: new Map([["workspace", { workspaceDirectory: "/project" }]]),
        serverInfo: {
          features: {
            workspaceFileEditing: true,
            fileByteWrites: fixture.spreadsheetEditing,
            workspaceSpreadsheetEditing: fixture.spreadsheetEditing,
          },
        },
      },
    },
  });
  return {
    ...(await vi.importActual("@/stores/session-store")),
    // The draft store's attachment GC reads the store imperatively.
    useSessionStore: Object.assign((select: (s: unknown) => unknown) => select(sessionState()), {
      getState: sessionState,
    }),
  };
});
vi.mock("@/hooks/use-app-visible", () => ({
  useAppVisible: () => true,
  useAppActivelyVisible: () => true,
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { vimKeybindings: false, filePanelAssociations: fixture.filePanelAssociations },
  }),
}));
vi.mock("@/plugins/registry", () => {
  const none: never[] = []; // Stable identity: hooks returning a fresh array every render loop.
  return {
    pluginRegistry: { getSnapshot: () => none, subscribe: () => () => undefined },
    useInstalledPlugins: () => none,
    useInstalledPlugin: () => null,
    usePluginCatalogStatus: () => "ready",
    usePluginInstallations: () => none,
  };
});
// The shared stub renders nothing; saved charts must paint real SVG nodes in Chromium.
vi.mock("react-native-svg", async () => {
  const { createElement: createReactElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: { children?: ReactNode } & Record<string, unknown>) =>
      createReactElement(tag, props, children);
  return {
    default: host("svg"),
    Svg: host("svg"),
    Circle: host("circle"),
    Defs: host("defs"),
    G: host("g"),
    Image: host("image"),
    Line: host("line"),
    LinearGradient: host("linearGradient"),
    Mask: host("mask"),
    Path: host("path"),
    Polyline: host("polyline"),
    Rect: host("rect"),
    Stop: host("stop"),
    SvgXml: host("svg"),
    Text: host("text"),
  };
});
vi.mock("expo-clipboard", () => ({ setStringAsync: fixture.clipboard }));
vi.mock("expo-file-system", () => ({ File: vi.fn(), Directory: vi.fn(), Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("expo-sharing", () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: () => vi.fn() }));
vi.mock("@/features/file-previews/local-video-preview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/file-previews/local-video-preview")>()),
  isVideoFilePath: () => false,
  isImageFilePath: () => false,
  LocalVideoViewer: () => null,
  useLocalVideoSource: () => ({ status: "blocked" }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture,
  useHostRuntimeConnectionStatus: () => "online",
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
  useHosts: () => [],
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/attachments/use-attachment-preview-url", () => ({
  useAttachmentPreviewUrl: () => null,
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => crypto.randomUUID(),
  getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: vi.fn(),
  digest: vi.fn(),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  function theme() {
    const current = fixture.dark ? darkTheme : lightTheme;
    return fixture.enlarged
      ? { ...current, fontSize: { ...current.fontSize, base: 24, sm: 20 } }
      : current;
  }
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: theme },
    withUnistyles: (Component: ElementType, mappings?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, {
          ...mappings?.(theme()),
          ...props,
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: Theme) => object)) => {
        if (typeof styles !== "function") return styles;
        const result = {};
        for (const key of Object.keys(styles(theme())))
          Object.defineProperty(result, key, {
            enumerable: true,
            get: () => (styles(theme()) as Record<string, unknown>)[key],
          });
        return result;
      },
    },
  };
});

function bytes() {
  const book = utils.book_new();
  const sheet = utils.aoa_to_sheet([
    ["Item", "Cost", "Note"],
    [
      "Tea",
      12.5,
      "Long text that can be read in full after selecting the cell. <script>unsafe()</script>",
    ],
  ]);
  sheet.B2.z = "$0.00";
  sheet.B2.f = "6.25*2";
  sheet["!cols"] = [{ wch: 22 }, { wch: 15 }, { wch: 38 }];
  utils.book_append_sheet(book, sheet, "Household expenses — Q4 budget");
  const second = utils.aoa_to_sheet(Array.from({ length: 140 }, (_, i) => [`Record ${i + 1}`, i]));
  utils.book_append_sheet(book, second, "Inventory");
  utils.book_append_sheet(book, utils.aoa_to_sheet([]), "Empty");
  return new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
}
function file(path = "report.xlsx"): FileReadResult {
  const data = bytes();
  return {
    bytes: data,
    kind: "binary",
    mime: "application/octet-stream",
    path,
    size: data.length,
    revision: "sheet-1",
    modifiedAt: "2026-10-04T00:00:00Z",
  };
}
function pane(path = "report.xlsx", active = true) {
  if (!locations.has(path)) locations.set(path, { path });
  return (
    <div style={paneStyle}>
      <PaneProvider value={paneContext}>
        <PaneFocusProvider value={paneFocus}>
          <RetainedPanel active={active}>
            <FilePane
              serverId="test"
              workspaceRoot="/project"
              location={locations.get(path)!}
              navigationRevision={0}
            />
          </RetainedPanel>
        </PaneFocusProvider>
      </PaneProvider>
    </div>
  );
}
const paneStyle = { height: "100vh", display: "flex", flexDirection: "column" } as const;

function savedLayoutFrame(workbookBytes: Uint8Array, active = true, filename = "rich.xlsx") {
  return (
    <div style={paneStyle}>
      <RetainedPanel active={active}>
        <SpreadsheetPreview bytes={workbookBytes} filename={filename} />
      </RetainedPanel>
    </div>
  );
}
test("saved layout paints authored styles, merged geometry, local media and cached charts while retaining selection", async () => {
  await page.viewport(1200, 900);
  await i18n.changeLanguage("en");
  const original = styledWorkbookFixture();
  const view = render(savedLayoutFrame(original));
  await expect
    .element(page.getByRole("button", { name: "A1: Saved layout", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  const merged = page.getByTestId("saved-cell-A1");
  await expect.element(merged).toBeVisible();
  expect(view.queryByTestId("saved-cell-B1")).toBeNull();
  expect(merged.element().getBoundingClientRect().width).toBeCloseTo(325, 0);
  expect(merged.element().getBoundingClientRect().height).toBeCloseTo(48, 0);
  const title = merged.element().querySelector('[dir="auto"]');
  if (!(title instanceof HTMLElement)) throw new Error("Saved title is missing");
  expect(getComputedStyle(title).fontStyle).toBe("italic");
  expect(getComputedStyle(title).fontWeight).toBe("700");
  expect(getComputedStyle(title).fontSize).toBe("24px");
  expect(getComputedStyle(title).textAlign).toBe("center");
  expect(getComputedStyle(merged.element()).backgroundColor).toBe("rgb(255, 221, 136)");
  const picture = page.getByTestId("saved-drawing-xl/drawings/drawing1.xml:0");
  await expect.element(picture).toBeInTheDocument();
  expect(picture.element().getBoundingClientRect().width).toBeCloseTo(120, 0);
  await expect.poll(() => picture.element().querySelector("img")?.naturalWidth).toBeGreaterThan(0);
  await expect
    .element(page.getByRole("img", { name: "Saved chart: Quarterly saved results", exact: true }))
    .toBeInTheDocument();
  expect(
    page
      .getByRole("img", { name: "Saved chart: Quarterly saved results", exact: true })
      .element()
      .querySelectorAll("svg rect,svg path,svg polyline").length,
  ).toBeGreaterThan(0);
  await page.getByTestId("saved-cell-C2").click();
  await expect.element(page.getByTestId("spreadsheet-name-box")).toHaveValue("C2");
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "C2: $1,200.50", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  expect(fixture.writeFile).not.toHaveBeenCalled();
});
test("layout hides heavy DOM and retains mode, selected cell and scroll; new source resets", async () => {
  await page.viewport(390, 844);
  await i18n.changeLanguage("en");
  const parts = unzipSync(styledWorkbookFixture());
  const sheetXml = new TextDecoder().decode(parts["xl/worksheets/sheet1.xml"]);
  parts["xl/worksheets/sheet1.xml"] = strToU8(
    sheetXml
      .replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:C50"/>')
      .replace(
        "</sheetData>",
        '<row r="50"><c r="A50" t="str"><v>Lower saved row</v></c></row></sheetData>',
      ),
  );
  const original = zipSync(parts);
  const view = render(savedLayoutFrame(original));
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await expect.element(page.getByTestId("saved-cell-C2")).toBeInTheDocument();
  await page.getByTestId("saved-cell-C2").click();
  await expect.element(page.getByTestId("saved-cell-C2")).toHaveAttribute("aria-pressed", "true");
  const scroll = page.getByTestId("spreadsheet-layout-scroll").element();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    await act(async () => {
      scroll.scrollTop = 100;
      scroll.dispatchEvent(new Event("scroll"));
    });
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight + 100);
    expect(scroll.scrollTop).toBeGreaterThan(50);
    view.rerender(savedLayoutFrame(original, false));
    expect(view.queryByTestId("spreadsheet-saved-layout")).toBeNull();
    expect(view.container.querySelectorAll("img,svg")).toHaveLength(0);
    // RN Web's deferred scroll-end callback reads the detached node as zero.
    // Deliver it while hidden, before the retained owner is mounted again.
    await act(async () => vi.runOnlyPendingTimers());
  } finally {
    vi.useRealTimers();
  }
  view.rerender(savedLayoutFrame(original));
  await expect.element(page.getByTestId("saved-cell-C2")).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => page.getByTestId("spreadsheet-layout-scroll").element().scrollTop)
    .toBeGreaterThan(50);
  view.rerender(savedLayoutFrame(styledOdsFixture(), true, "new.ods"));
  await expect
    .element(page.getByRole("button", { name: "A1: ODS saved title", exact: true }))
    .toBeVisible();
  expect(view.queryByTestId("spreadsheet-saved-layout")).toBeNull();
  expect(view.container.textContent).not.toContain("Quarterly saved results");
});
test("unsafe layout media denies without hiding the original saved values or save owners", async () => {
  await i18n.changeLanguage("en");
  const original = styledWorkbookFixture({ oversizedImage: true });
  const view = render(savedLayoutFrame(original));
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("SPREADSHEET_LAYOUT_LIMIT");
  expect(view.queryByTestId("spreadsheet-saved-layout")).toBeNull();
  expect(view.container.querySelectorAll("img,svg")).toHaveLength(0);
  await expect
    .element(page.getByRole("button", { name: "A1: Saved layout", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  expect(fixture.writeFile).not.toHaveBeenCalled();
});
const locations = new Map<string, { path: string }>();
const noop = () => {};
function expectToolbarControlsSeparate() {
  const toolbar = page.getByTestId("reader-toolbar").element();
  const [identity, tools] = toolbar.querySelector('[role="toolbar"]')!.children;
  const labels = [...identity.children].map((node) => node.getBoundingClientRect());
  const buttons = [...tools.querySelectorAll('button,[role="button"]')]
    .map((node) => node.getBoundingClientRect())
    .filter((bounds) => bounds.width > 0 && bounds.height > 0);
  for (const label of labels) {
    for (const button of buttons) {
      expect(
        label.right <= button.left ||
          label.left >= button.right ||
          label.bottom <= button.top ||
          label.top >= button.bottom,
      ).toBe(true);
    }
  }
}
const paneContext: PaneContextValue = {
  workspace: workspaceRef("test", "workspace"),
  host: "main",
  tabId: "file",
  target: { kind: "file", path: "report.csv" },
  openTab: noop,
  openPreferredTarget: noop,
  closeCurrentTab: noop,
  retargetCurrentTab: noop,
  setCurrentTabState: noop,
  openFileInWorkspace: noop,
  openImportSheet: noop,
};
const paneFocus = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });
beforeEach(() => {
  fixture.subscribeFile.mockImplementation(async (target: { cwd: string; path: string }) => ({
    initial: {
      ...target,
      status: "ready",
      kind: "binary",
      mimeType: "application/octet-stream",
      size: 0,
      modifiedAt: "2026-10-04T00:00:00Z",
    },
    unsubscribe: async () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.dark = false;
  fixture.enlarged = false;
  fixture.spreadsheetEditing = false;
  vi.restoreAllMocks();
});

test("goes to a range, retains invalid input, copies saved values and finds across worksheets", async () => {
  await page.viewport(390, 844);
  await i18n.changeLanguage("en");
  fixture.readFile.mockResolvedValue(file());
  const view = render(pane());
  const address = page.getByTestId("spreadsheet-name-box");
  await address.fill("B2:C2");
  await page.getByRole("button", { name: "Go to cell or range", exact: true }).click();
  await expect
    .element(page.getByText(/Saved values · Count 2 · Sum 12.5 · Average 12.5/))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "B2: $12.50", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Copy selected cells", exact: true }).click();
  await expect
    .poll(() => fixture.clipboard.mock.calls[0]?.[0])
    .toBe(
      "$12.50\tLong text that can be read in full after selecting the cell. <script>unsafe()</script>",
    );
  await address.fill("A1:B");
  await page.getByRole("button", { name: "Go to cell or range", exact: true }).click();
  await expect.element(address).toHaveValue("A1:B");
  view.rerender(pane("report.xlsx", false));
  expect(document.querySelector('[data-testid="spreadsheet-preview"]')).toBeNull();
  view.rerender(pane());
  await expect.element(address).toHaveValue("A1:B");
  await expect.element(page.getByRole("alert")).toHaveTextContent("Enter a cell or range");
  await expect
    .element(page.getByRole("button", { name: "B2: $12.50", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await address.fill("Inventory!B139");
  await page.getByRole("button", { name: "Go to cell or range", exact: true }).click();
  await expect
    .element(page.getByRole("tab", { name: "Inventory", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await expect.element(page.getByRole("button", { name: "B139: 138", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("textbox", { name: "Find in document", exact: true }).fill("Record 13");
  await expect
    .element(page.getByRole("button", { name: "A13: Record 13", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Next match", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "A130: Record 130", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "A130: Record 130", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await page.getByRole("textbox", { name: "Find in document", exact: true }).fill("Tea");
  await expect.element(page.getByRole("button", { name: "A2: Tea", exact: true })).toBeVisible();
  view.rerender(pane("report.xlsx", false));
  expect(document.querySelector('[data-testid="spreadsheet-preview"]')).toBeNull();
  view.rerender(pane());
  await expect
    .element(page.getByRole("textbox", { name: "Find in document", exact: true }))
    .toHaveValue("Tea");
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});

test("uses grid keyboard ranges and copy without changing worksheet cell values", async () => {
  await page.viewport(1440, 900);
  await i18n.changeLanguage("en");
  fixture.readFile.mockResolvedValue(file());
  render(pane());
  const cell = page.getByRole("button", { name: "B2: $12.50", exact: true });
  await cell.click();
  (cell.element() as HTMLElement).focus();
  const { userEvent } = await import("vitest/browser");
  await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
  await expect.element(page.getByTestId("spreadsheet-name-box")).toHaveValue("B2:C2");
  await userEvent.keyboard("{Control>}c{/Control}");
  await expect.poll(() => fixture.clipboard.mock.calls[0]?.[0]).toContain("$12.50\tLong text");
  expect(fixture.writeFile).not.toHaveBeenCalled();
  const tab = page.getByRole("tab", { name: "Household expenses — Q4 budget", exact: true });
  (tab.element() as HTMLElement).focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect
    .element(page.getByRole("tab", { name: "Inventory", exact: true }))
    .toHaveAttribute("aria-selected", "true");
});

test("edits and saves XLSX in the real pane, retains drafts across worksheets/hidden tabs and renders compact", async () => {
  await page.viewport(390, 844);
  await i18n.changeLanguage("en");
  fixture.spreadsheetEditing = true;
  const original = file();
  fixture.readFile.mockResolvedValue(original);
  fixture.writeFile.mockImplementation(async (input) => {
    const { toByteArray } = await import("base64-js");
    const savedBytes = toByteArray(input.content);
    fixture.readFile.mockResolvedValue({
      ...original,
      bytes: savedBytes,
      size: savedBytes.length,
      revision: "sheet-2",
    });
    return { status: "written", size: savedBytes.length, modifiedAt: "later", revision: "sheet-2" };
  });
  const view = render(pane());
  await page.getByRole("button", { name: "B2: $12.50", exact: true }).click();
  await page.getByRole("textbox", { name: "Cell B2 value or formula", exact: true }).fill("19.25");
  await page.getByRole("tab", { name: "Inventory", exact: true }).click();
  view.rerender(pane("report.xlsx", false));
  view.rerender(pane());
  await expect.poll(() => fixture.readFile.mock.calls.length).toBe(2);
  await page.getByRole("tab", { name: "Household expenses — Q4 budget", exact: true }).click();
  await page.getByRole("button", { name: "B2: $19.25", exact: true }).click();
  await expect
    .element(page.getByRole("textbox", { name: "Cell B2 value or formula", exact: true }))
    .toHaveValue("19.25");
  await expect.element(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "../../../../../../../output/xlsx-editing-20261006/compact-edit.png",
  });
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.element(page.getByText("Editable", { exact: true })).toBeVisible();
  expect(fixture.writeFile).toHaveBeenCalledWith(
    expect.objectContaining({
      cwd: "/project",
      path: "report.xlsx",
      expectedRevision: "sheet-1",
      contentEncoding: "xlsx-base64",
    }),
  );
  expect(fixture.writeFile).toHaveBeenCalledTimes(1);
});

test("preserves conflict drafts and requires confirmation before Reload discards them", async () => {
  await page.viewport(1440, 900);
  await i18n.changeLanguage("en");
  fixture.spreadsheetEditing = true;
  fixture.readFile.mockResolvedValue(file());
  fixture.writeFile.mockResolvedValue({
    status: "conflict",
    version: { status: "missing", cwd: "/project", path: "report.xlsx" },
  });
  render(pane());
  const input = page.getByRole("textbox", { name: "Cell A1 value or formula", exact: true });
  await input.fill("Revised budget");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("SPREADSHEET_CONFLICT");
  await expect.element(input).toHaveValue("Revised budget");
  await expect
    .element(page.getByRole("button", { name: "Save changes", exact: true }))
    .toBeDisabled();
  fixture.confirm.mockResolvedValueOnce(false);
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await expect.element(input).toHaveValue("Revised budget");
  await page.screenshot({
    path: "../../../../../../../output/xlsx-editing-20261006/desktop-conflict.png",
  });
  fixture.confirm.mockResolvedValueOnce(true);
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await expect.element(input).toHaveValue("Item");
  expect(fixture.confirm).toHaveBeenCalledTimes(2);
});

test("opens a workbook through scoped file reads without an editor or agent, switches worksheets and pages", async () => {
  await page.viewport(1440, 900);
  await i18n.changeLanguage("en");
  fixture.readFile.mockResolvedValue(file());
  render(pane());
  await expect.element(page.getByRole("button", { name: "B2: $12.50", exact: true })).toBeVisible();
  expect(fixture.readFile).toHaveBeenCalledWith(
    "/project",
    "report.xlsx",
    undefined,
    8 * 1024 * 1024,
  );
  expect(document.querySelector(".cm-editor")).toBeNull();
  await page.getByRole("button", { name: /^C2:/ }).click();
  await expect
    .element(page.getByTestId("spreadsheet-selection"))
    .toHaveTextContent("<script>unsafe()</script>");
  expect(document.querySelector("script[src*=unsafe]")).toBeNull();
  await page.screenshot({
    path: "../../../../../../../output/spreadsheet-preview-20261004/desktop.png",
  });
  await page.getByRole("tab", { name: "Inventory", exact: true }).click();
  await page.getByRole("button", { name: "Next rows", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "A101: Record 101", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Previous rows", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "A1: Record 1", exact: true }))
    .toBeVisible();
  await page.getByRole("tab", { name: "Empty", exact: true }).click();
  await expect.element(page.getByText("This worksheet is empty.")).toBeVisible();
});

test("keeps the worksheet across hidden tab refreshes and removes bytes after a denied refresh", async () => {
  fixture.spreadsheetEditing = true;
  await i18n.changeLanguage("en");
  fixture.readFile.mockResolvedValue(file());
  const view = render(pane());
  await expect.element(page.getByRole("tab", { name: "Inventory", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Inventory", exact: true }).click();
  view.rerender(pane("report.xlsx", false));
  view.rerender(pane());
  await expect.poll(() => fixture.readFile.mock.calls.length).toBe(2);
  await expect
    .element(page.getByRole("tab", { name: "Inventory", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  view.rerender(pane("report.xlsx", false));
  fixture.readFile.mockRejectedValueOnce(new Error("Access revoked"));
  view.rerender(pane());
  await expect.element(page.getByText("Access revoked")).toBeVisible();
  expect(document.querySelector('[data-testid="spreadsheet-preview"]')).toBeNull();
});

test("ignores a late read after changing files and reports malformed workbooks", async () => {
  await i18n.changeLanguage("en");
  let finish!: (value: FileReadResult) => void;
  fixture.readFile.mockImplementationOnce(
    () =>
      new Promise<FileReadResult>((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(pane());
  await expect
    .poll(() => fixture.readFile.mock.calls.map(([cwd, path]) => [cwd, path]))
    .toEqual([["/project", "report.xlsx"]]);
  fixture.readFile.mockRejectedValueOnce(new Error("Second file denied"));
  view.rerender(pane("private.xlsx"));
  await expect.element(page.getByText("Second file denied")).toBeVisible();
  await act(async () => finish(file()));
  expect(document.querySelector('[data-testid="spreadsheet-preview"]')).toBeNull();
  fixture.readFile.mockResolvedValue({
    ...file("broken.xlsx"),
    bytes: new Uint8Array([1, 2, 3]),
    size: 3,
  });
  view.rerender(pane("broken.xlsx"));
  await expect.element(page.getByText("SPREADSHEET_LOAD_FAILED", { exact: true })).toBeVisible();
});

test("keeps narrow dark layouts with translated enlarged text inside the pane", async () => {
  fixture.spreadsheetEditing = true;
  await page.viewport(390, 844);
  await i18n.changeLanguage("fr");
  fixture.dark = true;
  fixture.enlarged = true;
  fixture.readFile.mockResolvedValue(file());
  render(pane());
  await expect.element(page.getByTestId("spreadsheet-preview")).toBeVisible();
  await page.getByRole("tab", { name: "Inventory", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Lignes suivantes", exact: true }))
    .toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  expectToolbarControlsSeparate();
  await page.screenshot({
    path: "../../../../../../../output/xlsx-editing-20261006/compact-dark.png",
  });
});

test("keeps compact workbook metadata separate from find, zoom and download", async () => {
  await page.viewport(390, 844);
  await i18n.changeLanguage("en");
  fixture.readFile.mockResolvedValue(file("budget.numbers"));
  render(pane("budget.numbers"));
  await expect.element(page.getByTestId("spreadsheet-preview")).toBeVisible();
  expectToolbarControlsSeparate();
  await expect.element(page.getByRole("button", { name: "Find", exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Zoom (100%)", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Download budget.numbers", exact: true }))
    .toBeVisible();
});

test("keeps CSV source editing and an unsaved draft mounted while switching presentations", async () => {
  await i18n.changeLanguage("en");
  const content = "Item,Amount\nTea,12.50";
  const data = new TextEncoder().encode(content);
  const result = {
    ...file("report.csv"),
    bytes: data,
    kind: "text" as const,
    content,
    size: data.length,
    mime: "text/csv",
  };
  fixture.readFile.mockResolvedValue(result);
  fixture.subscribeFile.mockResolvedValue({
    initial: {
      status: "ready",
      cwd: "/project",
      path: "report.csv",
      kind: "text",
      mimeType: "text/csv",
      size: data.length,
      modifiedAt: result.modifiedAt,
      revision: result.revision,
    },
    unsubscribe: vi.fn(),
  });
  fixture.writeFile.mockImplementation(() => new Promise(() => {}));
  render(pane("report.csv"));
  await expect.element(page.getByRole("button", { name: "B2: 12.50", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect.element(page.getByTestId("file-source-editor")).toBeVisible();
  const editor = document.querySelector(".cm-content") as HTMLElement;
  editor.focus();
  const { userEvent } = await import("vitest/browser");
  await userEvent.keyboard("{Control>}{End}{/Control} Draft");
  expect(editor.textContent).toContain("Draft");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect.element(page.getByTestId("spreadsheet-preview")).toBeVisible();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  expect(document.querySelector(".cm-content")).toBe(editor);
  expect(editor.textContent).toContain("Draft");
});

test("resets worksheet selection when new bytes replace a workbook with the same filename", async () => {
  await i18n.changeLanguage("en");
  const original = bytes();
  const view = render(
    <div style={paneStyle}>
      <SpreadsheetPreview bytes={original} filename="budget.xlsx" />
    </div>,
  );
  await page.getByRole("tab", { name: "Inventory", exact: true }).click();
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Updated contents"]]), "Updated");
  const updated = new Uint8Array(write(book, { bookType: "xlsx", type: "array" }));
  view.rerender(
    <div style={paneStyle}>
      <SpreadsheetPreview bytes={updated} filename="budget.xlsx" />
    </div>,
  );
  await expect
    .element(page.getByRole("button", { name: "A1: Updated contents", exact: true }))
    .toBeVisible();
});

test("inspects formulas, zooms the grid and downloads the original workbook on this device", async () => {
  await page.viewport(1440, 900);
  await i18n.changeLanguage("en");
  const original = file();
  fixture.readFile.mockResolvedValue(original);
  render(pane());
  const cell = page.getByRole("button", { name: "B2: $12.50", exact: true });
  await cell.click();
  await expect.element(page.getByTestId("spreadsheet-selection")).toHaveTextContent("=6.25*2");
  const before = cell.element().getBoundingClientRect().width;
  await page.getByRole("button", { name: "Zoom (100%)", exact: true }).click();
  await page.getByRole("option", { name: "150%", exact: true }).click();
  await expect.poll(() => cell.element().getBoundingClientRect().width).toBeGreaterThan(before);
  let downloaded!: Promise<ArrayBuffer>;
  let filename = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      filename = this.download;
      downloaded = fetch(this.href).then((response) => response.arrayBuffer());
    },
  );
  await page.getByRole("button", { name: "Download report.xlsx", exact: true }).click();
  expect(filename).toBe("report.xlsx");
  expect(Array.from(new Uint8Array(await downloaded))).toEqual(Array.from(original.bytes));
  expect(fixture.readFile).toHaveBeenCalledTimes(1);
  await expect.element(page.getByText("Download sent to your browser")).toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/spreadsheet-preview-20261004/zoom-and-download.png",
  });
});
