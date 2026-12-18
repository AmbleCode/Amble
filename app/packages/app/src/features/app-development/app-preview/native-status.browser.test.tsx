import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativePreviewStartPanel } from "./native-panel";
import { darkTheme as captureDarkTheme, lightTheme as captureLightTheme } from "@/styles/theme";

const OUTPUT = "../../../../../../../output/native-preview-design-v016-20261001";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  textScale: 1,
  scenario: "ready" as "ready" | "setup" | "building" | "failed" | "busy" | "empty",
  control: vi.fn(),
}));

const LONG_TARGET =
  "Amble Native Test with an unusually long application scheme name / iPhone 17 Pro Max · iOS 27.0";

function inventory() {
  const target = {
    id: "ios-phone",
    platform: "ios",
    label: LONG_TARGET,
    variants: [],
    schemes: ["Amble"],
  };
  const ready = { id: "xcode", platform: "ios", label: "Xcode", status: "ready", detail: "" };
  if (fixture.scenario === "empty")
    return { targets: [], requirements: [ready], setupRequired: false };
  if (fixture.scenario === "setup")
    return {
      targets: [target],
      requirements: [
        ready,
        {
          id: "ios-runtime",
          platform: "ios",
          label: "iOS Simulator runtime",
          status: "missing",
          detail: "Install an iOS Simulator runtime in Xcode Settings › Components.",
        },
        {
          id: "ios-host",
          platform: "ios",
          label: "Apple silicon or Intel Mac",
          status: "unsupported",
          detail: "iOS simulators run only on macOS hosts.",
        },
      ],
      setupRequired: true,
    };
  return { targets: [target], requirements: [ready], setupRequired: false };
}

function state(phase: string, code?: string) {
  return {
    ok: true,
    state: {
      projectId: "project",
      workspaceId: "workspace",
      targetId: "ios-phone",
      revision: 1,
      phase,
      ...(code ? { code } : {}),
    },
  };
}

vi.mock("./native-preview-toolbar", () => ({ NativePreviewToolbar: () => null }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => undefined,
  useHostRuntimeClient: () => ({ nativePreview: { control: fixture.control } }),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => false }));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getNativeSimulatorBridge: () => undefined,
  getClientPreviewBridge: () => undefined,
  connectSimulatorBridge: vi.fn(),
  SimulatorView: () => null,
}));
// The shared config stubs Lucide; captures opt into the shipped icons this page uses.
vi.mock("lucide-react-native", async (original) => {
  const stub = await original<Record<string, unknown>>();
  const names = {
    AlertTriangle: "triangle-alert",
    Check: "check",
    CheckCircle2: "circle-check",
    ChevronDown: "chevron-down",
    ChevronRight: "chevron-right",
    Circle: "circle",
    ExternalLink: "external-link",
    Info: "info",
    Play: "play",
    RefreshCw: "refresh-cw",
    Smartphone: "smartphone",
    Square: "square",
    XCircle: "circle-x",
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
// Render lucide icons as real SVG so captures show the status icons.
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
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * fixture.textScale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: "md" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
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
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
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

const SCENARIOS = ["ready", "setup", "building", "failed", "busy", "empty"] as const;
const COMBINATIONS = ["dark", "light"].flatMap((mode) =>
  [1, 1.4].flatMap((textScale) =>
    SCENARIOS.map((scenario) => [mode, textScale, scenario] as const),
  ),
);

async function expectStarted(scenario: "building" | "failed") {
  await page.getByRole("button", { name: "Start native preview" }).click();
  if (scenario === "building") {
    await expect.element(page.getByText("Building...")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Cancel native preview" })).toBeEnabled();
    return;
  }
  await expect.element(page.getByRole("alert")).toHaveTextContent("Build failed");
  await expect.element(page.getByRole("alert")).toHaveTextContent("NATIVE_IOS_BUILD_FAILED");
}

async function expectScenario(scenario: (typeof SCENARIOS)[number]) {
  if (scenario === "empty") {
    await expect.element(page.getByText("No native app found")).toBeVisible();
    return;
  }
  if (scenario === "busy") {
    await expect.element(page.getByRole("alert")).toHaveTextContent("Native preview is busy");
    return;
  }
  if (scenario === "setup") {
    await expect.element(page.getByText("Finish setup to start")).toBeVisible();
    await expect.element(page.getByText("2 need attention")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Start native preview" })).toBeDisabled();
    return;
  }
  await expect.element(page.getByText("Ready to start")).toBeVisible();
  if (scenario !== "ready") await expectStarted(scenario);
}

function expectInBounds(container: HTMLElement, width: number) {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
    expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
    expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
  }
}

test.each([320, 1000])(
  "native launch states stay readable and in bounds at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    fixture.control.mockImplementation(async ({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect")
        return fixture.scenario === "busy"
          ? { ok: false, code: "NATIVE_PREVIEW_BUSY" }
          : { ok: true, inventory: inventory() };
      if (fixture.scenario === "building") {
        if (action.kind === "start") return state("preparing");
        if (action.kind === "status") return state("building");
      }
      if (fixture.scenario === "failed" && action.kind !== "stop")
        return state("failed", "NATIVE_IOS_BUILD_FAILED");
      return state("stopped");
    });
    const oldMargin = document.body.style.margin;
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.cssText = "height:720px;width:100%;display:flex";
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const [mode, textScale, scenario] of COMBINATIONS) {
        fixture.mode = mode;
        fixture.textScale = textScale;
        fixture.scenario = scenario;
        document.body.style.background = (
          mode === "dark" ? captureDarkTheme : captureLightTheme
        ).colors.surface0;
        await act(async () =>
          root.render(
            <NativePreviewStartPanel
              key={`${mode}:${textScale}:${scenario}`}
              serverId="host"
              workspaceId="workspace"
              projectId="project"
            />,
          ),
        );
        await expectScenario(scenario);
        expectInBounds(container, width);
        if (textScale === 1 || scenario === "setup")
          await page.screenshot({
            path: `${OUTPUT}/${scenario}-${mode}-${width}-${textScale}.png`,
          });
        if (scenario === "building")
          await page.getByRole("button", { name: "Cancel native preview" }).click();
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      document.body.style.margin = oldMargin;
      document.body.style.background = "";
      fixture.textScale = 1;
    }
  },
);
