// The Bots headers can sit in the window's top-right corner, where a desktop draws its window
// controls over the page. Nothing in a header may end up under them, and the settings bar's title
// gives way before it reaches the close button.
import React, { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { WindowControlsStrip } from "@/components/desktop/window-controls-strip";
import { WindowChromeProvider, WindowChromeRegion } from "@/utils/desktop-window";
import { emptyDotsData, type DotsData } from "../model";
import { SettingsSidebarShell } from "../settings-sidebar-shell";
import { BotsProjectRoom } from "./room";
import { ProjectSettingsToggle } from "./settings-sidebar";

const CONTROLS = 138;

// A top band with a trailing obstruction is how this app says window controls cover that corner.
vi.mock("@/window-layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/window-layout")>()),
  useTopBand: () => ({ trailingObstruction: { width: 138, height: 32 } }),
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "lg" } }),
    UnistylesRuntime: {
      themeName: "light",
      setTheme: () => undefined,
      getTheme: () => lightTheme,
    },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(lightTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (value: unknown) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: unknown) => object }) {
        return (
          <Component {...props} {...mapping?.(lightTheme)} {...(uniProps?.(lightTheme) ?? {})} />
        );
      },
  };
});

const data = {
  ...emptyDotsData(),
  projects: [{ id: "p", name: "A project with a very long name", spaceId: null, dotIds: [] }],
} as unknown as DotsData;
const project = data.projects![0]!;
const noop = () => undefined;

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

async function mount(width: number, content: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 700);
  const container = document.createElement("div");
  Object.assign(container.style, { width: `${width}px`, height: "600px", display: "flex" });
  document.body.style.margin = "0";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<WindowChromeProvider>{content}</WindowChromeProvider>));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

function box(testID: string): DOMRect {
  return document.querySelector(`[data-testid="${testID}"]`)!.getBoundingClientRect();
}

const toggle = <ProjectSettingsToggle open={false} toggle={noop} />;

describe("Bots headers under the desktop window controls", () => {
  for (const width of [1200, 360]) {
    it(`${width}px: the room's Project settings button stays left of the controls`, async () => {
      await mount(
        width,
        <BotsProjectRoom data={data} project={project} openBot={noop} trailing={toggle} flush>
          {null}
        </BotsProjectRoom>,
      );
      const button = box("bot-project-settings-toggle");
      expect(button.width).toBeGreaterThan(0);
      expect(button.right).toBeLessThanOrEqual(width - CONTROLS);
      expect(button.left).toBeGreaterThanOrEqual(0);
    });

    it(`${width}px: the settings bar's title ends before its close button, clear of the controls`, async () => {
      await mount(
        width,
        <SettingsSidebarShell
          title="Project settings with a title far too long for a narrow bar to show in full"
          closeLabel="Close project settings"
          testID="shell"
          closeTestID="shell-close"
          close={noop}
        >
          {null}
        </SettingsSidebarShell>,
      );
      const close = box("shell-close");
      const title = document.querySelector('[role="heading"]')!.getBoundingClientRect();
      expect(close.right).toBeLessThanOrEqual(width - CONTROLS);
      expect(title.right).toBeLessThanOrEqual(close.left);
      await expect
        .element(page.getByRole("button", { name: "Close project settings" }))
        .toBeVisible();
    });
  }

  it("leaves a room that does not fill its place as it was", async () => {
    await mount(
      1200,
      <BotsProjectRoom data={data} project={project} openBot={noop} trailing={toggle}>
        {null}
      </BotsProjectRoom>,
    );
    expect(box("bot-project-settings-toggle").right).toBeGreaterThan(1200 - CONTROLS);
  });
});

describe("the strip above a screen with no shared header", () => {
  it("pushes the screen's top-right buttons below the window controls", async () => {
    await mount(
      1200,
      <div style={{ width: "100%" }}>
        <WindowControlsStrip testID="strip" />
        <button type="button" data-testid="first-control">
          New
        </button>
      </div>,
    );
    expect(box("strip").height).toBe(32);
    expect(box("first-control").top).toBeGreaterThanOrEqual(32);
  });

  it("draws nothing for a screen that does not reach the top-right corner", async () => {
    await mount(
      1200,
      <WindowChromeRegion corners="top-left">
        <WindowControlsStrip testID="strip" />
      </WindowChromeRegion>,
    );
    expect(document.querySelector('[data-testid="strip"]')).toBeNull();
  });
});
