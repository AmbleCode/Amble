/** @vitest-environment jsdom */
import React from "react";
import { Text } from "react-native";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PaneProvider, type PaneContextValue } from "@/panels/pane-context";
import { workspaceRef } from "@/workspace/ref";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { nativePreviewPanelRegistration } from "./native-preview-tab";

const NativePreviewPanel = nativePreviewPanelRegistration.component;

const fixture = vi.hoisted(() => ({
  web: true,
  scripts: [] as { scriptName: string; lifecycle: string }[],
  createWorkspaceBrowser: vi.fn(() => ({ browserId: "guest-new" })),
  browserRecords: {} as Record<string, unknown>,
  setBrowserViewport: vi.fn(),
  projectId: "project-a" as string | undefined,
  nativeProps: vi.fn(),
  openFile: vi.fn(),
}));

vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return fixture.web;
  },
  get isNative() {
    return !fixture.web;
  },
  getIsElectron: () => false,
}));

vi.mock("@/desktop/browser/store", () => ({
  createWorkspaceBrowser: fixture.createWorkspaceBrowser,
  createFixedBrowserViewport: () => ({ width: 390, height: 844 }),
  getBrowserRecord: (browserId: string) => fixture.browserRecords[browserId] ?? null,
  useBrowserStore: {
    getState: () => ({ setBrowserViewport: fixture.setBrowserViewport }),
  },
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({ projectId: fixture.projectId, scripts: fixture.scripts }),
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: { getState: () => ({ layoutByWorkspace: {} }) },
  collectAllTabs: () => [],
}));
vi.mock("./use-preview-layout", () => ({
  useDetectedPreviewLayout: () => ({ layout: null, hasNative: false, hasScript: true }),
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
// The native screen is another owner's component; this suite checks the Script
// side's own allocation and start surface.
vi.mock("./native-preview-screen", () => ({
  NativePreviewScreen: (props: { autoStart?: boolean }) => {
    fixture.nativeProps(props);
    return <Text>native screen</Text>;
  },
}));
// The script surface is injected by the panel host in production.
vi.mock("./unified-preview", async () => {
  const actual = await vi.importActual<typeof import("./unified-preview")>("./unified-preview");
  return { ...actual, useUnifiedScriptSurface: () => null };
});

const service = {
  scriptName: "mobile",
  type: "service",
  lifecycle: "stopped",
  health: null,
  hostname: "localhost",
  port: 5173,
  proxyUrl: null,
  exitCode: null,
  terminalId: null,
};

/** The tab state the panel writes feeds the next render, like the real pane host. */
let currentState: JsonValue = {};

function paneContext(): PaneContextValue {
  return {
    workspace: workspaceRef("host-a", "workspace-a"),
    host: "main",
    tabId: "tab-1",
    target: { kind: "native_preview", previewId: "screen-1" },
    get state() {
      return currentState;
    },
    openTab: () => {},
    openPreferredTarget: () => {},
    closeCurrentTab: () => {},
    retargetCurrentTab: () => {},
    setCurrentTabState: (next) => {
      states.push(next);
      currentState = next;
    },
    openFileInWorkspace: fixture.openFile,
    openImportSheet: () => {},
  };
}

let states: JsonValue[] = [];

function mount(state: JsonValue) {
  states = [];
  currentState = state;
  return render(
    <PaneProvider value={paneContext()}>
      <NativePreviewPanel />
    </PaneProvider>,
  );
}

test("native diagnostics use the existing pane file owner with exact source coordinates", async () => {
  const view = mount({});
  await waitFor(() => expect(fixture.nativeProps).toHaveBeenCalled());
  const props = fixture.nativeProps.mock.lastCall![0] as {
    onOpenSource(location: { path: string; lineStart: number; columnStart: number }): void;
  };
  props.onOpenSource({ path: "ios/App.swift", lineStart: 9, columnStart: 4 });
  expect(fixture.openFile).toHaveBeenCalledWith({
    location: { path: "ios/App.swift", lineStart: 9, columnStart: 4 },
    disposition: "preferred",
  });
  view.unmount();
});

/** Applies the state the panel recorded and re-renders it, as the layout store does. */
async function settle(view: ReturnType<typeof mount>) {
  await act(async () => {
    view.rerender(
      <PaneProvider value={paneContext()}>
        <NativePreviewPanel />
      </PaneProvider>,
    );
  });
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  fixture.web = true;
  states = [];
  fixture.scripts = [service];
  fixture.projectId = "project-a";
  fixture.browserRecords = {};
  fixture.createWorkspaceBrowser.mockClear();
  fixture.createWorkspaceBrowser.mockReturnValue({ browserId: "guest-new" });
  fixture.setBrowserViewport.mockClear();
  fixture.nativeProps.mockClear();
  fixture.openFile.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("native clients keep the simulator surface without allocating an unsupported script guest", () => {
  fixture.web = false;
  const view = mount({ previewMode: "script", nativeLabel: "iPhone SE" });
  expect(view.getByText("native screen")).toBeTruthy();
  expect(view.queryByRole("button", { name: "Script" })).toBeNull();
  expect(fixture.createWorkspaceBrowser).not.toHaveBeenCalled();
  expect(fixture.nativeProps.mock.lastCall?.[0].autoStart).not.toBe(true);
});

test("a saved native tab reveals Native without allocating a script guest", () => {
  const view = mount({ nativeLabel: "iPhone SE" });
  expect(view.getByRole("button", { name: "Native" }).getAttribute("aria-selected")).toBe("true");
  expect(fixture.createWorkspaceBrowser).not.toHaveBeenCalled();
  expect(fixture.nativeProps.mock.lastCall?.[0].autoStart).not.toBe(true);
});

test("choosing Script allocates one guest in the truthful stopped state", async () => {
  const view = mount({ nativeLabel: "iPhone SE" });
  await act(async () => {
    view.getByRole("button", { name: "Script" }).click();
  });
  await settle(view);
  await waitFor(() => expect(fixture.createWorkspaceBrowser).toHaveBeenCalledTimes(1));
  expect(states.at(-1)).toMatchObject({
    scriptBrowserId: "guest-new",
    previewLayout: "script",
    awaitingStart: true,
  });
  expect(fixture.setBrowserViewport).toHaveBeenCalledWith("guest-new", {
    width: 390,
    height: 844,
  });
});

test("a recovered guest resumes a service this tab already started", async () => {
  mount({ previewMode: "script", serviceUrl: "http://localhost:5173" });
  await waitFor(() =>
    expect(fixture.createWorkspaceBrowser).toHaveBeenCalledWith({
      initialUrl: "http://localhost:5173",
    }),
  );
  expect(states.at(-1)).toMatchObject({
    scriptBrowserId: "guest-new",
    awaitingStart: false,
    serviceUrl: "http://localhost:5173",
  });
});

test("keeps an existing guest instead of allocating another", () => {
  fixture.browserRecords["guest-kept"] = { url: "about:blank" };
  mount({ previewMode: "script", scriptBrowserId: "guest-kept" });
  expect(fixture.createWorkspaceBrowser).not.toHaveBeenCalled();
  expect(states).toHaveLength(0);
});
