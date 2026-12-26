// The pending-continuation pill, inside the real composer track bar, beside the queue and
// background-work pills. Checks that it is one pill tall, that its text ellipsizes, and that all
// four actions stay reachable from the one overflow affordance.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ElementType, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Text, View } from "react-native";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { composerPillStyles } from "@/composer/pill-styles";
import { ComposerTrackBar } from "@/composer/tracks";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import { darkTheme, lightTheme } from "@/styles/theme";
import { AutoRestartNotice } from "./notice";

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  text: "Will continue at 8:00 PM on Gemini Key",
  countdown: "in 1h 19m",
  error: null as string | null,
  canCancel: true,
  pending: false,
  cancelLabel: "Cancel",
  actions: {
    sendNow: vi.fn(),
    later: vi.fn(),
    cancel: vi.fn(),
    edit: vi.fn(),
    closeEditor: vi.fn(),
  },
}));

// The real palettes, switched between renders, so the pill is checked in both appearances.
vi.mock("react-native-unistyles", async () => {
  const React = (await import("react")).default;
  const { darkTheme: dark, lightTheme: light } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? dark : light);
  type Styles = Record<string, unknown>;
  const absoluteFill = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined, getTheme: () => current() },
    StyleSheet: {
      absoluteFill,
      absoluteFillObject: absoluteFill,
      hairlineWidth: 1,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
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
        return React.createElement(Component, {
          ...mapping?.(current()),
          ...uniProps?.(current()),
          ...props,
        });
      },
  };
});

vi.mock("./notice-model", () => ({
  useAutoRestartCard: () => ({
    item: {
      id: "auto-restart-1",
      kind: "auto-restart",
      canStop: true,
      description: "Auto Restart: will continue at 8:00 PM on Gemini Key",
      nextRunAt: new Date(Date.now() + 79 * 60_000).toISOString(),
    },
    text: fixture.text,
    now: Date.now(),
    scheduleId: "schedule-1",
    client: {},
    error: fixture.error,
    editing: null,
    canCancel: fixture.canCancel,
    cancelLabel: fixture.cancelLabel,
    countdown: fixture.countdown,
    pending: fixture.pending,
    ...fixture.actions,
  }),
}));

vi.mock("@/components/schedules/schedule-form-sheet", () => ({
  ScheduleFormSheet: () => null,
}));

let root: Root;
let container: HTMLDivElement;

async function show(children: ReactNode) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(<QueryClientProvider client={queries}>{children}</QueryClientProvider>),
  );
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.mode = "dark";
  fixture.text = "Will continue at 8:00 PM on Gemini Key";
  fixture.countdown = "in 1h 19m";
  fixture.error = null;
  fixture.canCancel = true;
  fixture.pending = false;
  fixture.cancelLabel = "Cancel";
  for (const action of Object.values(fixture.actions)) action.mockReset();
  container = document.createElement("div");
  container.style.cssText = "height: 480px; width: 100%;";
  document.body.append(container);
  root = createRegistriesRoot(container);
  await page.viewport(1200, 700);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.style.background = "";
});

function byTestID(testID: string): HTMLElement {
  const element = document.querySelector(`[data-testid="${testID}"]`);
  if (!(element instanceof HTMLElement)) throw new Error(`${testID} did not render`);
  return element;
}

function rect(testID: string): DOMRect {
  return byTestID(testID).getBoundingClientRect();
}

function overlaps(a: DOMRect, b: DOMRect): boolean {
  const inset = 0.5;
  return (
    a.left < b.right - inset &&
    a.right > b.left + inset &&
    a.top < b.bottom - inset &&
    a.bottom > b.top + inset
  );
}

const ROW_HOST_STYLE = { position: "relative", width: "100%", height: 420 } as const;
const TRANSCRIPT_STYLE = {
  position: "absolute",
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
} as const;
const styles = { pinned: { flexDirection: "row" as const, alignItems: "center" as const, gap: 4 } };

function Row({ compact }: { compact: boolean }) {
  // oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop
  const pinned = (
    <View style={styles.pinned}>
      <View style={composerPillStyles.body} testID="background-pill">
        <Text style={composerPillStyles.label} numberOfLines={1}>
          {compact ? "1" : "1 background task"}
        </Text>
      </View>
      <View style={composerPillStyles.body} testID="queued-pill">
        <Text style={composerPillStyles.label} numberOfLines={1}>
          {compact ? "1" : "Queue (1)"}
        </Text>
      </View>
    </View>
  );
  return (
    <MobilePanelsProvider>
      <View style={ROW_HOST_STYLE}>
        <View testID="transcript" style={TRANSCRIPT_STYLE} />
        <ComposerTrackBar queue={pinned}>
          <AutoRestartNotice model={{} as never} serverId="host" />
        </ComposerTrackBar>
      </View>
    </MobilePanelsProvider>
  );
}

async function showRow(mode: "dark" | "light", width: number) {
  fixture.mode = mode;
  await page.viewport(width, 700);
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.surface0;
  await show(<Row compact={width < 600} />);
  await expect.element(page.getByTestId("auto-restart-notice")).toBeVisible();
  if (width < 600) {
    // The pinned queue controls measure after the first frame; the pill caps itself once they do.
    await expect.poll(() => rect("auto-restart-notice").width).toBeLessThan(320);
  }
}

for (const mode of ["dark", "light"] as const) {
  for (const width of [1280, 390]) {
    test(`the continuation pill keeps the row one line tall, ${mode} ${width}`, async () => {
      await showRow(mode, width);

      const pill = rect("auto-restart-notice");
      for (const sibling of ["queued-pill", "background-pill"]) {
        expect(overlaps(pill, rect(sibling)), `${sibling} overlaps the continuation pill`).toBe(
          false,
        );
        expect(
          Math.abs(pill.height - rect(sibling).height),
          `${sibling} is a different height`,
        ).toBeLessThanOrEqual(1);
      }
      // The composer rail's own floor is 32; the pill must not exceed it.
      expect(pill.height).toBeLessThanOrEqual(33);
      const scroller = rect("composer-track-scroll");
      expect(pill.top).toBeGreaterThanOrEqual(scroller.top - 1);
      expect(pill.bottom).toBeLessThanOrEqual(scroller.bottom + 1);

      expect(byTestID("auto-restart-send-now")).toBeVisible();
      expect(byTestID("auto-restart-actions")).toBeVisible();
      expect(byTestID("auto-restart-countdown").textContent).toBe("in 1h 19m");

      await page.screenshot({
        path: `.vitest-screenshots/continue-pill-${mode}-${width}.png`,
      });
    });
  }
}

test("a long account name ellipsizes while the countdown stays legible at 390", async () => {
  fixture.text =
    "Will continue at 8:00 PM on Visual Studio Code Insiders with a very long workspace account name";
  await showRow("light", 390);

  const label = byTestID("auto-restart-text");
  expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
  const countdown = byTestID("auto-restart-countdown");
  expect(countdown.clientWidth).toBeGreaterThan(0);
  expect(countdown.scrollWidth).toBeLessThanOrEqual(countdown.clientWidth + 1);
  expect(rect("auto-restart-notice").height).toBeLessThanOrEqual(33);
});

test("the overflow keeps +10m, Edit and Cancel reachable and calls the same actions", async () => {
  await showRow("dark", 1280);

  await page.getByTestId("auto-restart-actions").click();
  await expect.element(page.getByTestId("auto-restart-later")).toBeVisible();
  await expect.element(page.getByTestId("auto-restart-edit")).toBeVisible();
  await expect.element(page.getByTestId("auto-restart-cancel")).toBeVisible();

  // The abbreviated labels still spell themselves out to assistive technology.
  await expect.element(page.getByLabelText(`Wait 10 more minutes. ${fixture.text}`)).toBeVisible();
  await expect
    .element(page.getByLabelText(`Edit the scheduled continuation. ${fixture.text}`))
    .toBeVisible();
  await expect
    .element(page.getByLabelText(`Cancel automatic restart. ${fixture.text}`))
    .toBeVisible();

  await page.getByTestId("auto-restart-later").click();
  expect(fixture.actions.later).toHaveBeenCalledTimes(1);

  await page.getByTestId("auto-restart-actions").click();
  await page.getByTestId("auto-restart-edit").click();
  expect(fixture.actions.edit).toHaveBeenCalledTimes(1);

  await page.getByTestId("auto-restart-actions").click();
  await page.getByTestId("auto-restart-cancel").click();
  expect(fixture.actions.cancel).toHaveBeenCalledTimes(1);
});

test("Send now stays a visible primary action", async () => {
  await showRow("dark", 1280);
  await expect.element(page.getByLabelText(`Send now. ${fixture.text}`)).toBeVisible();
  await page.getByTestId("auto-restart-send-now").click();
  expect(fixture.actions.sendNow).toHaveBeenCalledTimes(1);
});

test("the overflow opens from the keyboard and its rows are reachable", async () => {
  await showRow("light", 1280);

  (page.getByTestId("auto-restart-actions").element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByTestId("auto-restart-later")).toBeVisible();
  (page.getByTestId("auto-restart-later").element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  expect(fixture.actions.later).toHaveBeenCalledTimes(1);
});

test("Cancel's pending label still replaces the action while it runs", async () => {
  fixture.pending = true;
  fixture.cancelLabel = "Cancelling...";
  await showRow("dark", 1280);
  await expect
    .element(page.getByTestId("auto-restart-cancel-status"))
    .toHaveTextContent("Cancelling...");
  await page.getByTestId("auto-restart-actions").click();
  // The trigger stays reachable to show state, but the menu's actions are disabled.
  await expect.element(page.getByTestId("auto-restart-cancel")).toHaveTextContent("Cancelling...");
  expect(byTestID("auto-restart-cancel").matches("[aria-disabled='true'],[disabled]")).toBe(true);
});
