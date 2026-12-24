import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { SelectField } from "@/components/ui/select-field";
import { SimulatorView } from "@/features/mobile-viewer/client-preview/simulator-view";
import { NativePreviewToolbar } from "./native-preview-toolbar";
import { NativePreviewFooter } from "./native-preview-footer";
import { StudioPresentation } from "./presentation";
import { darkTheme, lightTheme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({
  compact: false,
  mode: "dark",
  scale: 1,
  restart: vi.fn(),
  stop: vi.fn(),
  tests: vi.fn(),
  settings: vi.fn(),
  attach: vi.fn(),
  help: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<object>()),
  getIsElectron: () => true,
  isWeb: true,
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<object>()),
  WORKSPACE_SECONDARY_HEADER_HEIGHT: 36,
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => ({}),
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatus: () => "online",
  useHosts: () => [],
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ show: fixture.toast, error: fixture.toast }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: fixture.settings }));
vi.mock("./diagnosis", () => ({
  useAppDiagnosis: () => ({ askAgent: fixture.help, pending: false }),
}));
vi.mock("./screenshot", () => ({ attachViewportScreenshot: fixture.attach }));
vi.mock("./tests-button", async (original) => ({
  ...(await original<object>()),
  useProjectTestsAction: () => ({ ready: true, busy: false, run: fixture.tests }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/stores/workspace-layout-store", () => {
  const state = { sidePaneIdByWorkspace: {}, layoutByWorkspace: {}, getWorkspaceTabs: () => [] };
  const store = Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
    getState: () => state,
  });
  return {
    useWorkspaceLayoutStore: store,
    collectAllPanes: () => [],
    collectAllTabs: () => [],
    findPaneById: () => null,
    findPaneContainingTab: () => null,
  };
});
vi.mock("react-native-svg", async () => {
  const { createElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<object>) =>
      createElement(tag, props, children);
  return {
    default: host("svg"),
    Svg: host("svg"),
    Path: host("path"),
    Rect: host("rect"),
    Line: host("line"),
    Polyline: host("polyline"),
    Circle: host("circle"),
  };
});
vi.mock("lucide-react-native", async (original) => {
  const stub = await original<Record<string, unknown>>();
  const names = {
    Camera: "camera",
    Keyboard: "keyboard",
    Maximize: "maximize",
    Minimize: "minimize",
    RotateCwSquare: "rotate-cw-square",
    RefreshCw: "refresh-cw",
    Square: "square",
    SlidersHorizontal: "sliders-horizontal",
    WandSparkles: "wand-sparkles",
    MoreHorizontal: "ellipsis",
    FlaskConical: "flask-conical",
    X: "x",
    ChevronDown: "chevron-down",
  };
  const icons = await Promise.all(
    Object.entries(names).map(async ([name, file]) => {
      const icon = await vi.importActual<{ default: React.ElementType }>(
        `lucide-react-native/icons/${file}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...stub, ...Object.fromEntries(icons) };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: mockDarkTheme, lightTheme: mockLightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? mockDarkTheme : mockLightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: fixture.compact ? "xs" : "lg" } }),
    UnistylesRuntime: { themeName: "dark" },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, { ...props, ...uniProps?.(current()) });
      },
  };
});

function channelFixture(platform: "ios" | "android", grant: "view" | "control" = "control") {
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 400;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#202d38";
  context.fillRect(0, 0, 200, 400);
  context.fillStyle = "#ffffff";
  context.font = "18px sans-serif";
  context.fillText("Native app", 50, 100);
  const png = Uint8Array.from(atob(canvas.toDataURL().split(",")[1]!), (value) =>
    value.charCodeAt(0),
  );
  return {
    binding: {
      projectId: "project",
      workspaceId: "workspace",
      targetId: `${platform}-app`,
      deviceId: "device",
      sessionId: "session",
      grantId: "grant",
      generation: 1,
      grant,
    },
    viewport: { width: 200, height: 400 },
    capture: vi.fn(async () => png),
    input: vi.fn(async (_input: object) => {}),
    close: vi.fn(),
  };
}

const platforms = ["ios", "android"] as const;
function retainSelection() {}
function targetPickerProps(targetId: string, label: string) {
  return { selectedDisplay: { label }, options: [{ id: targetId, value: targetId, label }] };
}
function createTargetPicker(targetId: string, label: string, compact: boolean) {
  const props = targetPickerProps(targetId, label);
  return (
    <SelectField
      label="Native preview target"
      field={false}
      size={compact ? "md" : "sm"}
      value={targetId}
      selectedDisplay={props.selectedDisplay}
      options={props.options}
      onChange={retainSelection}
      placeholder="Choose a simulator"
      emptyText="No targets"
    />
  );
}
function createToolbarRenderer(targetId: string, picker: React.ReactNode) {
  return (
    controls: Parameters<
      NonNullable<React.ComponentProps<typeof SimulatorView>["renderToolbar"]>
    >[0],
  ) => (
    <NativePreviewToolbar
      serverId="host"
      workspaceId="workspace"
      projectId="project"
      targetId={targetId}
      controls={controls}
      picker={picker}
      onStop={fixture.stop}
      onRestart={fixture.restart}
      busy={false}
    />
  );
}
function disconnectedControls(retry: () => void) {
  return {
    status: "disconnected",
    connected: false,
    canControl: false,
    keyboardOpen: false,
    retry,
    snapshot: () => null,
    rotate: vi.fn(),
    press: vi.fn(),
    toggleKeyboard: vi.fn(),
  } as const;
}
function reconnectPicker() {
  return <div>Android emulator</div>;
}
test.each(
  platforms.flatMap((platform) => [320, 390, 960, 1100].map((width) => ({ platform, width }))),
)(
  "$platform native controls fit $width px, retain the viewer and preserve keyboard drafts",
  async ({ platform, width }) => {
    await page.viewport(width, 900);
    fixture.compact = width < 500;
    const oldMargin = document.body.style.margin;
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.id = "root";
    container.style.cssText = "display:flex;width:100%;height:800px";
    document.body.append(container);
    const root = createRoot(container);
    const channel = channelFixture(platform);
    const targetId = `${platform}-app`;
    const targetLabel =
      platform === "ios"
        ? "Amble Native Test / iPhone SE (3rd generation) / iOS 26.5"
        : "Amble Native Test / Pixel 9 Pro Android emulator / API 36";
    const connect = vi.fn(async () => channel);
    const snapshotCalls: string[] = [];
    fixture.attach.mockClear();
    fixture.attach.mockImplementation(async (input) => {
      const png = await input.capture();
      snapshotCalls.push(png);
      return input.isActive() ? { kind: "draft" } : undefined;
    });
    fixture.restart.mockClear();
    fixture.stop.mockClear();
    fixture.tests.mockClear();
    fixture.settings.mockClear();
    fixture.help.mockClear();
    const picker = createTargetPicker(targetId, targetLabel, fixture.compact);
    const renderToolbar = createToolbarRenderer(targetId, picker);
    const render = (active = true) =>
      act(async () =>
        root.render(
          <RetainedPanelActivity active={active}>
            <StudioPresentation
              enabled
              visible={active}
              corner={false}
              workspaceKey="host:workspace"
              tabId="native"
            >
              <SimulatorView
                connect={connect}
                showStopControl={false}
                renderToolbar={renderToolbar}
              />
            </StudioPresentation>
          </RetainedPanelActivity>,
        ),
      );
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        fixture.scale = 1.4;
        document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.surface1;
        await render();
        await expect.element(page.getByTestId("simulator-frame")).toBeVisible();
        const controls = page.getByTestId("native-preview-toolbar").element();
        const bounds = controls.getBoundingClientRect();
        for (const button of controls.querySelectorAll<HTMLElement>('[role="button"]')) {
          const rect = button.getBoundingClientRect();
          expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
          expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
          expect(rect.height).toBeGreaterThanOrEqual(fixture.compact ? 44 : 26);
        }
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
        await page.getByTestId("simulator-viewport").hover();
        await page.screenshot({
          path: `../../../../../../../output/native-preview-fix-20261001/controls-${platform}-${mode}-${width}.png`,
        });
      }
      const hint = async (name: string, label: string) => {
        const sheetOpen = document.querySelector('[data-testid="expanded-preview-controls"]');
        const scope = sheetOpen ? page.getByTestId("expanded-preview-controls") : page;
        // A tooltip opens on pointer entry. After a click the pointer can still rest on the
        // control (Restore sits where Expand was), so leave it first.
        if (!sheetOpen) await page.getByTestId("simulator-viewport").hover();
        await scope.getByRole("button", { name, exact: true }).hover();
        await expect.element(page.getByTestId("preview-action-hint")).toHaveTextContent(label);
        if (sheetOpen) await page.getByText("Preview controls", { exact: true }).hover();
        else await page.getByTestId("simulator-viewport").hover();
        await expect.element(page.getByTestId("preview-action-hint")).not.toBeInTheDocument();
      };
      if (!fixture.compact) {
        for (const [name, label] of [
          [`Native preview target (${targetLabel})`, "Choose native preview target"],
          ["Show keyboard", "Show keyboard"],
          ["Change orientation", "Rotate device between portrait and landscape"],
          ["Restart native app", "Rebuild and restart app"],
          ["Attach app screenshot", "Attach app screenshot"],
          ["Stop native app", "Stop native app"],
          ["Project settings", "Project settings"],
          ["Ask agent to fix app", "Ask agent to fix app"],
          ["Expand preview", "Expand preview"],
        ])
          await hint(name!, label!);
        await page.getByRole("button", { name: "Run project tests" }).hover();
        await expect.element(page.getByText("Run project tests", { exact: true })).toBeVisible();
        await page.getByTestId("simulator-viewport").hover();
      }
      await page.getByRole("button", { name: "Show keyboard" }).click();
      const input = page.getByRole("textbox", { name: "Simulator text input" });
      await expect.element(input).toHaveFocus();
      await input.fill("retained keyboard draft");
      await expect.element(page.getByRole("button", { name: "Send text" })).toBeEnabled();
      await page.getByRole("button", { name: "Hide keyboard" }).click();
      await expect
        .element(
          container.querySelector<HTMLInputElement>('input[aria-label="Simulator text input"]')!,
        )
        .not.toBeVisible();
      const frame = page.getByTestId("simulator-frame").element();
      await page.getByRole("button", { name: "Expand preview" }).click();
      await expect.element(page.getByTestId("expanded-preview")).toBeVisible();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      for (const button of page
        .getByTestId("native-preview-toolbar")
        .element()
        .querySelectorAll<HTMLElement>('[role="button"]')) {
        const bounds = button.getBoundingClientRect();
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width + 1);
      }
      await page.screenshot({
        path: `../../../../../../../output/native-preview-fix-20261001/controls-${platform}-expanded-${width}.png`,
      });
      if (!fixture.compact) {
        await hint("Restore preview", "Restore preview");
        await hint("Native preview options", "Native preview options");
        await page.getByRole("button", { name: "Native preview options" }).click();
        await hint("Return to agent", "Return to agent without stopping the app");
        await hint("Standard view", "Restore the workspace without restarting the app");
        await hint("Run project tests", "Run the project's declared test script");
        await hint("Project settings", "Project settings");
        await hint("Ask agent to fix app", "Ask agent to fix app");
        await page.getByRole("button", { name: "Standard view" }).click();
        await expect.element(page.getByTestId("expanded-preview-controls")).not.toBeInTheDocument();
      }
      expect(page.getByTestId("simulator-frame").element()).toBe(frame);
      expect(connect).toHaveBeenCalledOnce();
      if (fixture.compact) await page.getByRole("button", { name: "Restore preview" }).click();
      await page.getByRole("button", { name: "Show keyboard" }).click();
      await expect.element(input).toHaveValue("retained keyboard draft");
      await expect.element(page.getByRole("button", { name: "Send text" })).toBeEnabled();
      await page.getByRole("button", { name: "Send text" }).click();
      await expect.poll(() => channel.input.mock.calls.length).toBe(1);
      expect(channel.input).toHaveBeenCalledWith({ kind: "text", text: "retained keyboard draft" });
      await page.getByRole("button", { name: "Change orientation" }).click();
      await expect.poll(() => channel.input.mock.calls.length).toBe(2);
      expect(channel.input).toHaveBeenCalledWith({ kind: "orientation", value: "landscape" });
      await page.getByRole("button", { name: "Attach app screenshot" }).click();
      await expect.poll(() => snapshotCalls.length).toBe(1);
      expect(snapshotCalls[0]).toMatch(/^data:image\/png;base64,/);
      expect(fixture.attach.mock.calls[0]![0]).toMatchObject({
        serverId: "host",
        workspaceId: "workspace",
      });
      await page.getByRole("button", { name: "Attach app screenshot" }).click({ delay: 650 });
      await expect.element(page.getByTestId("preview-crop-sheet")).toBeVisible();
      expect(fixture.attach).toHaveBeenCalledOnce();
      await page.getByTestId("preview-crop-cancel").click();
      expect(fixture.attach).toHaveBeenCalledOnce();
      await page.getByRole("button", { name: "Restart native app" }).click();
      expect(fixture.restart).toHaveBeenCalledOnce();
      if (fixture.compact)
        await page.getByRole("button", { name: "Native preview options" }).click();
      await page.getByRole("button", { name: "Run project tests" }).click();
      expect(fixture.tests).toHaveBeenCalledOnce();
      if (fixture.compact) {
        await expect.element(page.getByTestId("expanded-preview-controls")).not.toBeInTheDocument();
        await page.getByRole("button", { name: "Native preview options" }).click();
      }
      await page.getByRole("button", { name: "Project settings" }).click();
      expect(fixture.settings).toHaveBeenCalledWith("host", "project");
      expect(fixture.help).not.toHaveBeenCalled();
      expect(channel.close).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Stop native app" }).click();
      expect(fixture.stop).toHaveBeenCalledOnce();
      if (fixture.compact) {
        await expect.element(page.getByTestId("expanded-preview-controls")).not.toBeInTheDocument();
        await page.getByRole("button", { name: "Native preview options" }).click();
        await expect.element(page.getByTestId("expanded-preview-controls")).toBeVisible();
        await render(false);
        await expect.element(page.getByTestId("expanded-preview-controls")).not.toBeInTheDocument();
        expect(channel.close).toHaveBeenCalledOnce();
        await render(true);
        await expect.element(page.getByTestId("expanded-preview-controls")).toBeVisible();
        await page.getByRole("button", { name: "Project settings" }).click();
        await expect.element(page.getByTestId("expanded-preview-controls")).not.toBeInTheDocument();
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      document.body.style.margin = oldMargin;
      document.body.style.background = "";
      fixture.scale = 1;
    }
  },
);

test("reconnect lives in the footer, explains its scope and does not rebuild the app", async () => {
  await page.viewport(1100, 800);
  fixture.compact = false;
  const retry = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  fixture.restart.mockClear();
  try {
    await act(async () =>
      root.render(
        <NativePreviewFooter state="disconnected" status="PREVIEW_ACCESS_DENIED" retry={retry} />,
      ),
    );
    await expect.element(page.getByTestId("simulator-status")).toHaveTextContent(
      "Preview disconnected",
    );
    await expect.element(page.getByText("PREVIEW_ACCESS_DENIED")).toBeInTheDocument();
    await page.getByRole("button", { name: "Retry simulator preview" }).hover();
    await expect
      .element(page.getByTestId("preview-action-hint"))
      .toHaveTextContent("Reconnect to the running app");
    await page.getByRole("button", { name: "Retry simulator preview" }).click();
    expect(retry).toHaveBeenCalledOnce();
    expect(fixture.restart).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the footer shows a connected preview without a retry action", async () => {
  await page.viewport(1100, 800);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<NativePreviewFooter state="connected" status="connected" retry={vi.fn()} />),
    );
    await expect.element(page.getByTestId("simulator-status")).toHaveTextContent("Connected");
    await expect
      .element(page.getByRole("button", { name: "Retry simulator preview" }))
      .not.toBeInTheDocument();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("build issues, timeline and console are icons in the top bar that open one panel", async () => {
  await page.viewport(1100, 800);
  fixture.compact = false;
  const toggle = vi.fn();
  const controls = { ...disconnectedControls(vi.fn()), status: "connected", connected: true };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewToolbar
          serverId="host"
          workspaceId="workspace"
          projectId="project"
          targetId="ios-app"
          controls={controls}
          picker={reconnectPicker()}
          onStop={fixture.stop}
          onRestart={fixture.restart}
          busy={false}
          observations={{
            issues: { available: true, count: 2 },
            timeline: { available: true },
            console: { available: false },
            open: "timeline",
            toggle,
          }}
        />,
      ),
    );
    await expect
      .element(page.getByRole("button", { name: "Build issues (2)" }))
      .toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Build timeline" })).toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "App console" }))
      .not.toBeInTheDocument();
    await page.getByRole("button", { name: "Build issues (2)" }).click();
    expect(toggle).toHaveBeenCalledWith("issues");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
