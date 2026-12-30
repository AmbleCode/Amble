import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativePreviewScreen } from "./native-preview-screen";
import { RetainedPanel } from "@/components/retained-panel";
import { NativePreviewSheet } from "./native-preview-sheet";
import { darkTheme as layoutDarkTheme, lightTheme as layoutLightTheme } from "@/styles/theme";

// This suite owns local panel geometry; connected composition has its own browser suite.
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useSegments: () => [],
}));
// Connected source navigation is covered by native-preview-screen.test; keep
// this local geometry fixture independent of the application's global stores.
vi.mock("@/stores/workspace-layout-store", () => ({
  FOCUSED_PANE_PLACEMENT: "focused",
  useWorkspaceLayoutStore: Object.assign(() => undefined, {
    getState: () => ({ openTab: vi.fn(), setActiveTab: vi.fn() }),
  }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: null, isLoading: false, patchConfig: vi.fn() }),
}));

const fixture = vi.hoisted(() => ({
  mode: "dark",
  textScale: 1,
  busy: true,
  tabs: false,
  control: vi.fn(),
}));

test.each([320, 1000])(
  "independent native tabs retain targets and scoped stop at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    fixture.tabs = true;
    fixture.mode = "dark";
    fixture.textScale = 1.4;
    const launched = new Map<string, string>();
    fixture.control.mockClear();
    fixture.control.mockImplementation(
      async ({
        previewId,
        action,
      }: {
        previewId: string;
        action: { kind: string; targetId?: string };
      }) => {
        if (action.kind === "inspect")
          return {
            ok: true,
            inventory: {
              targets: [
                {
                  id: "ios-phone",
                  platform: "ios",
                  label: "Amble Native Test / iPhone SE (3rd generation) / iOS 27.0",
                  variants: [],
                  schemes: ["Amble"],
                },
                {
                  id: "ios-tablet",
                  platform: "ios",
                  label: "Amble Native Test / iPad Pro / iOS 27.0",
                  variants: [],
                  schemes: ["Amble"],
                },
              ],
              requirements: [],
              setupRequired: false,
            },
          };
        if (action.kind === "start") launched.set(previewId, action.targetId!);
        if (action.kind === "stop" || action.kind === "close") launched.delete(previewId);
        return {
          ok: true,
          state: {
            projectId: "project",
            workspaceId: "workspace",
            targetId: launched.get(previewId) ?? null,
            phase: launched.has(previewId) ? "launched" : "stopped",
            revision: 1,
          },
        };
      },
    );
    const container = document.createElement("div");
    container.style.cssText = "height:720px;width:100%;background:#131617";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const render = (active: string, showPhone = true) =>
      act(async () =>
        root.render(
          <>
            {showPhone ? (
              <RetainedPanel active={active === "phone"}>
                <NativePreviewScreen
                  serverId="host"
                  workspaceId="workspace"
                  projectId="project"
                  previewId="phone"
                />
              </RetainedPanel>
            ) : null}
            <RetainedPanel active={active === "tablet"}>
              <NativePreviewScreen
                serverId="host"
                workspaceId="workspace"
                projectId="project"
                previewId="tablet"
              />
            </RetainedPanel>
          </>,
        ),
      );
    try {
      await render("phone");
      await page.getByRole("button", { name: "Start native preview" }).click();
      await expect.poll(() => launched.size).toBe(1);
      expect(document.querySelectorAll('[data-testid="native-preview-start-panel"]')).toHaveLength(
        2,
      );
      expect(page.getByRole("button", { name: "New native preview tab" }).elements()).toHaveLength(
        0,
      );
      await render("tablet");
      await page.getByRole("button", { name: /^Native preview target/ }).click();
      await page
        .getByRole("option", { name: "Amble Native Test / iPad Pro / iOS 27.0", exact: true })
        .or(
          page.getByRole("button", {
            name: "Amble Native Test / iPad Pro / iOS 27.0",
            exact: true,
          }),
        )
        .click();
      await page.getByRole("button", { name: "Start native preview" }).click();
      await expect.poll(() => launched.size).toBe(2);
      expect([...launched.values()].sort()).toEqual(["ios-phone", "ios-tablet"]);
      await render("phone");
      await expect
        .element(page.getByRole("button", { name: /^Native preview target/ }))
        .toHaveAccessibleName(
          "Native preview target (Amble Native Test / iPhone SE (3rd generation) / iOS 27.0)",
        );
      expect(launched.size).toBe(2);
      await page.getByRole("button", { name: "Stop native app" }).click();
      await expect.poll(() => launched.size).toBe(1);
      expect(launched.has("phone")).toBe(false);
      await render("tablet");
      await expect.element(page.getByRole("button", { name: "Stop native app" })).toBeEnabled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/native-preview-tabs-20261001/single-screen-dark-${width}-large.png`,
      });
      await render("tablet", false);
      expect(launched.size).toBe(1);
      expect(
        fixture.control.mock.calls
          .filter(([input]) => input.action.kind === "close")
          .map(([input]) => input.previewId),
      ).toContain("phone");
    } finally {
      await act(async () => root.unmount());
      container.remove();
      fixture.tabs = false;
      fixture.textScale = 1;
    }
  },
);
vi.mock("./native-preview-toolbar", () => ({ NativePreviewToolbar: () => null }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => undefined,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: () => ({ nativePreview: { control: fixture.control } }),
}));
vi.mock("@/stores/session-store-hooks", async (original) => ({
  ...(await original<typeof import("@/stores/session-store-hooks")>()),
  useWorkspace: () => null,
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeatureAvailability: () => false,
  useHostFeatureMap: () => new Map(),
  useHostFeature: (_server: string, feature: string) =>
    feature === "nativePreviewTabs" && fixture.tabs,
  useHostFeatureAvailabilityMap: (hosts: string[]) =>
    new Map(hosts.map((id) => [id, fixture.tabs])),
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getNativeSimulatorBridge: () => undefined,
  getClientPreviewBridge: () => undefined,
  connectSimulatorBridge: vi.fn(),
  SimulatorView: () => null,
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-svg", async () => {
  const { createElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<object>) =>
      createElement(tag, props, children);
  return {
    default: host("svg"),
    Svg: host("svg"),
    Circle: host("circle"),
    Defs: host("defs"),
    Ellipse: host("ellipse"),
    G: host("g"),
    LinearGradient: host("linearGradient"),
    Path: host("path"),
    Rect: host("rect"),
    Line: host("line"),
    Polyline: host("polyline"),
    Polygon: host("polygon"),
    Stop: host("stop"),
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
    useUnistyles: () => ({
      theme: current(),
      // The browser harness exercises the web modal at narrow widths. Its native
      // Gorhom sheet stub does not render; phone sheet acceptance needs a device.
      rt: { breakpoint: "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles:
          | Styles
          | ((theme: ReturnType<typeof current>, rt: { breakpoint: string }) => Styles),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function"
                ? styles(current(), { breakpoint: "md" })[key]
                : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>, rt: { breakpoint: string }) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

test.each([320, 390, 720])(
  "native sheet controls and busy recovery fit %ipx with enlarged text",
  async (width) => {
    await page.viewport(width, 900);
    const oldMargin = document.body.style.margin;
    document.body.style.margin = "0";
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    fixture.tabs = false;
    fixture.control.mockImplementation(async ({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect") {
        if (fixture.busy) return { ok: false, code: "NATIVE_PREVIEW_BUSY" };
        return {
          ok: true,
          inventory: {
            targets: [
              {
                id: "ios-app",
                platform: "ios",
                label:
                  "Native iOS preview test / Amble Native Test / iPhone SE (3rd generation) · iOS 26.5",
                variants: [],
                schemes: ["Amble Native Test"],
              },
            ],
            requirements: [{ id: "xcode", label: "Xcode", status: "ready", detail: "" }],
            setupRequired: false,
          },
        };
      }
      return { ok: true };
    });
    try {
      for (const mode of ["dark", "light"]) {
        for (const textScale of [1, 1.4]) {
          fixture.mode = mode;
          fixture.textScale = textScale;
          fixture.busy = true;
          fixture.control.mockClear();
          document.body.style.background = (
            mode === "dark" ? layoutDarkTheme : layoutLightTheme
          ).colors.surface1;
          // The previous round's sheet stays in the page while it animates closed. Wait for it to
          // leave before rendering the next one, or a count of one can still mean the old sheet.
          await act(async () => root.render(null));
          await expect
            .poll(() => document.querySelectorAll('[data-testid="native-preview-sheet"]').length)
            .toBe(0);
          await act(async () =>
            root.render(
              <NativePreviewSheet
                key={`${mode}:${textScale}`}
                visible
                onClose={vi.fn()}
                serverId="host"
                workspaceId="workspace"
                projectId="project"
              />,
            ),
          );
          await expect
            .poll(() => document.querySelectorAll('[data-testid="native-preview-sheet"]').length)
            .toBe(1);
          await expect.element(page.getByRole("alert")).toHaveTextContent("NATIVE_PREVIEW_BUSY");
          const panel = document.querySelector<HTMLElement>(
            '[data-testid="native-preview-start-panel"]',
          )!;
          const checkLayout = () => {
            expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
            const bounds = panel.getBoundingClientRect();
            for (const button of panel.querySelectorAll<HTMLElement>('[role="button"]')) {
              const rect = button.getBoundingClientRect();
              // Control geometry: touch targets (44) in the compact layout, the pointer
              // `md` height (32) from the md breakpoint up.
              // Rounded: a fractional scroll offset reports 43.9999 for a 44 px control.
              expect(Math.round(rect.height)).toBeGreaterThanOrEqual(width < 600 ? 44 : 32);
              expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
              expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
              expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
            }
            const start = panel.querySelector<HTMLElement>('[aria-label="Start native preview"]')!;
            const stop = panel.querySelector<HTMLElement>('[aria-label="Stop native app"]')!;
            const refresh = panel.querySelector<HTMLElement>('[aria-label="Refresh"]')!;
            expect(start.textContent).toBe("Start");
            expect(start.querySelector('[data-icon="Play"]')).toBeTruthy();
            expect(stop.textContent).toBe("Stop");
            expect(refresh.textContent).toBe("");
            expect(refresh.querySelector('[data-icon="RefreshCw"]')).toBeTruthy();
            if (textScale === 1) {
              expect(stop.getBoundingClientRect().top).toBe(start.getBoundingClientRect().top);
              expect(refresh.getBoundingClientRect().top).toBe(start.getBoundingClientRect().top);
            }
            expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
          };
          checkLayout();
          await page.screenshot({
            path: `../../../../../../../output/native-preview-tabs-20261001/busy-${mode}-${width}-${textScale}.png`,
          });
          fixture.busy = false;
          await page.getByRole("button", { name: "Refresh" }).click();
          await expect
            .element(page.getByRole("button", { name: "Start native preview" }))
            .toBeEnabled();
          await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
          expect(
            fixture.control.mock.calls.filter(([input]) => input.action.kind === "start"),
          ).toHaveLength(0);
          checkLayout();
          await page.screenshot({
            path: `../../../../../../../output/native-preview-tabs-20261001/ready-${mode}-${width}-${textScale}.png`,
          });
        }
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
