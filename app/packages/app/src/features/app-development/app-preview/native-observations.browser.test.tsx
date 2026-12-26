import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativeRuntimeConsoleView } from "./native-runtime-console";
import { NativeBuildTimelineView } from "./native-build-timeline";
import { darkTheme as captureTheme } from "@/styles/theme";
import type {
  NativeRuntimeConsole,
  NativeBuildTimeline,
} from "@getpaseo/protocol/native-preview-control";

const fixture = vi.hoisted(() => ({ width: 1280 }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: darkTheme,
      rt: { breakpoint: fixture.width < 500 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: typeof darkTheme) => Styles)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 500,
}));
const runtime: NativeRuntimeConsole = {
  sequence: 2,
  state: "streaming",
  suppressedCount: 0,
  truncated: true,
  records: [
    {
      sequence: 1,
      observedAt: 1000,
      source: "flutter",
      level: "error",
      code: "APP_TYPE_ERROR",
      occurrences: 2,
      location: { path: "lib/a-very-long-application-source-name.dart", line: 14, column: 3 },
    },
    {
      sequence: 2,
      observedAt: 1010,
      source: "flutter",
      level: "warning",
      code: "APP_WARNING",
      occurrences: 1,
    },
  ],
};
const updatedRuntime: NativeRuntimeConsole = { ...runtime, sequence: 3 };
const timeline: NativeBuildTimeline = {
  sequence: 4,
  truncated: false,
  current: {
    id: "launch:2",
    startedAt: 1000,
    finishedAt: 1250,
    outcome: "failed",
    steps: [
      {
        sequence: 1,
        step: "packager",
        status: "skipped",
        observedAt: 1000,
        reason: "bundled-mode",
      },
      {
        sequence: 2,
        step: "build",
        status: "failed",
        observedAt: 1250,
        startedAt: 1000,
        finishedAt: 1250,
        durationMs: 250,
      },
    ],
  },
  previous: { id: "launch:1", startedAt: 100, finishedAt: 200, outcome: "succeeded", steps: [] },
};

test.each([320, 1280])(
  "safe app console and measured build timeline remain usable at CSS %ipx",
  async (width) => {
    fixture.width = width;
    await page.viewport(width, 800);
    const previousBodyStyle = document.body.getAttribute("style");
    document.body.style.margin = "0";
    document.body.style.background = captureTheme.colors.surface0;
    const container = document.createElement("div");
    container.style.cssText = `width:100%;box-sizing:border-box;padding:16px;min-height:100vh;background:${captureTheme.colors.surface0}`;
    document.body.append(container);
    const root = createRegistriesRoot(container),
      open = vi.fn();
    try {
      await act(async () =>
        root.render(
          <>
            <NativeRuntimeConsoleView snapshot={runtime} onOpenSource={open} />
            <NativeBuildTimelineView snapshot={timeline} />
          </>,
        ),
      );
      await page.screenshot({
        path: `../../../../../../../output/capmac-development-workflows/observations/console-timeline-collapsed-dark-${width}.png`,
      });
      await page.getByRole("button", { name: "App console", exact: true }).click();
      await expect
        .element(
          page.getByText("Safe summaries only. App text may contain secrets and stays private."),
        )
        .toBeVisible();
      await page.getByRole("textbox", { name: "Search app console" }).fill("type error");
      await expect.element(page.getByText(/The app reported a type error/u)).toBeVisible();
      expect(container.textContent).not.toContain("The app reported a warning.");
      await page
        .getByRole("button", { name: `Open app source ${runtime.records[0]!.location!.path}` })
        .click();
      expect(open).toHaveBeenCalledWith({
        path: runtime.records[0]!.location!.path,
        lineStart: 14,
        columnStart: 3,
      });
      await page.getByRole("button", { name: "Build timeline", exact: true }).click();
      await expect.element(page.getByText(/Native build · failed/u)).toBeVisible();
      await expect.element(page.getByText("Previous attempt · succeeded")).toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      if (width === 320)
        expect(
          page
            .getByRole("button", { name: "App console", exact: true })
            .element()
            .getBoundingClientRect().height,
        ).toBeGreaterThanOrEqual(40);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await page.screenshot({
        path: `../../../../../../../output/capmac-development-workflows/observations/console-timeline-dark-${width}.png`,
      });
      await act(async () =>
        root.render(
          <>
            <NativeRuntimeConsoleView snapshot={updatedRuntime} onOpenSource={open} />
            <NativeBuildTimelineView snapshot={timeline} />
          </>,
        ),
      );
      expect(
        (page.getByRole("textbox", { name: "Search app console" }).element() as HTMLInputElement)
          .value,
      ).toBe("type error");
    } finally {
      await act(async () => root.unmount());
      container.remove();
      if (previousBodyStyle === null) document.body.removeAttribute("style");
      else document.body.setAttribute("style", previousBodyStyle);
    }
  },
);

test("embedded in the side panel, the timeline is open and has no toggle of its own", async () => {
  fixture.width = 1280;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () => root.render(<NativeBuildTimelineView snapshot={timeline} embedded />));
    await expect.element(page.getByText(/Native build · failed/)).toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Build timeline" }))
      .not.toBeInTheDocument();
    await act(async () => root.render(<NativeBuildTimelineView embedded />));
    await expect.element(page.getByText("No build steps yet.")).toBeInTheDocument();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
