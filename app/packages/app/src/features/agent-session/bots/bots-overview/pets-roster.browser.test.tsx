/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the roster with a fresh preference per test. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { BotsOverview } from "./panel";
import { BotTileDetails } from "../kit/components/bot-tile";
import { emptyDotsData, readDotsData } from "../model";
import type { DotsData } from "../model";
import type { BotRowFacts } from "./row-facts-model";
import type { PetState } from "@/features/agent-session/bots/pets";
import {
  BotLookProvider,
  LookPreferenceProvider,
} from "@/features/agent-session/bots/pets/look/bot-look-context";
import { BotLookChooser } from "../bot-look-chooser";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const live = vi.hoisted(() => ({ states: new Map<string, string>() }));
// The answer control has its own test; this stand-in shows which conversation it was given.
// The shared running ring reads the system's reduced motion setting once, when it loads; here it
// follows the setting a test stubs.
vi.mock("@/components/indicator-motion", () => ({
  useIndicatorMotion: () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "resting" : "moving",
}));
vi.mock("@/features/navigation/pending-input", () => ({
  PendingInputAnswerInPlace: ({ agentId, heading }: { agentId: string; heading?: string }) => (
    <div data-testid={`answer-${agentId}`}>{heading}</div>
  ),
}));
vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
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
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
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
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

// The real mascot draws the real gradient ball and pets, so the screenshots show what ships.
vi.mock("../mascot-status", () => ({
  useMascotStates: () => live.states,
  useMascotState: (id: string) => live.states.get(id) ?? "idle",
  MascotStatusProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../extensions/index", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../extensions/index")>()),
  ChordsBotBadges: () => null,
  useChordsTheme: () => null,
}));
vi.mock("../pets/use-pet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../pets/use-pet")>()),
  usePet: () => null,
}));
const toggle = vi.hoisted(() => vi.fn(async () => true));
const facts = vi.hoisted(() => ({ map: new Map<string, unknown>() }));
vi.mock("./use-row-facts", () => ({
  useBotRowFacts: () => ({ facts: facts.map, setSchedulePaused: toggle }),
}));

function noop() {}
const WIDTHS = [1440, 1024, 390] as const;
const LONG =
  "Quarterly revenue reconciliation and anomaly investigation assistant for the finance operations team";

function makeData(
  count: number,
  over: Partial<DotsData> = {},
  names: (index: number) => string = (index) => `Bot ${index + 1}`,
): DotsData {
  return readDotsData({
    ...emptyDotsData(),
    dots: Array.from({ length: count }, (_, index) => ({
      id: `b${index}`,
      name: names(index),
      instructions: index === 0 ? "Finds and summarizes sources for you.\nSecond line" : "",
      spaceId: null,
    })),
    ...over,
  });
}

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of mounted.splice(0)) await cleanup();
  live.states = new Map();
  facts.map = new Map();
  vi.unstubAllGlobals();
});

async function mount(
  width: number,
  data: DotsData,
  props: Partial<React.ComponentProps<typeof BotsOverview>> = {},
  look: string | null = null,
  listed: React.ContextType<typeof BotTileDetails> = null,
) {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column;overflow:auto";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const preference = { look, set: vi.fn() };
  await act(async () =>
    root.render(
      <BotLookProvider value={look}>
        <LookPreferenceProvider preference={preference}>
          <BotTileDetails.Provider value={listed}>
            <BotsOverview data={data} selectDot={noop} editDot={noop} newDot={noop} {...props} />
          </BotTileDetails.Provider>
        </LookPreferenceProvider>
      </BotLookProvider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, root, preference };
}

async function shot(name: string, width: number) {
  const dir = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  if (!dir) return;
  await page.viewport(width, 900);
  await page.screenshot({ path: `${dir}/${name}.png` });
}
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const text = (container: HTMLElement) => container.textContent ?? "";
/** What a screen reader is told a Bot's card is. */
const spoken = (container: HTMLElement, id: string) =>
  container.querySelector(`[data-testid="bot-${id}"] [role="button"]`)?.getAttribute("aria-label");

test.each(WIDTHS)("empty roster keeps the create hint and New bot at %ipx", async (width) => {
  const { container } = await mount(width, makeData(0));
  await expect.element(page.getByTestId("bot-roster-empty")).toBeVisible();
  expect(text(container)).toContain("Your bots will appear here.");
  expect(text(container)).toContain("Create a bot to start.");
  await expect.element(page.getByRole("button", { name: "New bot" })).toBeEnabled();
  expect(container.querySelector('[data-testid="bot-hub-needs"]')).toBeNull();
  expect(container.querySelector('[data-testid="bot-hub-clear"]')).toBeNull();
  noOverflow(container);
  await shot(`roster-empty-${width}`, width);
});

test("a tile draws no box around its picture until it has keyboard focus", async () => {
  const { container } = await mount(390, makeData(1));
  await expect.element(page.getByTestId("bot-b0")).toBeVisible();
  const tile = container.querySelector<HTMLElement>('[data-testid="bot-b0"] [role="button"]')!;
  const drawn = () =>
    [tile, ...tile.querySelectorAll<HTMLElement>("*")].filter((node) => {
      const style = getComputedStyle(node);
      const bordered =
        parseFloat(style.borderTopWidth) > 0 && style.borderTopColor !== "rgba(0, 0, 0, 0)";
      return bordered || style.backgroundColor !== "rgba(0, 0, 0, 0)";
    });
  expect(drawn()).toHaveLength(0);
  await act(async () => tile.focus());
  expect(drawn()).toHaveLength(1);
});

test.each(WIDTHS)("one Bot: one equal card at every width (%ipx)", async (width) => {
  const { container } = await mount(
    width,
    makeData(1, { tasks: { b0: "compare the two reports" } }),
  );
  await expect.element(page.getByTestId("bot-b0")).toBeVisible();
  // At rest is what the missing dot says: it is spoken, not written.
  expect(spoken(container, "b0")).toContain("At rest");
  expect(text(container)).not.toContain("At rest");
  expect(container.querySelector('[data-testid^="bot-b0-signal-"]')).toBeNull();
  // R9: an unsent draft is read from the Bot's menu and is never changed by it.
  await page.getByRole("button", { name: "More actions for Bot 1" }).click();
  await expect.element(page.getByText("Draft: compare the two reports").first()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  // R5: nothing needs the person, so the caught-up strip shows in the Needs you place.
  await expect.element(page.getByTestId("bot-hub-clear")).toBeVisible();
  expect(container.querySelector('[data-testid="bot-hub-needs"]')).toBeNull();
  noOverflow(container);
  await shot(`roster-one-${width}`, width);
});

test.each(WIDTHS)("many Bots with long names, states and 64 pets fit at %ipx", async (width) => {
  live.states = new Map<string, PetState>([
    ["b0", "waiting"],
    ["b1", "failed"],
    ["b2", "run"],
    ["b3", "run"],
  ]);
  const data = makeData(64, {}, (index) => (index % 5 === 1 ? LONG : `Bot ${index + 1}`));
  const { container } = await mount(width, data, { selectedDotId: "b7" });
  // R1, R2: approval before failure, both in Needs you; R3: counts in the headings.
  const needs = [...container.querySelectorAll('[data-testid^="bot-needs-"]')]
    .map((node) => node.getAttribute("data-testid"))
    .filter((id) => !id?.endsWith("-open"));
  expect(needs).toEqual(["bot-needs-b0", "bot-needs-b1"]);
  expect(text(container.querySelector('[data-testid="bot-hub-needs"]')!)).toContain("Needs you2");
  expect(text(container.querySelector('[data-testid="bot-roster"]')!)).toContain("Your Bots64");
  expect(
    [...container.querySelectorAll('[data-testid^="bot-b"]')].filter((node) =>
      /^bot-b\d+$/.test(node.getAttribute("data-testid") ?? ""),
    ),
  ).toHaveLength(64);
  expect(text(container)).toContain("Bot limit reached");
  await expect.element(page.getByRole("button", { name: "New bot" })).toBeDisabled();
  expect(text(container)).toContain("2 waiting on you");
  // No wait time is drawn: the host reports no time a request started.
  expect(text(container.querySelector('[data-testid="bot-hub-needs"]')!)).not.toMatch(/\d+ min/);
  noOverflow(container);
  // The selected Bot is marked on its tile at every width.
  expect(container.querySelector('[data-testid="bot-b7"] [aria-current="true"]')).not.toBeNull();
  await shot(`roster-many-${width}`, width);
});

test.each(WIDTHS)("long names stay within two lines on a card (%ipx)", async (width) => {
  const { container } = await mount(
    width,
    makeData(3, {}, () => LONG),
  );
  noOverflow(container);
  const target = container.querySelector('[data-testid="bot-b0"]');
  expect(target?.getBoundingClientRect().height).toBeLessThan(160);
  // The full name is still in the accessible name even when it is cut visually.
  await expect
    .element(page.getByRole("button", { name: `Open bot: ${LONG}` }).first())
    .toBeVisible();
  await shot(`roster-long-${width}`, width);
});

test.each(WIDTHS)(
  "host offline or not yet reporting: Bots rest and nothing claims work (%ipx)",
  async (width) => {
    // A chat is linked to an agent, but no host has reported any status.
    const data = makeData(2, {
      tasks: { b1: "pick this up when the computer is back" },
      chats: [
        {
          draftId: "c1",
          dotId: "b0",
          pageId: null,
          title: "Weekly report",
          createdAt: 1_700_000_000_000,
          serverId: "s1",
          workspaceId: null,
          agentId: "a1",
        },
      ],
    });
    const { container } = await mount(width, data);
    expect(container.querySelector('[data-testid="bot-hub-needs"]')).toBeNull();
    for (const id of ["b0", "b1"]) {
      expect(spoken(container, id)).toContain("At rest");
    }
    expect(text(container)).not.toContain("Working on it");
    await shot(`roster-offline-${width}`, width);
  },
);

test("a Needs you row answers in place and names only a conversation it does not show", async () => {
  live.states = new Map([["b0", "waiting"]]);
  const chat = (agentId: string, title: string, createdAt: number) => ({
    draftId: agentId,
    dotId: "b0",
    pageId: null,
    title,
    createdAt,
    serverId: "s1",
    workspaceId: null,
    agentId,
  });
  const { container } = await mount(
    390,
    makeData(1, {
      chats: [chat("older", "Monthly numbers", 1), chat("latest", "Weekly report", 2)],
    }),
  );
  const row = container.querySelector('[data-testid="bot-needs-b0"]')!;
  const answers = [...row.querySelectorAll('[data-testid^="answer-"]')];
  // The row's own conversation comes first, directly under its title, with no heading of its own.
  expect(answers.map((node) => [node.getAttribute("data-testid"), node.textContent])).toEqual([
    ["answer-latest", ""],
    ["answer-older", "Monthly numbers"],
  ]);
  // The Bot's name and the shown conversation each appear once.
  expect(text(row as HTMLElement).split("Bot 1")).toHaveLength(2);
  expect(text(row as HTMLElement).split("Weekly report")).toHaveLength(2);
  noOverflow(container);
});

test("Needs you names its action for the outcome and opens the Bot; a card opens its Bot", async () => {
  live.states = new Map([["b1", "waiting"]]);
  const selectDot = vi.fn();
  await mount(1440, makeData(3), { selectDot });
  await expect
    .element(
      page
        .getByRole("button", {
          name: "Open bot: Bot 2. Waiting for your approval",
        })
        .first(),
    )
    .toBeVisible();
  await page.getByTestId("bot-needs-b1-open").click();
  expect(selectDot).toHaveBeenLastCalledWith("b1");
  expect(page.getByTestId("bot-needs-b1-open").element().textContent).toBe("Review");
  await page.getByRole("button", { name: "Open bot: Bot 3" }).click();
  expect(selectDot).toHaveBeenLastCalledWith("b2");
});

test.each([1440, 390])(
  "cards are buttons; arrow keys, Home and End move in reading order and Enter opens (%ipx)",
  async (width) => {
    live.states = new Map([["b2", "run"]]);
    const selectDot = vi.fn();
    await mount(width, makeData(4), { selectDot });
    const card = (id: string) =>
      document.querySelector<HTMLElement>(`[data-testid="bot-${id}"] [role="button"]`)!;
    // Working first, then the rest.
    card("b2").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(card("b0"));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(card("b3"));
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(card("b3"));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(card("b2"));
    await userEvent.keyboard("{Enter}");
    expect(selectDot).toHaveBeenCalledWith("b2");
    for (const id of ["b0", "b1", "b2", "b3"]) {
      expect(card(id).getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
);

test("tiles are at least 44px, and the menu button is the list row's size", async () => {
  await mount(1024, makeData(2));
  const card = document.querySelector('[data-testid="bot-b1"]')!.getBoundingClientRect();
  expect(card.width).toBeGreaterThanOrEqual(44);
  expect(card.height).toBeGreaterThanOrEqual(44);
  const menu = page
    .getByRole("button", { name: "More actions for Bot 1" })
    .element()
    .getBoundingClientRect();
  // A pointer's button only: on a touch screen it is inert and the whole tile is held instead.
  expect(menu.width).toBeGreaterThanOrEqual(28);
  expect(menu.height).toBeGreaterThanOrEqual(28);
});

test("a dot marks only what needs the person or is live, and each is spoken", async () => {
  live.states = new Map<string, PetState>([
    ["b0", "waiting"],
    ["b1", "failed"],
    ["b2", "run"],
  ]);
  const { container } = await mount(390, makeData(4));
  const dot = (id: string, signal: string) =>
    container.querySelector(`[data-testid="bot-${id}-signal-${signal}"]`);
  expect(dot("b0", "approval")).not.toBeNull();
  expect(dot("b1", "failed")).not.toBeNull();
  expect(dot("b2", "working")).not.toBeNull();
  expect(container.querySelector('[data-testid^="bot-b3-signal-"]')).toBeNull();
  expect(spoken(container, "b2")).toContain("Working on it");
  await shot("roster-status-390", 390);
});

test("a tile's dot and words follow the status its row in the Bots list has", async () => {
  const listed = (id: string) =>
    id === "b0"
      ? { bucket: "needs_input" as const, status: "Ready to review · 1 approval" }
      : { bucket: null, status: "Offline" };
  const { container } = await mount(1024, makeData(2), {}, null, listed);
  expect(container.querySelector('[data-testid="bot-b0-signal-approval"]')).not.toBeNull();
  expect(spoken(container, "b0")).toContain("Ready to review · 1 approval");
  expect(container.querySelector('[data-testid="bot-needs-b0"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="bot-b1-signal-offline"]')).not.toBeNull();
  expect(spoken(container, "b1")).toContain("Offline");
});

test("reduced motion: the roster itself runs no animation, and the ball is a still shape", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: noop,
    removeEventListener: noop,
    addListener: noop,
    removeListener: noop,
    dispatchEvent: () => false,
    onchange: null,
  }));
  live.states = new Map([["b0", "run"]]);
  const { container } = await mount(1440, makeData(3), {}, "orb");
  expect(container.querySelector("img")).toBeNull();
  const animating = [...container.querySelectorAll<HTMLElement>("*")].filter(
    (node) => getComputedStyle(node).animationName !== "none",
  );
  expect(animating).toEqual([]);
  expect(document.getAnimations().length).toBe(0);
  await shot("roster-orb-1440", 1440);
});

test("the ball look draws a ball for every Bot, and the pet look draws a seeded ball by default", async () => {
  const orb = await mount(1024, makeData(3), {}, "orb");
  expect(orb.container.querySelector("img")).toBeNull();
  expect(
    orb.container.querySelectorAll('[data-testid="bot-gradient-ball"]').length,
  ).toBeGreaterThan(0);
  await act(async () => orb.root.unmount());
  const pet = await mount(1024, makeData(3), {}, "pet");
  expect(pet.container.querySelector("img")).toBeNull();
  expect(
    pet.container.querySelectorAll('[data-testid="bot-gradient-ball"]').length,
  ).toBeGreaterThan(0);
  await shot("roster-pet-1024", 1024);
});

test("schedule pause still works from the card menu and a failure is announced (R11)", async () => {
  facts.map = new Map<string, BotRowFacts>([
    [
      "b0",
      {
        project: null,
        budgetStop: null,
        cost: { amount: "5.25", overWarning: true },
        schedule: {
          kind: "active",
          scheduleId: "s1",
          nextRunAt: new Date(2030, 0, 2, 15).toISOString(),
        },
        scheduleKnown: true,
      },
    ],
  ]);
  toggle.mockClear();
  toggle.mockResolvedValueOnce(false);
  const { container } = await mount(1440, makeData(2));
  expect(container.querySelector('[data-testid="bot-b0-signal-limit"]')).not.toBeNull();
  await page.getByRole("button", { name: "More actions for Bot 1" }).click();
  await expect.element(page.getByText("Over your cost warning")).toBeVisible();
  await page.getByText("Pause Bot 1's schedule").click();
  expect(toggle).toHaveBeenCalledWith("b0", true);
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Could not change Bot 1's schedule. Nothing changed.");
});

test.each([390, 1200])("tool icons show where the frame gives them (%ipx)", async (width) => {
  const tools = { schedules: vi.fn(), knowledge: vi.fn(), settings: vi.fn() };
  const { container } = await mount(width, makeData(2), { tools });
  await page.getByRole("button", { name: "Scheduled & activity" }).click();
  await page.getByRole("button", { name: "Memories & research" }).click();
  expect(tools.schedules).toHaveBeenCalledOnce();
  expect(tools.knowledge).toHaveBeenCalledOnce();
  // Icons with a name for the tooltip and the screen reader, not a column of labelled rows.
  const footer = container.querySelector('[data-testid="bot-navigation-footer"]')!;
  expect(footer.textContent?.trim()).toBe("");
  for (const id of ["schedules", "knowledge", "more"]) {
    const icon = container.querySelector(`[data-testid="bot-footer-${id}"]`)!;
    expect(icon.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
  noOverflow(container);
  await shot(`home-tools-${width}`, width);
  // Settings is not an icon of its own: it is listed under More.
  expect(container.querySelector('[data-testid="bot-footer-settings"]')).toBeNull();
  // A phone's More is a bottom sheet, which this file does not mount; next/frame.browser.test.tsx
  // opens it at 390px with the real sheet and presses Bots settings.
  if (width < 720) return;
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByTestId("bot-footer-settings").click();
  await expect.poll(() => tools.settings.mock.calls.length).toBe(1);
});

test("the look chooser reads the saved look, writes only on choice, and keeps an unknown id", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const preference = { look: "face", set: vi.fn() };
  await act(async () =>
    root.render(
      <BotLookProvider value={preference.look}>
        <LookPreferenceProvider preference={preference}>
          <BotLookChooser />
        </LookPreferenceProvider>
      </BotLookProvider>,
    ),
  );
  try {
    // "face" is reserved: drawn as the default (Each Bot), kept as saved, explained in words.
    expect(preference.set).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("bot-look-unknown")).toBeVisible();
    expect(
      container.querySelector('[data-testid="bot-look-pet"]')?.getAttribute("aria-checked"),
    ).toBe("true");
    await page.getByTestId("bot-look-orb").click();
    expect(preference.set).toHaveBeenCalledWith("orb");
    await shot("look-chooser-1024", 1024);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("New group picks two or more Bots; a Bot's menu starts with that Bot picked", async () => {
  const startGroup = vi.fn();
  await mount(390, makeData(3), { openProject: noop, startGroup, mergeBots: noop });
  await expect.element(page.getByTestId("bot-group-hint")).toBeVisible();
  await page.getByTestId("bot-new-group").click();
  await page.getByTestId("bot-group-member-b0").click();
  await expect.element(page.getByTestId("bot-group-start")).toBeDisabled();
  await page.getByTestId("bot-group-member-b2").click();
  await page.getByTestId("bot-group-start").click();
  expect(startGroup).toHaveBeenLastCalledWith(["b0", "b2"]);
  await page.getByRole("button", { name: "More actions for Bot 2" }).click();
  await page.getByText("Start a group with Bot 2").click();
  await expect.element(page.getByTestId("bot-group-member-b1")).toBeChecked();
  await shot("new-group-390", 390);
});

test("holding one Bot over another asks for a group of the two, and opens neither", async () => {
  const mergeBots = vi.fn();
  const selectDot = vi.fn();
  await mount(1440, makeData(3), { openProject: noop, startGroup: noop, mergeBots, selectDot });
  const tile = (id: string) =>
    document.querySelector<HTMLElement>(`[data-testid="bot-${id}"] [role="button"]`)!;
  await userEvent.dragAndDrop(tile("b0"), tile("b2"), { steps: 12 });
  await vi.waitFor(() => expect(mergeBots).toHaveBeenCalledWith("b0", "b2"));
  expect(selectDot).not.toHaveBeenCalled();
});

test("right-click opens a Bot's menu without opening the Bot", async () => {
  const selectDot = vi.fn();
  await mount(1440, makeData(2), { selectDot });
  await page.getByRole("button", { name: "Open bot: Bot 1" }).click({ button: "right" });
  await expect.element(page.getByText("Edit Bot 1 settings")).toBeVisible();
  expect(selectDot).not.toHaveBeenCalled();
});
