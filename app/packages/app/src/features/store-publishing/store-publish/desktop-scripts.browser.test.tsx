import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DesktopReleasePanel } from "./store-publish-toolkit";
import { scriptRunRecovery } from "./script-run-recovery";

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  textScale: 1,
  client: { inspectDesktopRelease: vi.fn(), runPublishScript: vi.fn(), runDesktopRelease: vi.fn() },
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHosts: () => [],
}));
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
  const resolve = (style: unknown) => {
    if (!style || typeof style !== "object") return style;
    return Object.fromEntries(
      Object.entries(style).map(([key, value]) => {
        if (value && typeof value === "object" && "xs" in value) {
          if (window.innerWidth >= 768 && "md" in value) return [key, value.md];
          return [key, value.xs];
        }
        return [key, value];
      }),
    );
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              resolve(typeof styles === "function" ? styles(current())[key] : styles[key]),
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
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

async function mount(width: number, mode: "dark" | "light" = "dark", textScale = 1) {
  fixture.mode = mode;
  fixture.textScale = textScale;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.margin = "0";
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
  await page.viewport(width, 844);
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.height = "844px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRoot(container);
  return {
    container,
    root,
    cleanup: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function expectNoOverflow(container: HTMLElement, width: number) {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  for (const text of container.querySelectorAll<HTMLElement>('[dir="auto"]'))
    expect(text.scrollWidth, text.textContent ?? "text").toBeLessThanOrEqual(text.clientWidth + 1);
  for (const control of container.querySelectorAll<HTMLElement>("button, [role=tab]"))
    expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
}

const scripts = [
  {
    id: "windows",
    label: "Build Windows installers locally (unsigned)",
    command: "node scripts/amble-local-desktop.mjs build-windows",
  },
  {
    id: "linux",
    label: "Build Linux packages locally (WSL)",
    command: "node scripts/amble-local-desktop.mjs build-linux",
  },
  {
    id: "stage",
    label: "Stage Windows and Linux release for review",
    command: "node scripts/amble-local-desktop.mjs stage-release",
  },
  {
    id: "publish",
    label: "Publish reviewed release to AmbleCode/amble-releases",
    command: "node scripts/amble-local-desktop.mjs publish-release",
  },
];
const inspection = {
  status: "manual",
  reason: "Use project commands",
  nextStep: "Use Custom on older clients",
  configPath: "amble.publish.json#desktop",
  scripts,
};

const hiddenPanelStyle = { display: "none" };

test("keyboard focus stays in the active workspace when another command panel is retained", async () => {
  scriptRunRecovery.clear();
  fixture.client.inspectDesktopRelease.mockReset().mockResolvedValue(inspection);
  const { container, root, cleanup } = await mount(960);
  try {
    await act(async () =>
      root.render(
        <>
          <div style={hiddenPanelStyle}>
            <DesktopReleasePanel serverId="local" cwd="/other" />
          </div>
          <DesktopReleasePanel serverId="local" cwd="/project" />
        </>,
      ),
    );
    await expect.poll(() => container.querySelectorAll('[role="radiogroup"]').length).toBe(2);
    const groups = container.querySelectorAll('[role="radiogroup"]');
    const activeRadios = groups[1]!.querySelectorAll<HTMLElement>('[role="radio"]');
    act(() => activeRadios[0]!.focus());
    await act(async () => userEvent.keyboard("{ArrowDown}"));
    expect(document.activeElement).toBe(activeRadios[1]);
    expect(activeRadios[1]!.getAttribute("aria-checked")).toBe("true");
    expect(groups[0]!.querySelector('[role="radio"]')?.getAttribute("aria-checked")).toBe("true");
  } finally {
    cleanup();
  }
});

test.each([
  [320, "light", 1.2],
  [960, "dark", 1],
] as const)(
  "desktop commands retain readable review, keyboard selection and confirmation at %ipx",
  async (width, theme, scale) => {
    scriptRunRecovery.clear();
    fixture.client.inspectDesktopRelease.mockReset().mockResolvedValue(inspection);
    fixture.client.runPublishScript
      .mockReset()
      .mockResolvedValue({ status: "completed", message: "Script finished." });
    fixture.client.runDesktopRelease.mockReset();
    const { container, root, cleanup } = await mount(width, theme, scale);
    try {
      await act(async () =>
        root.render(<DesktopReleasePanel serverId="local" cwd="/project" optionsSupported />),
      );
      await expect.element(page.getByTestId("store-publish-desktop-scripts")).toBeVisible();
      await expect.element(page.getByTestId("store-publish-script-run")).toBeDisabled();
      expectNoOverflow(container, width);
      await page.screenshot({
        path: `../../../../../../../output/desktop-publish-20261002/commands-${width}.png`,
        fullPage: true,
      });
      const first = container.querySelector<HTMLElement>('[role="radio"]')!;
      act(() => first.focus());
      await act(async () => userEvent.keyboard("{ArrowDown}"));
      await expect
        .element(page.getByTestId("store-publish-script-linux"))
        .toHaveAttribute("aria-checked", "true");
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "store-publish-script-linux",
      );
      await act(async () => page.getByTestId("store-publish-script-ack").click());
      await act(async () => page.getByTestId("store-publish-script-run").click());
      await expect.element(page.getByText("Desktop command completed")).toBeVisible();
      expect(fixture.client.runPublishScript).toHaveBeenCalledExactlyOnceWith({
        cwd: "/project",
        scriptId: "linux",
      });
      expect(fixture.client.runDesktopRelease).not.toHaveBeenCalled();
      await act(async () => page.getByText("Review another command").click());
      await expect.element(page.getByTestId("store-publish-script-run")).toBeDisabled();
      await expect
        .element(page.getByTestId("store-publish-script-linux"))
        .toHaveAttribute("aria-checked", "true");
      fixture.client.runPublishScript.mockRejectedValue(new Error("lost reply"));
      await act(async () => page.getByTestId("store-publish-script-ack").click());
      await act(async () => page.getByTestId("store-publish-script-run").click());
      await expect.element(page.getByText(/A command result is unknown/)).toBeVisible();
      await expect.element(page.getByTestId("store-publish-script-run")).toBeDisabled();
      expectNoOverflow(container, width);
      await page.screenshot({
        path: `../../../../../../../output/desktop-publish-20261002/unknown-${width}.png`,
        fullPage: true,
      });
    } finally {
      cleanup();
    }
  },
);
