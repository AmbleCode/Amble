import React, { act, createElement, StrictMode, type ElementType } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { strFromU8, unzipSync } from "fflate";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { RenderedAppViewer } from "./rendered-app-viewer";
import type { AppRenderedSession, AppStreamClient } from "./browser-channel";
import { i18n } from "@/i18n/i18next";
import {
  darkTheme as expectedDarkTheme,
  lightTheme as expectedLightTheme,
  type Theme,
} from "@/styles/theme";

const appearance = vi.hoisted(() => ({ width: 1280, dark: false, scale: 1 }));
const io = vi.hoisted(() => ({
  copy: vi.fn(async (_text: string) => true),
  save: vi.fn(async (_bytes: Uint8Array, _name: string, _active: () => boolean) => {}),
}));
// Restore the installed compact presenter; the global native-only alias returns null.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
// The isolated compact sheet needs a native sheet host that this browser harness does not
// provide; exercise the report with the dialog presentation, like the other compact-width suites.
vi.mock("@/components/adaptive-modal-sheet-layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  presentsAsCompactSheet: () => false,
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: io.copy }));
vi.mock("@/features/file-previews/file-downloads", () => ({ saveGeneratedArchive: io.save }));
vi.mock("@/utils/app-version", () => ({ resolveAppVersion: () => "test-client" }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => appearance.width < 700,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = (): Theme => {
    const theme = appearance.dark ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * appearance.scale]),
      ) as Theme["fontSize"],
    };
  };
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (Component: ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => {} },
  };
});

const mounted: { root: Root; container: HTMLDivElement }[] = [];
const fixtureRootStyle = { flex: 1 };
const fixtureBack = () => {};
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
});
afterEach(async () => {
  try {
    for (const { root, container } of mounted.splice(0)) {
      await act(async () => root.unmount());
      container.remove();
    }
    io.copy.mockClear();
    io.save.mockClear();
  } finally {
    restoreSubtitleDiagnostics();
  }
});
function createFixtureClient(
  current: AppRenderedSession,
  sender: { serverId: string; daemonPublicKeyB64: string },
): AppStreamClient {
  return {
    openRendered: vi.fn(async () => current),
    connections: () => [{ connectionId: "saved", label: "Shared notes", ...sender }],
    enroll: vi.fn(),
    enrollTeam: vi.fn(),
    refreshLinks: vi.fn(),
    open: vi.fn(),
    openNative: vi.fn(),
    openBuildDownloads: vi.fn(),
  };
}

function fixture() {
  const sender = { serverId: "test-host", daemonPublicKeyB64: "test-key" };
  const context = {
    version: 1 as const,
    previewSession: "a".repeat(32),
    observedAt: 1000,
    build: { state: "unknown" as const },
  };
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 8;
  canvas.getContext("2d")!.fillRect(0, 0, 8, 8);
  const jpeg = Uint8Array.from(atob(canvas.toDataURL("image/jpeg").split(",")[1]!), (char) =>
    char.charCodeAt(0),
  );
  const current: AppRenderedSession = {
    width: 1280,
    height: 800,
    reportContext: vi.fn(async () => context),
    frame: vi.fn(async () => jpeg),
    input: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const client = createFixtureClient(current, sender);
  const container = document.createElement("div");
  Object.assign(container.style, {
    display: "flex",
    flexDirection: "column",
    width: "100%",
    height: "850px",
    background: appearance.dark ? "#18181b" : "#fff",
  });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  mounted.push({ root, container });
  const render = (id = "saved", title = "Shared notes") =>
    act(() =>
      root.render(
        <StrictMode>
          <GestureHandlerRootView style={fixtureRootStyle}>
            <BottomSheetModalProvider>
              <RenderedAppViewer
                client={client}
                connectionId={id}
                title={title}
                onBack={fixtureBack}
              />
            </BottomSheetModalProvider>
          </GestureHandlerRootView>
        </StrictMode>,
      ),
    );
  render();
  return { current, client, container, render, sender };
}

for (const width of [1280, 390, 320]) {
  test(`real recipient report flow retains notes and exports only reviewed context at ${width}`, async () => {
    appearance.width = width;
    appearance.dark = width !== 1280;
    appearance.scale = width === 320 ? 1.3 : 1;
    await page.viewport(width, 900);
    const { current, client, render } = fixture();
    await page.getByRole("button", { name: "Report a problem", exact: true }).click();
    await expect.element(page.getByTestId("app-bug-report-sheet")).toBeVisible();
    const reportSheet = page.getByTestId("app-bug-report-sheet");
    const subtitle = reportSheet.getByText("Shared notes", { exact: true });
    const initialDark = appearance.dark;
    const expectedTheme = initialDark ? expectedDarkTheme : expectedLightTheme;
    await expect.element(subtitle).toHaveStyle({ color: expectedTheme.colors.foregroundMuted });
    appearance.dark = !initialDark;
    render();
    await expect.element(subtitle).toHaveStyle({
      color: (initialDark ? expectedLightTheme : expectedDarkTheme).colors.foregroundMuted,
    });
    appearance.dark = initialDark;
    render();
    await expect.element(subtitle).toHaveStyle({ color: expectedTheme.colors.foregroundMuted });
    await expect
      .element(page.getByRole("button", { name: "Export ZIP", exact: true }))
      .toBeEnabled();
    await page
      .getByRole("textbox", { name: "Steps to reproduce", exact: true })
      .fill("Open Notes\nPress Save");
    await page
      .getByRole("textbox", { name: "Actual result", exact: true })
      .fill("The typed note disappears");
    await page.getByRole("switch", { name: "Include client details", exact: true }).click();
    await page.getByRole("button", { name: "Export ZIP", exact: true }).click();
    await expect.poll(() => io.save.mock.calls.length).toBe(1);
    const files = unzipSync(io.save.mock.calls[0]![0]);
    const report = JSON.parse(strFromU8(files["report.json"]!));
    expect(report.context).toEqual({
      version: 1,
      previewSession: "a".repeat(32),
      observedAt: 1000,
      build: { state: "unknown" },
    });
    expect(report.actual).toBe("The typed note disappears");
    expect(report.device).toBeUndefined();
    expect(files["app.jpg"]).toEqual(await current.frame());
    await page.getByRole("button", { name: "Copy text", exact: true }).click();
    await expect.poll(() => io.copy.mock.calls.length).toBe(1);
    expect(io.copy.mock.calls[0]![0]).toContain("The typed note disappears");
    const sheet = page.getByTestId("app-bug-report-sheet").element() as HTMLElement;
    expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth);
    for (const node of sheet.querySelectorAll("textarea,button,[role=button],[role=switch]")) {
      const bounds = node.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width + 1);
    }
    expect(client.open).not.toHaveBeenCalled();
    expect(client.openNative).not.toHaveBeenCalled();
    expect(client.openBuildDownloads).not.toHaveBeenCalled();
    expect(
      subtitleDiagnostics.filter(
        (message) => message.includes("Unexpected text node") && message.includes("Shared notes"),
      ),
    ).toEqual([]);
    await reportSheet.screenshot({
      path: `.vitest-screenshots/app-report-context-${width}.png`,
    });
  });
}

test("unsupported host explains capture without disabling the ordinary preview", async () => {
  appearance.width = 1280;
  appearance.scale = 1;
  appearance.dark = false;
  await page.viewport(1280, 900);
  const { current } = fixture();
  current.reportContext = vi.fn(async () => undefined);
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("This host cannot provide report context");
  await expect
    .element(page.getByRole("button", { name: "Export ZIP", exact: true }))
    .toBeDisabled();
  expect(io.save).not.toHaveBeenCalled();
  expect(current.frame).toHaveBeenCalled();
});

test("replacing the selected app retires the open report and never exports its capture", async () => {
  appearance.width = 1280;
  appearance.scale = 1;
  appearance.dark = false;
  await page.viewport(1280, 900);
  const { render } = fixture();
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Export ZIP", exact: true })).toBeEnabled();
  render("another", "Another shared app");
  await expect.element(page.getByTestId("app-bug-report-sheet")).not.toBeInTheDocument();
  expect(io.save).not.toHaveBeenCalled();
  expect(io.copy).not.toHaveBeenCalled();
});

test("denied export keeps editable reproduction notes and shows a local recovery", async () => {
  appearance.width = 1280;
  appearance.scale = 1;
  appearance.dark = false;
  await page.viewport(1280, 900);
  const { current, client } = fixture();
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Export ZIP", exact: true })).toBeEnabled();
  await page
    .getByRole("textbox", { name: "Actual result", exact: true })
    .fill("Keep my reproduction");
  current.reportContext = vi.fn(async () => {
    throw new Error("PREVIEW_ACCESS_DENIED");
  });
  const opensBeforeDenial = vi.mocked(client.openRendered).mock.calls.length;
  await page.getByRole("button", { name: "Export ZIP", exact: true }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("Could not copy or export");
  await expect
    .element(page.getByRole("textbox", { name: "Actual result", exact: true }))
    .toHaveValue("Keep my reproduction");
  expect(io.save).not.toHaveBeenCalled();
  expect(client.openRendered).toHaveBeenCalledTimes(opensBeforeDenial);
  expect(document.body.textContent).not.toContain("App disconnected");
});

test("actual frame disconnect preserves only unsent notes for explicit reuse with a fresh capture", async () => {
  appearance.width = 1280;
  appearance.scale = 1;
  appearance.dark = false;
  await page.viewport(1280, 900);
  const { current } = fixture();
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Export ZIP", exact: true })).toBeEnabled();
  await page
    .getByRole("textbox", { name: "Actual result", exact: true })
    .fill("Keep these unsent notes");
  vi.mocked(current.frame).mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED"));
  await expect.element(page.getByRole("button", { name: "Reopen app", exact: true })).toBeVisible();
  await expect.element(page.getByTestId("app-bug-report-sheet")).not.toBeInTheDocument();
  current.reportContext = vi.fn<NonNullable<AppRenderedSession["reportContext"]>>(async () => ({
    version: 1,
    previewSession: "b".repeat(32),
    observedAt: 2000,
    build: { state: "unknown" },
  }));
  await page.getByRole("button", { name: "Reopen app", exact: true }).click();
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Use previous notes", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Actual result", exact: true }))
    .toHaveValue("");
  await page.getByRole("button", { name: "Use previous notes", exact: true }).click();
  await expect
    .element(page.getByRole("textbox", { name: "Actual result", exact: true }))
    .toHaveValue("Keep these unsent notes");
  await page.getByRole("button", { name: "Export ZIP", exact: true }).click();
  await expect.poll(() => io.save.mock.calls.length).toBe(1);
  const report = JSON.parse(strFromU8(unzipSync(io.save.mock.calls[0]![0])["report.json"]!));
  expect(report.context.previewSession).toBe("b".repeat(32));
  expect(report.actual).toBe("Keep these unsent notes");
});

test("a different selected app cannot inherit the previous connection's unsent text", async () => {
  appearance.width = 1280;
  appearance.scale = 1;
  appearance.dark = false;
  await page.viewport(1280, 900);
  const { render } = fixture();
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Export ZIP", exact: true })).toBeEnabled();
  await page
    .getByRole("textbox", { name: "Actual result", exact: true })
    .fill("Private old app draft");
  render("another", "Another shared app");
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Export ZIP", exact: true })).toBeEnabled();
  await expect
    .element(page.getByRole("textbox", { name: "Actual result", exact: true }))
    .toHaveValue("");
  expect(document.body.textContent).not.toContain("Private old app draft");
});

test("a replaced host key on the same connection cannot inherit unsent reproduction text", async () => {
  appearance.width = 1280;
  appearance.scale = 1;
  appearance.dark = false;
  await page.viewport(1280, 900);
  const { render, sender } = fixture();
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Export ZIP", exact: true })).toBeEnabled();
  await page
    .getByRole("textbox", { name: "Actual result", exact: true })
    .fill("Private old host draft");
  sender.daemonPublicKeyB64 = "replacement-host-key";
  render();
  await page.getByRole("button", { name: "Report a problem", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Export ZIP", exact: true })).toBeEnabled();
  await expect
    .element(page.getByRole("textbox", { name: "Actual result", exact: true }))
    .toHaveValue("");
  expect(document.body.textContent).not.toContain("Private old host draft");
});
