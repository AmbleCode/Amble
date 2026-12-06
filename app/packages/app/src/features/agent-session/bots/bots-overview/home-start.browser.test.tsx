/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop -- Synthetic fixtures mount with a fresh router per test. */
import React, { act, useMemo } from "react";

function SafeFrame({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: React.ReactNode;
}) {
  const frame = useMemo(() => ({ x: 0, y: 0, width, height }), [width, height]);
  return <SafeAreaFrameContext.Provider value={frame}>{children}</SafeAreaFrameContext.Provider>;
}
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SafeAreaInsetsContext, SafeAreaFrameContext } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { HomeStart } from "./home-start";
import { BotMentionProvider, type MentionBot } from "../mentions";

const OUT = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const frameStyle = { flex: 1 };

// The shared native-only alias renders no modal; exercise the installed web sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
// A phone-width window is the compact layout, which shows pickers as a sheet.
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) =>
      String(values.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
        String(values[name] ?? name),
      ),
  }),
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Defs",
    "LinearGradient",
    "RadialGradient",
    "Stop",
    "ClipPath",
    "Mask",
    "Ellipse",
    "Use",
    "Pattern",
  ].map((name) => {
    const tag = name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = { ...Object.fromEntries(entries), SvgXml: () => null };
  return { ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  type Palette = typeof lightTheme;
  return {
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(lightTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        const breakpoint = window.innerWidth < 720 ? "xs" : "md";
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint }),
          ...uniProps?.(lightTheme, { breakpoint }),
        });
      },
    useUnistyles: () => ({
      theme: lightTheme,
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
  };
});
vi.mock("../mascot", () => ({
  DotMascot: ({ identity }: { identity: string }) => (
    <span data-testid={`mascot-${identity}`} style={{ width: 20, height: 20 }} />
  ),
}));

const BOTS: MentionBot[] = [
  { id: "nova", name: "Nova" },
  { id: "pip", name: "Pip" },
  { id: "moss", name: "Moss" },
];
const LONG = "Quarterly revenue reconciliation and anomaly investigation assistant for finance";

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of mounted.splice(0)) await cleanup();
  vi.unstubAllGlobals();
});

async function mount(
  width: number,
  bots: readonly MentionBot[] = BOTS,
  extra: { provided?: boolean; groups?: Map<string, string>; onNewBot?: () => void } = {},
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 800);
  document.body.style.background = "#ffffff";
  const route = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = `width:${Math.min(width - 32, 700)}px;margin:16px`;
  document.body.append(container);
  const root = createRoot(container);
  const home = <HomeStart groups={extra.groups} onNewBot={extra.onNewBot} />;
  await act(async () =>
    root.render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <SafeFrame width={width} height={800}>
          <GestureHandlerRootView style={frameStyle}>
            <BottomSheetModalProvider>
              <ReducedMotionConfig mode={ReduceMotion.Always} />
              {extra.provided === false ? (
                home
              ) : (
                <BotMentionProvider router={{ bots, route }}>{home}</BotMentionProvider>
              )}
            </BottomSheetModalProvider>
          </GestureHandlerRootView>
        </SafeFrame>
      </SafeAreaInsetsContext.Provider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, route };
}

const input = () => page.getByTestId("song-home-input");
const selector = () => document.querySelector<HTMLElement>('[data-testid="song-bot-selector"]');
const option = (id: string) => page.getByTestId(`song-bot-selector-option-${id}`);
const text = (container: HTMLElement) => container.textContent ?? "";
async function shot(name: string) {
  if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` });
}
async function openSelector() {
  await page.getByTestId("song-bot-selector").click();
}

test("draws nothing outside a Bots workspace", async () => {
  const outside = await mount(1000, BOTS, { provided: false });
  expect(outside.container.querySelector('[data-testid="song-home-start"]')).toBeNull();
});

test("no starter chips: the box has the heading, the field, the selector and Continue", async () => {
  const { container } = await mount(1000);
  expect(container.querySelector('[data-testid^="song-home-starter-"]')).toBeNull();
  for (const gone of [
    "Triage my inbox",
    "Research a topic",
    "Draft release notes",
    "Plan my week",
  ]) {
    expect(text(container)).not.toContain(gone);
  }
  expect(text(container)).toContain("What should your Bots do?");
  await expect.element(page.getByTestId("song-bot-selector")).toBeVisible();
  // Nothing is chosen for the person.
  expect(text(selector()!)).toBe("Choose a Bot");
  await expect.element(page.getByTestId("song-home-continue")).toBeDisabled();
  expect(text(container)).toContain("Choose a Bot, then write your message. Nothing is sent yet.");
});

test("with no Bots the selector says so and offers New bot", async () => {
  const onNewBot = vi.fn();
  const { container } = await mount(1000, [], { onNewBot });
  expect(selector()).toBeNull();
  expect(text(container.querySelector('[data-testid="song-bot-selector-empty"]')!)).toContain(
    "No Bots yet",
  );
  await page.getByTestId("song-bot-selector-new").click();
  expect(onNewBot).toHaveBeenCalledTimes(1);
  await expect.element(page.getByTestId("song-home-continue")).toBeDisabled();
});

test("choosing a Bot from the button, then writing, then Continue opens that Bot with the message", async () => {
  const { container, route } = await mount(1000, BOTS, {
    groups: new Map([["pip", "Launch"]]),
  });
  await openSelector();
  await expect.element(option("nova")).toBeVisible();
  // Each Bot shows its pet, its name and the project it belongs to.
  expect(document.querySelector('[data-testid="mascot-pip"]')).not.toBeNull();
  expect(text(document.querySelector('[data-testid="song-bot-selector-option-pip"]')!)).toContain(
    "Launch",
  );
  await shot("selector-open-desktop");
  await option("pip").click();
  await vi.waitFor(() => expect(text(selector()!)).toBe("Pip"));
  expect(
    document.querySelector('[data-testid="song-home-start"] [data-testid="mascot-pip"]'),
  ).not.toBeNull();
  // A Bot alone is not enough: there has to be a message.
  await expect.element(page.getByTestId("song-home-continue")).toBeDisabled();
  expect(text(container)).toContain("Opens Pip's chat with this ready. Nothing is sent yet.");
  await input().fill("triage the inbox");
  await expect.element(page.getByTestId("song-home-continue")).toBeEnabled();
  await page.getByTestId("song-home-continue").click();
  expect(route).toHaveBeenCalledTimes(1);
  expect(route).toHaveBeenCalledWith("pip", "triage the inbox");
  // Cleared, and the choice does not stay behind for the next message.
  await expect.element(input()).toHaveValue("");
  expect(text(selector()!)).toBe("Choose a Bot");
});

test("text without a Bot never goes anywhere", async () => {
  const { route } = await mount(1000);
  await input().fill("Research a topic");
  await expect.element(page.getByTestId("song-home-continue")).toBeDisabled();
  expect(route).not.toHaveBeenCalled();
});

test("changing the Bot after typing keeps the text, and the choice can be cleared", async () => {
  const { container, route } = await mount(1000);
  await openSelector();
  await option("nova").click();
  await input().fill("write the release notes");
  await openSelector();
  await option("moss").click();
  await vi.waitFor(() => expect(text(selector()!)).toBe("Moss"));
  await expect.element(input()).toHaveValue("write the release notes");
  expect(text(container)).toContain("Opens Moss's chat");
  // The way back to no Bot appears once one is chosen.
  await openSelector();
  await page.getByTestId("song-bot-selector-option-__no-bot__").click();
  await vi.waitFor(() => expect(text(selector()!)).toBe("Choose a Bot"));
  await expect.element(input()).toHaveValue("write the release notes");
  await expect.element(page.getByTestId("song-home-continue")).toBeDisabled();
  expect(route).not.toHaveBeenCalled();
});

test("typing @ offers the same Bots and sets the same choice", async () => {
  const { route } = await mount(1000);
  await input().fill("@");
  await expect.element(page.getByTestId("song-mention-suggestions")).toBeVisible();
  await page.getByTestId("song-mention-option-nova").click();
  // The @ was only a way to the list: the choice is on the button and the field is clear.
  await vi.waitFor(() => expect(text(selector()!)).toBe("Nova"));
  await expect.element(input()).toHaveValue("");
  await input().fill("summarize the launch notes");
  await page.getByTestId("song-home-continue").click();
  expect(route).toHaveBeenCalledWith("nova", "summarize the launch notes");
});

test("a whole @Name message typed by hand also names its Bot", async () => {
  const { route } = await mount(1000);
  await input().fill("@Pip check the calendar");
  await expect.element(page.getByTestId("song-home-continue")).toBeEnabled();
  await page.getByTestId("song-home-continue").click();
  expect(route).toHaveBeenCalledWith("pip", "check the calendar");
});

test("the list has a search field only when there are more than eight Bots", async () => {
  const few = await mount(1000);
  await openSelector();
  await expect.element(option("nova")).toBeVisible();
  expect(document.querySelector('input[placeholder="Search Bots"]')).toBeNull();
  await userEvent.keyboard("{Escape}");
  await act(async () => few.container.remove());
  const many = Array.from({ length: 10 }, (_, index) => ({
    id: `bot-${index}`,
    name: `Bot ${index + 1}`,
  }));
  await mount(1000, many);
  const buttons = document.querySelectorAll('[data-testid="song-bot-selector"]');
  await act(async () => (buttons[buttons.length - 1] as HTMLElement).click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[placeholder="Search Bots"]')).not.toBeNull(),
  );
});

test("Escape closes the list and focus returns to the button; arrow keys and Enter choose", async () => {
  await mount(1000);
  await openSelector();
  await expect.element(option("nova")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await vi.waitFor(() =>
    expect(document.querySelector('[data-testid="song-bot-selector-option-nova"]')).toBeNull(),
  );
  await vi.waitFor(() => expect(document.activeElement).toBe(selector()));
  await openSelector();
  await expect.element(option("nova")).toBeVisible();
  await userEvent.keyboard("{ArrowDown}");
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(text(selector()!)).not.toBe("Choose a Bot"));
});

test("on a phone the list opens as a sheet", async () => {
  const { container } = await mount(390);
  await openSelector();
  await expect.element(option("moss")).toBeVisible();
  await shot("selector-open-phone");
  await option("moss").click();
  await vi.waitFor(() => expect(text(selector()!)).toBe("Moss"));
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
});

test.each([1000, 390])(
  "a long Bot name truncates, keeps its full name for the tooltip and screen reader, and fits at %ipx",
  async (width) => {
    const { container } = await mount(width, [{ id: "long", name: LONG }]);
    await openSelector();
    await option("long").click();
    await vi.waitFor(() => expect(selector()!.getAttribute("aria-label")).toBe(`Bot: ${LONG}`));
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    const box = selector()!.getBoundingClientRect();
    expect(box.width).toBeLessThan(260);
    await shot(`selector-long-${width}`);
  },
);

test("captures the message box", async () => {
  const { container } = await mount(1000);
  await shot("home-start-desktop");
  await openSelector();
  await option("nova").click();
  await input().fill("Draft the release notes for 0.4");
  await shot("home-start-chosen-desktop");
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await act(async () => container.remove());
  await mount(390);
  await shot("home-start-phone");
});
