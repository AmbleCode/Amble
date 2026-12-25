import React, { act, useCallback, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Text, View } from "react-native";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SettingsCard, SettingsRow } from "./index";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { SPACING } from "@/styles/theme";
import { CONTROL_HEIGHTS, resolveLayoutValue } from "@/components/ui/control-geometry";

const fixture = vi.hoisted(() => ({
  compact: true,
  mode: "dark",
  scale: 1.4,
  help: vi.fn(),
  rate: vi.fn(),
  feedback: vi.fn(),
  guide: vi.fn(),
  inline: vi.fn(),
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: current() }),
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: ReturnType<typeof current>) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        }),
  };
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

function Rows({ height, busy }: { height: number; busy: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const styles = useMemo(
    () => ({
      viewport: { height, maxHeight: height, flexShrink: 1 },
      answer: { padding: SPACING[4] },
      inlineAction: { minWidth: 220 },
    }),
    [height],
  );
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const toggleHelp = useCallback(() => {
    fixture.help();
    setExpanded((value) => !value);
  }, []);
  return (
    <ScrollView testID="row-test-viewport" style={styles.viewport}>
      <SettingsCard testID="row-test-card">
        <SettingsRow
          testID="row-test-help"
          label="Help / FAQ for this device and your connected computers"
          hint="Accounts, access and interactive previews remain available without changing your work."
          stackOnCompact
        >
          <Button
            testID="row-test-help-action"
            accessibilityLabel="Help / FAQ"
            accessibilityState={accessibilityState}
            variant="outline"
            onPress={toggleHelp}
          >
            {expanded ? "Hide answers" : "Show answers"}
          </Button>
        </SettingsRow>
        {expanded ? (
          <View style={styles.answer}>
            <Text testID="row-test-answer">Existing accounts, access and preview guidance.</Text>
          </View>
        ) : null}
        <SettingsRow
          testID="row-test-rate"
          label="Rate Amble in the store on this device"
          hint="The explicit action opens the store; reading these settings does not open it."
          stackOnCompact
        >
          <Button
            testID="row-test-rate-action"
            variant="outline"
            disabled={busy}
            onPress={fixture.rate}
          >
            Rate Amble
          </Button>
        </SettingsRow>
        <SettingsRow
          testID="row-test-guide"
          label="Optional walkthrough for your work style and connected computers"
          hint="Open the guide only when you choose. Existing work and saved choices stay with their owners."
          stackOnCompact
        >
          <Button testID="row-test-guide-action" variant="outline" onPress={fixture.guide}>
            Open guide
          </Button>
        </SettingsRow>
        <SettingsRow
          testID="row-test-inline"
          label="Existing inline compact control"
          hint="This row retains compact inline wrapping instead of forcing every row to stack."
        >
          <Button
            testID="row-test-inline-action"
            variant="outline"
            style={styles.inlineAction}
            onPress={fixture.inline}
          >
            Existing action
          </Button>
        </SettingsRow>
      </SettingsCard>
    </ScrollView>
  );
}

test.each([
  { width: 337, mode: "light", scale: 1.4 },
  { width: 390, mode: "dark", scale: 1.4 },
  { width: 960, mode: "dark", scale: 1.4 },
])("real Settings actions remain reachable at $width/$mode/$scale", async (scenario) => {
  fixture.compact = scenario.width < 500;
  fixture.mode = scenario.mode;
  fixture.scale = scenario.scale;
  fixture.help.mockClear();
  fixture.rate.mockClear();
  fixture.guide.mockClear();
  fixture.inline.mockClear();
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(scenario.width, 800);
  container = document.createElement("div");
  Object.assign(container.style, {
    width: "calc(100vw - 32px)",
    margin: "16px auto",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  });
  document.body.append(container);
  root = createRoot(container);
  const render = (height: number, busy = false) =>
    act(async () => root!.render(<Rows height={height} busy={busy} />));
  await render(180);
  const viewport = page.getByTestId("row-test-viewport").element();
  const card = page.getByTestId("row-test-card").element();
  const revealVertically = async (action: HTMLElement) => {
    // Only scroll the real vertical owner. scrollIntoView could also scroll an
    // overflow-hidden card sideways, concealing the original clipping failure.
    await act(async () => {
      const outer = viewport.getBoundingClientRect();
      const bounds = action.getBoundingClientRect();
      viewport.scrollTop += bounds.top - outer.top - (outer.height - bounds.height) / 2;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    });
  };
  const exposedAction = (id: string, rowId: string) => {
    const action = page.getByTestId(id).element() as HTMLElement;
    const a = action.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const rowElement = page.getByTestId(rowId).element();
    const row = rowElement.getBoundingClientRect();
    const label = rowElement.firstElementChild!.getBoundingClientRect();
    const outer = viewport.getBoundingClientRect();
    const hit = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2);
    const controlHeight = resolveLayoutValue(CONTROL_HEIGHTS.md, {
      compactLayout: fixture.compact,
    });
    return (
      a.width >= controlHeight &&
      a.height >= controlHeight - 1 &&
      a.left >= c.left + SPACING[4] - 1 &&
      a.right <= c.right - SPACING[4] + 1 &&
      a.top >= row.top + SPACING[4] - 1 &&
      a.bottom <= row.bottom - SPACING[4] + 1 &&
      (!fixture.compact || a.top >= label.bottom + SPACING[3] - 1) &&
      a.top >= outer.top - 1 &&
      a.bottom <= outer.bottom + 1 &&
      card.scrollLeft === 0 &&
      hit !== null &&
      action.contains(hit)
    );
  };
  for (const name of ["help", "rate", "guide", "inline"]) {
    const action = page.getByTestId(`row-test-${name}-action`).element() as HTMLElement;
    await revealVertically(action);
    await expect
      .poll(() => exposedAction(`row-test-${name}-action`, `row-test-${name}`))
      .toBe(true);
  }
  expect(fixture.help).not.toHaveBeenCalled();
  expect(fixture.rate).not.toHaveBeenCalled();
  expect(fixture.guide).not.toHaveBeenCalled();
  const help = page.getByTestId("row-test-help-action");
  await revealVertically(help.element() as HTMLElement);
  await act(async () => help.click());
  await expect.element(help).toHaveAttribute("aria-expanded", "true");
  await expect.element(page.getByTestId("row-test-answer")).toBeVisible();
  expect(fixture.help).toHaveBeenCalledTimes(1);
  await render(520, true);
  await expect.element(page.getByTestId("row-test-rate-action")).toBeDisabled();
  expect(fixture.rate).not.toHaveBeenCalled();
  await render(180);
  await expect.element(help).toHaveAttribute("aria-expanded", "true");
  for (const name of ["rate", "guide", "inline"]) {
    const action = page.getByTestId(`row-test-${name}-action`);
    await revealVertically(action.element() as HTMLElement);
    await expect
      .poll(() => exposedAction(`row-test-${name}-action`, `row-test-${name}`))
      .toBe(true);
    await act(async () => action.click());
  }
  expect(fixture.rate).toHaveBeenCalledTimes(1);
  expect(fixture.guide).toHaveBeenCalledTimes(1);
  expect(fixture.inline).toHaveBeenCalledTimes(1);
  await revealVertically(help.element() as HTMLElement);
  await page.screenshot({
    path: `.vitest-screenshots/qa011-${scenario.width}-${scenario.mode}.png`,
  });
});
