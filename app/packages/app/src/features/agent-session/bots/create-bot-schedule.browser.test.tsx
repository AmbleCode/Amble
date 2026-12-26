/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop, react/jsx-no-constructed-context-values -- A test frame is measured once per render. */
/** New Bot: how often it runs on its own, shown only for a computer that creates that choice. */
import React, { act } from "react";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";
import { CreateBotSheet, type CreateBotValues } from "./create-bot";
import { BotRunScheduleSetting, botRunSchedules } from "./run-schedule";

// The shared native-only stand-in draws no sheet; a phone width needs the web one.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  // Phone widths report a phone breakpoint, so sheets and rows take their compact layout.
  const breakpoint = () => (window.innerWidth < 576 ? "xs" : "lg");
  const responsive = (value: unknown): unknown => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if ("xs" in record && "md" in record) return record[breakpoint() === "xs" ? "xs" : "md"];
    return Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [key, responsive(entry)]),
    );
  };
  return {
    useUnistyles: () => ({ theme, rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              responsive(typeof styles === "function" ? styles(theme)[key] : styles[key]),
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
        });
      },
  };
});
vi.mock("./bot-look-picker", () => ({ BotLookPicker: () => null }));
const computer = vi.hoisted(() => ({ saved: new Map<string, unknown>() }));
vi.mock("@/stores/session-store", () => {
  const state = () => ({
    sessions: {
      new: { serverInfo: { features: { botChatCreation: true } } },
      old: { serverInfo: { features: {} } },
    },
  });
  const select = (selector: (value: ReturnType<typeof state>) => unknown) => selector(state());
  return { useSessionStore: Object.assign(select, { getState: state }) };
});
vi.mock("@/runtime/host-runtime", () => {
  const client = {
    bots: async (request: { action: string; botId: string; saved?: unknown }) => {
      if (request.action === "set_run_schedule") computer.saved.set(request.botId, request.saved);
      return {
        type: "run_schedule",
        botId: request.botId,
        saved: computer.saved.get(request.botId) ?? null,
      };
    },
  };
  return { getHostRuntimeStore: () => ({ getClient: () => client }) };
});
vi.mock("@/runtime/host-features", () => ({
  hostSupportsFeature: (info: { features?: Record<string, boolean> } | undefined, key: string) =>
    info?.features?.[key] === true,
  useHostFeature: (serverId: string, key: string) =>
    serverId === "new" && key === "botChatCreation",
}));

const OUT = "../../../../../../../output/bots-settings-20261129";
const hosts = [
  { serverId: "new", label: "Studio PC" },
  { serverId: "old", label: "Old laptop" },
];
const create = vi.fn<(initial: CreateBotValues) => void>();
let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  create.mockReset();
  container = document.createElement("div");
  // A phone sheet measures its host, so the host fills the window as the app does.
  container.style.cssText = `display:flex;flex-direction:column;box-sizing:border-box;height:100vh;padding:16px;background:${darkTheme.colors.surface0}`;
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.surface0;
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function show(width: number, onClose: () => void = () => undefined) {
  await page.viewport(width, 900);
  const frame = { x: 0, y: 0, width, height: 900 };
  const insets = { top: 0, left: 0, right: 0, bottom: 0 };
  await act(async () =>
    root.render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <SafeAreaFrameContext.Provider value={frame}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <BottomSheetModalProvider>
              <ReducedMotionConfig mode={ReduceMotion.Always} />
              <CreateBotSheet visible onClose={onClose} create={create} hosts={hosts} />
            </BottomSheetModalProvider>
          </GestureHandlerRootView>
        </SafeAreaFrameContext.Provider>
      </SafeAreaInsetsContext.Provider>,
    ),
  );
}
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)));
async function chooseComputer(label: string) {
  await page.getByText("Choose a computer", { exact: true }).click();
  await page.getByText(label, { exact: true }).last().click();
  await settle();
}
async function chooseSchedule(kind: "hourly" | "cron" | "off") {
  await page.getByTestId("bot-run-schedule-trigger").click();
  await page.getByTestId(`bot-run-schedule-${kind}`).click();
  await settle();
}

test.each([390, 1280])("New Bot chooses its run schedule at %ipx", async (width) => {
  await show(width);
  await expect
    .element(page.getByTestId("bot-run-schedule-unavailable"))
    .toHaveTextContent("Choose a computer to set how often this Bot runs on its own.");
  await page.getByTestId("bot-create-bot-name").fill("Researcher");
  await chooseComputer("Studio PC");
  await expect.element(page.getByText("Every hour (default)")).toBeVisible();
  await expect
    .element(page.getByTestId("bot-run-schedule-limits"))
    .toHaveTextContent("Runs use your account's limits.");
  await page.screenshot({ path: `${OUT}/new-bot-hourly-${width}.png` });

  await chooseSchedule("cron");
  await expect.element(page.getByTestId("schedule-cadence-timezone-trigger")).toBeVisible();
  await page.screenshot({ path: `${OUT}/new-bot-custom-${width}.png` });
  // The existing presets include one the host refuses for a Bot.
  await page.getByTestId("schedule-cadence-preset-trigger").click();
  await page.getByTestId("schedule-cadence-preset-every-minute").click();
  await settle();
  await expect.element(page.getByText("Bots can run at most once every 15 minutes.")).toBeVisible();
  await expect.element(page.getByTestId("bot-create-bot-submit")).toBeDisabled();

  await chooseSchedule("off");
  await page.getByTestId("bot-create-bot-submit").click();
  expect(create).toHaveBeenLastCalledWith(
    expect.objectContaining({ name: "Researcher", runSchedule: { type: "off" } }),
  );
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
});

test("a computer that cannot create the choice is shown none", async () => {
  await show(390);
  await page.getByTestId("bot-create-bot-name").fill("Researcher");
  await chooseComputer("Old laptop");
  await expect
    .element(page.getByTestId("bot-run-schedule-unavailable"))
    .toHaveTextContent("Update Amble on Old laptop to set how often this Bot runs on its own.");
  await expect.element(page.getByTestId("bot-run-schedule")).not.toBeInTheDocument();
  await page.screenshot({ path: `${OUT}/new-bot-older-computer-390.png` });
  await page.getByTestId("bot-create-bot-submit").click();
  expect(create.mock.calls[0]?.[0]).not.toHaveProperty("runSchedule");
});

test.each([390, 1280])(
  "Edit Bot shows the computer's saved choice and changes it at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    // Each width is its own Bot: this device keeps a Bot's newest choice between tests.
    const dotId = `researcher-${width}`;
    computer.saved.set(dotId, { runSchedule: { type: "off" }, updatedAt: 1 });
    const frame = { x: 0, y: 0, width, height: 900 };
    const insets = { top: 0, left: 0, right: 0, bottom: 0 };
    await act(async () =>
      root.render(
        <SafeAreaInsetsContext.Provider value={insets}>
          <SafeAreaFrameContext.Provider value={frame}>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <BottomSheetModalProvider>
                <ReducedMotionConfig mode={ReduceMotion.Always} />
                <BotRunScheduleSetting dotId={dotId} serverId="new" />
              </BottomSheetModalProvider>
            </GestureHandlerRootView>
          </SafeAreaFrameContext.Provider>
        </SafeAreaInsetsContext.Provider>,
      ),
    );
    await expect.element(page.getByTestId("bot-run-schedule-trigger")).toHaveTextContent("Off");
    await chooseSchedule("hourly");
    await vi.waitFor(() =>
      expect(computer.saved.get(dotId)).toMatchObject({
        runSchedule: { type: "hourly" },
      }),
    );
    await expect(botRunSchedules.load(dotId)).resolves.toMatchObject({
      runSchedule: { type: "hourly" },
    });
    await page.screenshot({ path: `${OUT}/edit-bot-schedule-${width}.png` });
  },
);

test.each([390, 1280])(
  "New Bot asks for a name first and grants nothing on its own at %ipx",
  async (width) => {
    const onClose = vi.fn();
    await show(width, onClose);
    const submit = page.getByTestId("bot-create-bot-submit");
    // No name, no Bot: the hint says why and Create stays off.
    await expect.element(submit).toBeDisabled();
    await expect
      .element(page.getByTestId("bot-create-bot-name-field"))
      .toHaveTextContent("Give this bot a name to create it.");
    await page.getByTestId("bot-create-bot-name").fill("   ");
    await expect.element(submit).toBeDisabled();
    // Cancel closes without creating anything.
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();

    await page.getByTestId("bot-create-bot-name").fill("  Researcher  ");
    await expect.element(submit).toBeEnabled();
    await submit.click();
    expect(create).toHaveBeenCalledTimes(1);
    const values = create.mock.calls[0]![0];
    // Instructions are optional and empty; every capability starts off; no computer or Space.
    expect(values).toEqual({
      name: "Researcher",
      instructions: "",
      policy: { research: false, memory: false, connectedApps: false, learning: false },
    });
  },
);
