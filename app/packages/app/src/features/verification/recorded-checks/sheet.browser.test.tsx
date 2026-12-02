import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { i18n } from "@/i18n/i18next";
import { darkTheme as expectedDarkTheme, lightTheme as expectedLightTheme } from "@/styles/theme";
import { RecordedChecksSheet } from "./sheet";
import { openRecording, type RecordingClient } from "./model";

const fixture = vi.hoisted(() => ({ theme: "light", width: 1280 }));
// Restore the installed compact presenter; the global native-only alias returns null.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  useSegments: () => [],
  useFocusEffect: () => undefined,
  usePathname: () => "/",
  router: { push: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
}));
const mounts: { root: Root; container: HTMLDivElement }[] = [];
const fixtureRootStyle = { flex: 1 };
const subtitleDiagnostics: string[] = [];
let restoreSubtitleDiagnostics = () => {};
beforeEach(() => {
  subtitleDiagnostics.length = 0;
  const forwardError = console.error.bind(console);
  const forwardWarn = console.warn.bind(console);
  const error = vi.spyOn(console, "error").mockImplementation((...args) => {
    subtitleDiagnostics.push(args.map(String).join(" "));
    forwardError(...args);
  });
  const warn = vi.spyOn(console, "warn").mockImplementation((...args) => {
    subtitleDiagnostics.push(args.map(String).join(" "));
    forwardWarn(...args);
  });
  restoreSubtitleDiagnostics = () => {
    error.mockRestore();
    warn.mockRestore();
  };
});
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  try {
    for (const { root, container } of mounts.splice(0)) {
      act(() => root.unmount());
      container.remove();
    }
  } finally {
    restoreSubtitleDiagnostics();
  }
});
for (const theme of ["light", "dark"])
  for (const width of [1280, 390]) {
    test(`real recording sheet preserves reviewed source and explicitly saves ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      await page.viewport(width, 900);
      const source = "import { test } from '@playwright/test';\ntest('flow', async () => {});\n";
      const client = {
        createTerminal: vi.fn(),
        killTerminal: vi.fn(),
        listTerminals: vi.fn(),
        readFile: vi.fn(),
        importFile: vi.fn(async () => ({ status: "imported", revision: "saved", error: null })),
      } as unknown as RecordingClient;
      const run = vi.fn(async () => ({ runId: "run" }));
      const model = openRecording({
        client,
        cwd: "/project",
        workspaceId: "workspace",
        url: "http://localhost:3000",
        current: () => true,
        createId: () => "a".repeat(32),
        retain: vi.fn(),
        run,
        terminalCreated: vi.fn(),
        draft: {
          id: "a".repeat(32),
          terminalId: null,
          source,
          path: "e2e/checkout-flow.spec.ts",
          saved: null,
        },
      });
      const container = document.createElement("div");
      Object.assign(container.style, {
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "850px",
      });
      document.body.append(container);
      const root = createRoot(container);
      mounts.push({ root, container });
      const context = "Studio computer · Checkout project · http://localhost:3000";
      const render = (visible: boolean, label = context) =>
        act(() =>
          root.render(
            <GestureHandlerRootView style={fixtureRootStyle}>
              <BottomSheetModalProvider>
                <RecordedChecksSheet
                  model={model}
                  visible={visible}
                  context={label}
                  disabledReason={null}
                  onClose={vi.fn()}
                />
              </BottomSheetModalProvider>
            </GestureHandlerRootView>,
          ),
        );
      render(true);
      const subtitle = page.getByText(context, { exact: true });
      const expectedTheme = theme === "dark" ? expectedDarkTheme : expectedLightTheme;
      await expect.element(subtitle).toHaveStyle({ color: expectedTheme.colors.foregroundMuted });
      fixture.theme = theme === "dark" ? "light" : "dark";
      render(true, `${context} · Review`);
      await expect.element(page.getByText(`${context} · Review`, { exact: true })).toHaveStyle({
        color: (theme === "dark" ? expectedLightTheme : expectedDarkTheme).colors.foregroundMuted,
      });
      fixture.theme = theme;
      render(true);
      await expect.element(subtitle).toHaveStyle({ color: expectedTheme.colors.foregroundMuted });
      expect(client.createTerminal).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
      await page
        .getByRole("textbox", { name: "Generated test source" })
        .fill(source + "// reviewed change\n");
      render(false);
      render(true);
      await expect
        .element(page.getByRole("textbox", { name: "Generated test source" }))
        .toHaveValue(source + "// reviewed change\n");
      await page.getByTestId("recorded-checks-save").click();
      await expect.poll(() => model.getSnapshot().saved?.path).toBe("e2e/checkout-flow.spec.ts");
      expect(client.importFile).toHaveBeenCalledWith(
        expect.objectContaining({ path: "e2e/checkout-flow.spec.ts", expectedRevision: null }),
      );
      expect(run).not.toHaveBeenCalled();
      const sheet = page.getByTestId("recorded-checks-sheet");
      await expect.element(sheet).toBeVisible();
      await sheet.screenshot({ path: `.vitest-screenshots/recorded-checks-${theme}-${width}.png` });
      await page.getByTestId("recorded-checks-run").click();
      await expect.poll(() => run.mock.calls.length).toBe(1);
      expect(
        subtitleDiagnostics.filter(
          (message) => message.includes("Unexpected text node") && message.includes(context),
        ),
      ).toEqual([]);
      model.dispose();
    });
  }
