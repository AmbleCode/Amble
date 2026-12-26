import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { act, type ComponentProps, type ElementType } from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppDiagnosticHost } from "@/components/app-diagnostic-host";
import { useAppDiagnosticStore } from "@/diagnostics/store";
import { i18n } from "@/i18n/i18next";

type DiagnosticSheetProps = ComponentProps<
  typeof import("@/components/app-diagnostic-sheet").AppDiagnosticSheet
>;
const fixture = vi.hoisted(() => ({ exports: [] as string[] }));

vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => true,
}));
vi.mock("@/utils/app-version", () => ({ resolveAppVersion: () => "0.1.8-test" }));
vi.mock("@/constants/build-profile", () => ({ isDevelopmentBuild: false, isProfileBuild: false }));
vi.mock("expo-router", () => ({ usePathname: () => "/library" }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("@/features/file-previews/device-file-save", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  saveFileToDevice: vi.fn(async (bytes: Uint8Array) => {
    fixture.exports.push(new TextDecoder().decode(bytes));
    return "browser";
  }),
}));
// Keep the actual parent sheet/portal owner and production AppDiagnosticHost visibility wiring.
// Support-report collection is deliberately outside this regression fixture.
const diagnosticFixtureHeader = vi.hoisted(() => ({ title: "Diagnostics fixture" }));

vi.mock("@/components/app-diagnostic-sheet", () => ({
  AppDiagnosticSheet: ({ visible, onClose, testSessionEntry }: DiagnosticSheetProps) => (
    <AdaptiveModalSheet visible={visible} onClose={onClose} header={diagnosticFixtureHeader}>
      {testSessionEntry}
    </AdaptiveModalSheet>
  ),
}));
vi.mock("react-native-unistyles", async () => {
  const React = await import("react");
  const { StyleSheet: native } = await import("react-native");
  const { darkTheme: theme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    StyleSheet: {
      ...native,
      create: (value: Styles | ((input: typeof theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof value === "function" ? value(theme)[key] : value[key],
          },
        ),
    },
    useUnistyles: () => ({ theme, rt: {}, breakpoint: undefined }),
    UnistylesRuntime: { themeName: "dark" },
    withUnistyles: (Component: ElementType, mapping?: (input: typeof theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (input: typeof theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
        });
      },
  };
});

const diagnosticFixtureMetrics = {
  frame: { x: 0, y: 0, width: 1280, height: 1000 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
afterEach(() => {
  cleanup();
  act(() => useAppDiagnosticStore.getState().close());
  fixture.exports.length = 0;
});

test("closing Diagnostics retires the child and open selector without stopping capture or losing selections", async () => {
  await page.viewport(1280, 1000);
  act(() => useAppDiagnosticStore.getState().open());
  render(
    <SafeAreaProvider initialMetrics={diagnosticFixtureMetrics}>
      <AppDiagnosticHost />
    </SafeAreaProvider>,
  );
  await page.getByRole("button", { name: "Local test session", exact: true }).click();
  await page.getByRole("button", { name: "Start capture", exact: true }).click();
  expect(await screen.findByText("Recording", { exact: true })).toBeTruthy();

  await page.getByRole("button", { name: /^Workflow \(/ }).click();
  await page
    .getByRole("option", { name: "DESK-01: Built-in whole desktop/app streams", exact: true })
    .or(
      page.getByRole("button", {
        name: "DESK-01: Built-in whole desktop/app streams",
        exact: true,
      }),
    )
    .click();
  await page.getByRole("button", { name: /^Case \(/ }).click();
  await page
    .getByRole("option", { name: "revocation", exact: true })
    .or(page.getByRole("button", { name: "revocation", exact: true }))
    .click();
  await page.getByRole("button", { name: /^Your outcome \(/ }).click();
  await page.getByRole("button", { name: "blocked", exact: true }).click();
  await page.getByRole("button", { name: "Record manual observation", exact: true }).click();
  expect(await screen.findByText("Manual observation recorded.")).toBeTruthy();
  await page.getByRole("button", { name: "Export snapshot", exact: true }).click();
  await waitFor(() => expect(fixture.exports).toHaveLength(1));
  const before = JSON.parse(fixture.exports[0]!);

  // Leave a real SelectField/Combobox portal open when the existing parent owner hides.
  await page.getByRole("button", { name: /^Workflow \(/ }).click();
  const option = { name: /^NAV-01: Projects startup, selected work, Guided\/Developer$/ };
  expect(await screen.findByRole("button", option)).toBeTruthy();
  act(() => useAppDiagnosticStore.getState().close());
  await waitFor(() => {
    expect(screen.queryByTestId("test-telemetry-panel")).toBeNull();
    expect(screen.queryByRole("button", option)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Record manual observation$/ })).toBeNull();
  });

  act(() => useAppDiagnosticStore.getState().open());
  const entry = { name: /^Local test session · Recording$/ };
  expect(await screen.findByRole("button", entry)).toBeTruthy();
  expect(screen.queryByTestId("test-telemetry-panel")).toBeNull();
  expect(screen.queryByRole("button", option)).toBeNull();
  await page.getByRole("button", entry).click();
  expect(await screen.findByText("Recording", { exact: true })).toBeTruthy();
  expect(
    screen.getByRole("button", {
      name: /^Workflow \(DESK-01: Built-in whole desktop\/app streams\)$/,
    }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Case \(revocation\)$/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Your outcome \(blocked\)$/ })).toBeTruthy();
  expect(screen.queryByRole("button", option)).toBeNull();
  await page.getByRole("button", { name: "Export snapshot", exact: true }).click();
  await waitFor(() => expect(fixture.exports).toHaveLength(2));
  const after = JSON.parse(fixture.exports[1]!);
  expect(after).toMatchObject({ status: "recording", session: before.session, manual: 1 });
  expect(after.observations.filter((item: { kind: string }) => item.kind === "manual")).toEqual(
    before.observations.filter((item: { kind: string }) => item.kind === "manual"),
  );
  await page.getByRole("button", { name: "Stop capture", exact: true }).click();
});
