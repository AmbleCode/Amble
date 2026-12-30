import React from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import type { Theme } from "@/styles/theme";
import { darkTheme } from "@/styles/theme";
import { PreviewStartPanel } from "./start-app";
import { usePreviewDefaultScripts } from "./default-script";
import { previewProjectKey } from "./targets/model";
import { RetainedPanelActivity } from "@/components/retained-panel";

const fixture = vi.hoisted(() => ({
  control: vi.fn(),
  start: vi.fn(),
  scripts: [] as WorkspaceScriptPayload[],
  connected: true,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => runtimeClient,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeSnapshot: () => ({ activeConnection: null }),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => false }));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({
    projectId: "project-a",
    name: "Harbor workspace",
    scripts: fixture.scripts,
  }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: vi.fn() }));
vi.mock("./startup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./startup")>()),
  startProjectPreview: fixture.start,
}));
vi.mock("./terminal-placement", () => ({ revealPreviewTerminal: vi.fn() }));
// The start panel's own presentation is under test; its toolbar has separate suites and
// reaches host, pane and diagnosis modules this fixture does not provide.
vi.mock("./toolbar", () => ({ StudioToolbar: () => null }));
// Render the production graphic's SVG primitives instead of the harness's null stub.
vi.mock("react-native-svg", () => ({
  default: "svg",
  Circle: "circle",
  Path: "path",
  Rect: "rect",
}));
// The browser harness normally substitutes incomplete theme tokens. Keep the
// production dark palette, typography, controls and layout for these captures.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (styles: object | ((theme: Theme, rt: { breakpoint: string }) => object)) =>
        typeof styles === "function"
          ? styles(theme, { breakpoint: window.innerWidth < 500 ? "xs" : "md" })
          : styles,
    },
    useUnistyles: () => ({ theme, rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" } }),
    withUnistyles: (Component: React.ElementType) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme, rt: { breakpoint: string }) => object;
      }) {
        return (
          <Component
            {...props}
            {...uniProps?.(theme, { breakpoint: window.innerWidth < 500 ? "xs" : "md" })}
          />
        );
      },
  };
});

const runtimeClient = { nativePreview: { control: fixture.control } };

const emptyInventory = {
  ok: true,
  inventory: { targets: [], requirements: [], setupRequired: false },
};
const nativeInventory = {
  ok: true,
  inventory: {
    targets: [{ id: "ios-app", platform: "ios", label: "iOS app", variants: [], schemes: ["App"] }],
    requirements: [{ id: "xcode", label: "Xcode", status: "ready" }],
    setupRequired: false,
  },
};
const output = "../../../../../../../output/preview-autostart-20261002/ui/script-start";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

beforeEach(async () => {
  await usePreviewDefaultScripts.persist.rehydrate();
  usePreviewDefaultScripts.setState({ byProject: {} });
  fixture.control.mockReset().mockResolvedValue(emptyInventory);
  fixture.start.mockReset().mockResolvedValue({
    scriptName: "mobile",
    type: "service",
    port: 5173,
    hostname: "localhost",
    lifecycle: "running",
    health: "healthy",
  });
  fixture.scripts = [
    {
      scriptName: "mobile",
      type: "service",
      lifecycle: "stopped",
      health: null,
      hostname: "localhost",
      port: 5173,
      proxyUrl: null,
      exitCode: null,
      terminalId: null,
    },
  ];
  fixture.connected = true;
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.surface0;
});
afterEach(cleanup);

async function mount(
  width: number,
  height: number,
  props: Partial<React.ComponentProps<typeof PreviewStartPanel>> = {},
) {
  await page.viewport(width, height);
  const onStarted = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = `display:flex;flex-direction:column;width:${width}px;height:${height}px;background:${darkTheme.colors.surface0}`;
  document.body.append(container);
  const view = render(
    <PreviewStartPanel
      serverId="host-a"
      workspaceId="workspace-a"
      onStarted={onStarted}
      {...props}
    />,
    { container },
  );
  return { ...view, onStarted };
}

function assertCentered(view: ReturnType<typeof render>) {
  const panel = view.getByTestId("preview-start-panel").getBoundingClientRect();
  const graphic = view.container
    .querySelector('svg[viewBox="0 0 240 200"]')!
    .getBoundingClientRect();
  const button = view.getByTestId("preview-start-app").getBoundingClientRect();
  expect(
    Math.abs((graphic.left + graphic.right) / 2 - (panel.left + panel.right) / 2),
  ).toBeLessThan(1);
  expect(Math.abs((graphic.top + button.bottom) / 2 - (panel.top + panel.bottom) / 2)).toBeLessThan(
    35,
  );
  expect(button.bottom).toBeLessThanOrEqual(panel.bottom);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

test.each([
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
])(
  "keeps the Script start action centered and explicit at $width px",
  async ({ width, height }) => {
    const view = await mount(width, height);
    assertCentered(view);
    expect(view.queryByRole("button", { name: "Start native preview" })).toBeNull();
    expect(view.queryByTestId("native-preview-start-panel")).toBeNull();
    expect(fixture.control).not.toHaveBeenCalled();
    expect(fixture.start).not.toHaveBeenCalled();
    await page.screenshot({ path: `${output}/stopped-${width}.png` });
    await page.getByRole("button", { name: "Start preview", exact: true }).click();
    await expect
      .poll(() => view.onStarted.mock.calls)
      .toEqual([["http://localhost:5173", "mobile"]]);
  },
);

test("keeps native inspection and controls with the Native side", async () => {
  fixture.control.mockResolvedValue(nativeInventory);
  const view = await mount(1280, 800);
  await expect
    .element(page.getByRole("button", { name: "Start preview", exact: true }))
    .toBeEnabled();
  expect(fixture.control).not.toHaveBeenCalled();
  expect(view.queryByText("Checking native preview...")).toBeNull();
  expect(view.queryByRole("button", { name: "Start native preview" })).toBeNull();
  assertCentered(view);
});

test("keeps Script startup reachable with a long service name in a short narrow pane", async () => {
  fixture.control.mockResolvedValue(nativeInventory);
  fixture.scripts[0]!.scriptName = "mobile-app-with-a-long-but-readable-service-name";
  const view = await mount(320, 360);
  await expect
    .element(page.getByRole("button", { name: "Start preview", exact: true }))
    .toBeEnabled();
  view.getByTestId("preview-start-app").scrollIntoView({ block: "nearest" });
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  const button = view.getByTestId("preview-start-app").getBoundingClientRect();
  expect(button.top).toBeGreaterThanOrEqual(0);
  expect(button.bottom).toBeLessThanOrEqual(360);
  await page.screenshot({ path: `${output}/long-name-320.png` });
  await page.getByRole("button", { name: "Start preview", exact: true }).click();
  await expect.poll(() => view.onStarted.mock.calls.length).toBe(1);
});

test("explains how to switch to Native when no Script service is configured", async () => {
  fixture.control.mockResolvedValue(nativeInventory);
  fixture.scripts = [];
  const view = await mount(390, 844);
  expect(view.queryByTestId("preview-start-app")).toBeNull();
  expect(view.getByText("No preview script yet")).toBeTruthy();
  const settingsButton = view.getByTestId("preview-start-open-settings");
  expect(getComputedStyle(settingsButton).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  await expect
    .element(page.getByRole("button", { name: "Open Project settings", exact: true }))
    .toBeEnabled();
  expect(view.queryByRole("button", { name: "Start native preview" })).toBeNull();
  expect(fixture.control).not.toHaveBeenCalled();
  expect(fixture.start).not.toHaveBeenCalled();
  await page.screenshot({ path: `${output}/no-service-390.png` });
});

test("disables Script startup when disconnected without starting native inspection", async () => {
  fixture.control.mockResolvedValue({ ok: false, code: "NATIVE_TARGET_DENIED" });
  fixture.connected = false;
  const view = await mount(390, 844);
  await expect
    .element(page.getByRole("button", { name: "Start preview", exact: true }))
    .toBeDisabled();
  expect(view.queryByRole("alert")).toBeNull();
  expect(fixture.control).not.toHaveBeenCalled();
  expect(fixture.start).not.toHaveBeenCalled();
  expect(view.onStarted).not.toHaveBeenCalled();
});

test("keeps Script start failures visible and allows retry", async () => {
  fixture.start.mockRejectedValueOnce(new Error("PREVIEW_START_FAILED: Retry starting the app."));
  const view = await mount(390, 844);
  const button = page.getByRole("button", { name: "Start preview", exact: true });
  await button.click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("Retry starting the app.");
  expect(view.getByTestId("preview-start-error-code")).toHaveTextContent("PREVIEW_START_FAILED");
  expect(view.onStarted).not.toHaveBeenCalled();
  await expect.element(button).toBeEnabled();
  await button.click();
  await expect.poll(() => view.onStarted.mock.calls).toEqual([["http://localhost:5173", "mobile"]]);
  expect(fixture.start).toHaveBeenCalledTimes(2);
  expect(fixture.control).not.toHaveBeenCalled();
});

test("automatically starts once, consumes first, and restoration after Stop does not restart", async () => {
  const consumed = vi.fn();
  fixture.start.mockImplementation(async () => {
    expect(consumed).toHaveBeenCalledTimes(1);
    return { ...fixture.scripts[0], lifecycle: "running", health: "healthy" };
  });
  const view = await mount(1280, 800, { autoStart: true, onAutoStartConsumed: consumed });
  await expect.poll(() => view.onStarted.mock.calls.length).toBe(1);
  view.unmount();
  await mount(1280, 800, { autoStart: false });
  expect(fixture.start).toHaveBeenCalledTimes(1);
});

test("an idle-stopped app never automatically starts", async () => {
  const view = await mount(390, 844, { autoStart: true, idleStopped: true });
  expect(view.getByText("Stopped after inactivity")).toBeTruthy();
  expect(fixture.start).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Start preview", exact: true }).click();
  await expect.poll(() => fixture.start.mock.calls.length).toBe(1);
});

test("changing the real desktop Script picker and saving or clearing its default starts nothing", async () => {
  fixture.scripts = [fixture.scripts[0]!, { ...fixture.scripts[0]!, scriptName: "admin" }];
  // Exercise the shipped popover. The browser harness does not present the
  // native compact sheet; that interaction remains a device acceptance check.
  const view = await mount(1280, 800);
  await page.getByTestId("preview-start-script-trigger").click();
  await page
    .getByRole("option", { name: "admin", exact: true })
    .or(page.getByRole("button", { name: "admin", exact: true }))
    .click();
  expect(fixture.start).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Make default script" }).click();
  expect(
    usePreviewDefaultScripts.getState().byProject[previewProjectKey("host-a", "project-a")]
      ?.scriptName,
  ).toBe("admin");
  expect(view.getByText("Default for this project on this device")).toBeTruthy();
  await page.getByRole("button", { name: "Clear default script" }).click();
  expect(fixture.start).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Start preview", exact: true }).click();
  await expect.poll(() => fixture.start.mock.calls.length).toBe(1);
  expect(fixture.start).toHaveBeenCalledWith(expect.objectContaining({ scriptName: "admin" }));
});

test("hidden start screens wait for their first visible render", async () => {
  await page.viewport(390, 844);
  const consumed = vi.fn();
  const view = render(
    <RetainedPanelActivity active={false}>
      <PreviewStartPanel
        serverId="host-a"
        workspaceId="workspace-a"
        autoStart
        onAutoStartConsumed={consumed}
        onStarted={vi.fn()}
      />
    </RetainedPanelActivity>,
  );
  expect(fixture.start).not.toHaveBeenCalled();
  view.rerender(
    <RetainedPanelActivity active>
      <PreviewStartPanel
        serverId="host-a"
        workspaceId="workspace-a"
        autoStart
        onAutoStartConsumed={consumed}
        onStarted={vi.fn()}
      />
    </RetainedPanelActivity>,
  );
  await expect.poll(() => fixture.start.mock.calls.length).toBe(1);
  expect(consumed).toHaveBeenCalledTimes(1);
});
