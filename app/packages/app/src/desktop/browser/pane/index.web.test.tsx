/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BrowserPane } from "./index.web";

const state = vi.hoisted(() => ({
  browsersById: {} as Record<string, { url: string; profilePartition: string }>,
  updateBrowser: vi.fn(),
  previewState: vi.fn(),
}));
vi.mock("@/desktop/browser/store", () => ({
  useBrowserStore: Object.assign((select: (value: typeof state) => unknown) => select(state), {
    getState: () => state,
  }),
}));
vi.mock("@/features/app-development/app-preview", () => ({
  getStudioPreviewBridge: () => ({
    state: state.previewState,
    renderedFrame: vi.fn(),
    renderedInput: vi.fn(),
  }),
  HostedRenderedViewer: () => <div data-testid="host-rendered-preview" />,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  useUnistyles: () => ({ theme: { colors: {} } }),
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
  state.browsersById = {
    browser: {
      url: `http://${"a".repeat(48)}.localhost:12345/`,
      profilePartition: "amble-private-viewer",
    },
  };
  state.previewState.mockResolvedValue({ state: "ready" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function pane() {
  return render(
    <BrowserPane browserId="browser" serverId="host" workspaceId="workspace" cwd={null} />,
  );
}
it("retains scripts and origin storage only for the isolated private preview origin", () => {
  const iframe = pane().getByTitle("Running app");
  expect(iframe.getAttribute("sandbox")).toBe(
    "allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox",
  );
  expect(new URL(iframe.getAttribute("src")!).origin).not.toBe(window.location.origin);
});
it("does not embed a normal or parent-origin URL", () => {
  state.browsersById.browser.url = window.location.href;
  expect(pane().queryByTitle("Running app")).toBeNull();
});
it("shows host-rendered frames without loading app DOM into the Amble browser", () => {
  state.browsersById.browser = {
    url: "about:blank",
    profilePartition: `amble-rendered-${"a".repeat(32)}`,
  };
  const view = pane();
  expect(view.getByTestId("host-rendered-preview")).toBeTruthy();
  expect(view.queryByTitle("Running app")).toBeNull();
});
it("ignores a rejected load check after the browser navigates to a new preview", async () => {
  let reject!: (error: Error) => void;
  state.previewState.mockReturnValue(
    new Promise((_resolve, rejectRequest) => {
      reject = rejectRequest;
    }),
  );
  const iframe = pane().getByTitle("Running app");
  fireEvent.load(iframe);
  state.browsersById.browser = {
    ...state.browsersById.browser,
    url: `http://${"b".repeat(48)}.localhost:12345/`,
  };
  await act(async () => reject(new Error("old preview disconnected")));
  expect(state.updateBrowser).not.toHaveBeenCalled();
});
it("marks the current preview disconnected when its load check fails", async () => {
  state.previewState.mockRejectedValue(new Error("disconnected"));
  const iframe = pane().getByTitle("Running app");
  await act(async () => fireEvent.load(iframe));
  expect(state.updateBrowser).toHaveBeenCalledWith("browser", {
    isLoading: false,
    lastError: "PREVIEW_DISCONNECTED",
  });
});
