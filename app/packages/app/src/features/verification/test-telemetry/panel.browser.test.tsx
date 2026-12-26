import { act, type ElementType } from "react";
import { cleanup, screen } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Theme } from "@/styles/theme";
import { TestTelemetryPanel } from "./panel";
import { createTestTelemetryModel } from "./model";
import { testClock } from "./testing";

const fixture = vi.hoisted(() => ({ width: 1280, theme: "dark" }));
// Real themed content, modal, scrolling and footer. The browser harness cannot mount the native
// bottom-sheet presentation (its Gorhom stub draws nothing); compact device acceptance is separate.
vi.mock("@/components/adaptive-modal-sheet-layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/adaptive-modal-sheet-layout")>()),
  presentsAsCompactSheet: () => false,
}));
vi.mock("@/constants/layout", async () => ({
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  ...(await vi.importActual("@/constants/layout")),
  useIsCompactFormFactor: () => fixture.width < 720,
}));
vi.mock("react-native-unistyles", async () => {
  const React = await import("react");
  const { StyleSheet: native } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = (): Theme => (fixture.theme === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    StyleSheet: {
      ...native,
      create: (value: Styles | ((input: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof value === "function" ? value(theme())[key] : value[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: theme(), rt: {}, breakpoint: undefined }),
    UnistylesRuntime: { themeName: fixture.theme },
    withUnistyles: (Component: ElementType, mapping?: (input: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (input: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
afterEach(cleanup);

test.each([
  { width: 1280, theme: "dark" },
  { width: 390, theme: "light" },
])("local capture and manual outcomes stay truthful at $width/$theme", async ({ width, theme }) => {
  fixture.width = width;
  fixture.theme = theme;
  await page.viewport(width, 844);
  const clock = testClock();
  let exported = "";
  const model = createTestTelemetryModel(clock.environment, async (text) => {
    exported = text;
    return "browser";
  });
  const close = model.attach();
  const mount = (visible: boolean) => (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <TestTelemetryPanel visible={visible} onClose={() => {}} model={model} />
    </SafeAreaProvider>
  );
  const view = render(mount(true));
  try {
    expect(await screen.findByText("Off", { exact: true })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Export snapshot" }).getAttribute("aria-disabled"),
    ).toBe("true");
    await page.getByRole("button", { name: "Start capture", exact: true }).click();
    expect(screen.getByText("Recording", { exact: true })).toBeTruthy();
    await page.getByRole("button", { name: "Record manual observation", exact: true }).click();
    expect((await screen.findByRole("alert")).textContent).toContain("Choose a manual outcome");
    // Model intent is injected here; actual platform Combobox selection has separate acceptance.
    act(() => {
      model.selectFeature("DESK-01");
      model.selectCase("revocation");
      model.selectOutcome("blocked");
    });
    await page.getByRole("button", { name: "Record manual observation", exact: true }).click();
    expect(screen.getByText("Manual observation recorded.")).toBeTruthy();
    act(() => model.beginDiagnostics()("completed"));
    expect(screen.getByText("1 manual observation · 1 automatic event")).toBeTruthy();
    expect(screen.getByText(/They do not verify feature behavior/)).toBeTruthy();
    view.rerender(mount(false));
    view.rerender(mount(true));
    expect(model.getSnapshot()).toMatchObject({
      feature: "DESK-01",
      case: "revocation",
      outcome: "blocked",
    });
    await page.getByRole("button", { name: "Stop capture", exact: true }).click();
    expect(screen.getByText("Stopped", { exact: true })).toBeTruthy();
    await page.getByRole("button", { name: "Export snapshot", exact: true }).click();
    expect(
      await screen.findByText("Download started. Check your device for the file."),
    ).toBeTruthy();
    expect(JSON.parse(exported).observations).toHaveLength(2);
    await page.getByRole("button", { name: "Clear session", exact: true }).click();
    expect(screen.getByText("Off", { exact: true })).toBeTruthy();
    expect(clock.timers.size).toBe(0);
  } finally {
    view.unmount();
    close();
  }
});

test("failed export retains observations and provides an inline retry path", async () => {
  const clock = testClock();
  const model = createTestTelemetryModel(clock.environment, async () => {
    throw new Error("private-token-path");
  });
  const close = model.attach();
  model.start();
  model.selectOutcome("fail");
  model.recordManual();
  const view = render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <TestTelemetryPanel visible onClose={() => {}} model={model} />
    </SafeAreaProvider>,
  );
  try {
    await page.getByRole("button", { name: "Export snapshot", exact: true }).click();
    expect((await screen.findByRole("alert")).textContent).toContain("Your session is retained");
    expect(screen.getByRole("alert").textContent).not.toContain("private-token-path");
    expect(model.getSnapshot().capture.manual).toBe(1);
    expect(
      screen.getByRole("button", { name: "Export snapshot" }).getAttribute("aria-disabled"),
    ).not.toBe("true");
  } finally {
    view.unmount();
    close();
  }
});
