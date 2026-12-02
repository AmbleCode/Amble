import React, { act, createElement, useCallback, useMemo, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { DependencyAlertsPanel, type DependencyAlertsPanelProps } from "./panel";
import type { DependencyAlertsClient } from "./model";
import type { DependencyAlertsSnapshot } from "@getpaseo/protocol/dependency-alerts";
import { i18n } from "@/i18n/i18next";
const fixture = vi.hoisted(() => ({ theme: "light", width: 1280 }));
// Exercise the installed compact presenter instead of the default native-only null aliases.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock(
  "react-native-safe-area-context",
  async () => import("react-native-safe-area-context/src/index"),
);
const CAPTURES = `../../../../../../output/kilo-native-diagnostics-20261024/canonical-browser-${new Date().toISOString().replaceAll(":", "-")}`;
const ROOT_STYLE = { flex: 1 };
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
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
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    useUnistyles: () => ({ theme: current(), rt: {} }),
  };
});
let root: Root | null = null;
let container: HTMLDivElement | null = null;
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});
const snapshot: DependencyAlertsSnapshot = {
  repository: "long-project-name/long-repository-name-for-a-review",
  fetchedAt: "2026-10-24T12:00:00Z",
  limited: false,
  alerts: [
    {
      number: 42,
      state: "open",
      severity: "high",
      package: "@example/long-package-name-for-review",
      ecosystem: "npm",
      manifest: "packages/example/package-lock.json",
      scope: "runtime",
      summary: "A vulnerable dependency requires checking actual usage before choosing a fix.",
      advisory: "GHSA-abcd-1234-abcd",
      vulnerableRange: "<2.0.0",
      patchedVersion: "2.0.0",
      updatedAt: "2026-10-24T12:00:00Z",
    },
  ],
};
function Fixture({
  read,
  supported,
  onDraft,
}: {
  read: DependencyAlertsClient["getDependencyAlerts"];
  supported: boolean;
  onDraft: ReturnType<DependencyAlertsPanelProps["createDraftWriter"]>;
}) {
  const client = useMemo(() => ({ getDependencyAlerts: read }), [read]);
  const createDraftWriter = useCallback(() => onDraft, [onDraft]);
  const metrics = useMemo(
    () => ({
      frame: { x: 0, y: 0, width: fixture.width, height: 900 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
    }),
    [],
  );
  return (
    <GestureHandlerRootView style={ROOT_STYLE}>
      <SafeAreaProvider initialMetrics={metrics}>
        <BottomSheetModalProvider>
          <DependencyAlertsPanel
            client={client}
            workspaceId="workspace"
            cwd="approved"
            active
            supported={supported}
            createDraftWriter={createDraftWriter}
          />
        </BottomSheetModalProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
async function mount(read = vi.fn(async () => snapshot), supported = true) {
  container = document.createElement("div");
  container.style.cssText =
    "max-width:760px;margin:0 auto;min-width:0;height:900px;display:flex;flex-direction:column";
  container.style.background = fixture.theme === "dark" ? "#09090b" : "#ffffff";
  document.body.style.background = container.style.background;
  document.body.append(container);
  root = createRoot(container);
  const onDraft = vi.fn(async (_text: string, current: () => boolean) => current());
  await act(async () => {
    root!.render(<Fixture read={read} supported={supported} onDraft={onDraft} />);
  });
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  return { read, onDraft };
}
async function selectSeverity(current: string, next: string) {
  await act(async () => {
    await page.getByRole("button", { name: `Severity (${current})`, exact: true }).click();
  });
  await expect.element(page.getByText(next, { exact: true })).toBeVisible();
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await act(async () => {
    await page.getByRole("button", { name: next, exact: true }).click();
  });
  await expect
    .element(page.getByRole("button", { name: `Severity (${next})`, exact: true }))
    .toBeVisible();
}
async function capture(name: string) {
  window.scrollTo(0, 0);
  const height = Math.max(900, Math.ceil(container!.getBoundingClientRect().bottom) + 20);
  try {
    await page.viewport(fixture.width, height);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    console.info(
      "dependency-capture",
      JSON.stringify({
        name,
        cssWidth: fixture.width,
        cssHeight: height,
        devicePixelRatio: window.devicePixelRatio,
        frame: window.frameElement?.getBoundingClientRect().toJSON(),
      }),
    );
    await page.screenshot({
      path: `${CAPTURES}/${name}.png`,
    });
  } finally {
    await page.viewport(fixture.width, 900);
  }
}
for (const [theme, width] of [
  ["light", 1280],
  ["dark", 390],
  ["dark", 320],
] as const) {
  test(`reads, prepares, preserves edits and explicitly appends ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    const { read, onDraft } = await mount();
    expect(read).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Refresh alerts", exact: true }).click();
    await selectSeverity("All severities", "Critical");
    await expect
      .element(page.getByText("No alerts match this filter.", { exact: true }))
      .toBeVisible();
    await selectSeverity("Critical", "High");
    await page
      .getByRole("button", {
        name: "Alert 42: @example/long-package-name-for-review, high",
        exact: true,
      })
      .click();
    await page.getByRole("button", { name: "Prepare repair draft", exact: true }).click();
    const editor = page.getByRole("textbox", { name: "Dependency repair draft", exact: true });
    await expect.element(editor).toHaveValue(expect.stringContaining("untrusted source data"));
    await editor.fill(
      "Investigate this dependency and run the project's declared tests. Keep my edits.",
    );
    expect(onDraft).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    await capture(`dependency-draft-${theme}-${width}`);
    if (width === 320) {
      container!.style.cssText += ";width:80%;margin:0;zoom:1.25";
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
      await capture("dependency-draft-dark-320-zoom125");
    }
    await page.getByRole("button", { name: "Add to conversation draft", exact: true }).click();
    expect(onDraft).toHaveBeenCalledWith(
      expect.stringContaining("Keep my edits"),
      expect.any(Function),
    );
    expect(read).toHaveBeenCalledTimes(3);
  });
}
test("unsupported and failed reads keep recovery truthful", async () => {
  fixture.theme = "light";
  fixture.width = 390;
  await page.viewport(390, 900);
  const read = vi.fn(async (): Promise<DependencyAlertsSnapshot> => {
    throw new Error("DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE");
  });
  await mount(read);
  await page.getByRole("button", { name: "Refresh alerts", exact: true }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Check repository security access");
  await capture("dependency-access-unavailable-light-390");
  expect(read).toHaveBeenCalledTimes(1);
  act(() => root?.unmount());
  root = null;
  container?.remove();
  await mount(
    vi.fn(async () => snapshot),
    false,
  );
  await expect
    .element(page.getByRole("button", { name: "Refresh alerts", exact: true }))
    .toBeDisabled();
  await expect
    .element(
      page.getByText("Update Amble on this computer to read dependency alerts.", { exact: true }),
    )
    .toBeVisible();
});
