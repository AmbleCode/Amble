/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount with a fresh router per test. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsOverview } from "./panel";
import { NeedsYou } from "./needs-you";
import { setBotsLocale, translateNow, TRANSLATED_LOCALES } from "../kit/strings";
import type { HubItem } from "./hub-model";
import { BotMentionProvider } from "../mentions";
import { emptyDotsData, readDotsData } from "../model";
import type { BotRowFacts } from "./row-facts-model";

const appearance = vi.hoisted(() => ({ mode: "light" }));
// The answer control has its own test; the hub's stand-ins do not cover its request cards.
vi.mock("@/features/navigation/pending-input", () => ({
  PendingInputAnswerInPlace: () => null,
}));
vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? name));
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("react-native-svg", async (importOriginal) => {
  const react = await import("react");
  const entries = [
    "Svg",
    "SvgXml",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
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
  const components = Object.fromEntries(entries);
  // The stub covers the names this file does not draw.
  return { ...(await importOriginal<object>()), ...components, default: components.Svg };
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

vi.mock("../mascot", () => ({ DotMascot: () => <span /> }));
vi.mock("../mascot-status", () => ({ useMascotStates: () => new Map() }));
vi.mock("../extensions/index", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ChordsBotBadges: () => null,
  useChordsTheme: () => null,
}));
function noop() {}
const toggle = vi.hoisted(() => vi.fn(async () => true));
const facts = vi.hoisted(() => ({ map: new Map<string, unknown>() }));
vi.mock("./use-row-facts", () => ({
  useBotRowFacts: () => ({ facts: facts.map, setSchedulePaused: toggle }),
}));

const data = readDotsData({
  ...emptyDotsData(),
  dots: [
    { id: "a", name: "Researcher", instructions: "", spaceId: null },
    { id: "b", name: "Writer", instructions: "", spaceId: null },
  ],
  projects: [{ id: "p", name: "Launch", spaceId: null, dotIds: ["a"] }],
});

function setFacts() {
  facts.map = new Map<string, BotRowFacts>([
    [
      "a",
      {
        project: "Launch",
        budgetStop: null,
        cost: { amount: "5.25", overWarning: true },
        schedule: {
          kind: "active",
          scheduleId: "s1",
          nextRunAt: new Date(2030, 0, 2, 15, 0).toISOString(),
        },
        scheduleKnown: true,
      },
    ],
    [
      "b",
      {
        project: null,
        budgetStop: null,
        cost: null,
        schedule: { kind: "paused", scheduleId: "s2" },
        scheduleKnown: true,
      },
    ],
  ]);
}

test.each([1200, 390])("Bots rows show reported facts and fit at %ipx", async (width) => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  setFacts();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<BotsOverview data={data} selectDot={noop} editDot={noop} newDot={noop} />),
    );
    // The tile carries the warning as a dot; the facts are read in the Bot's menu.
    await expect.element(page.getByTestId("bot-a-signal-limit")).toBeVisible();
    await page.getByRole("button", { name: "More actions for Researcher" }).click();
    for (const fact of ["Over your cost warning", "Cost 5.25 USD", "Next run"]) {
      await expect.element(page.getByText(fact, { exact: false }).first()).toBeVisible();
    }
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([1200, 390])("team chats open their project room at %ipx", async (width) => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  setFacts();
  const open = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const team = readDotsData({
    ...data,
    dots: [...data.dots, { id: "coordinator-p", name: "Lead", instructions: "", spaceId: null }],
  });
  try {
    await act(async () =>
      root.render(
        <BotsOverview
          data={team}
          selectDot={noop}
          editDot={noop}
          newDot={noop}
          openProject={open}
        />,
      ),
    );
    await expect.element(page.getByTestId("bot-team-members-p")).toBeInTheDocument();
    // The Coordinator is the team chat, never a bot card of its own.
    expect(container.querySelector('[data-testid="bot-coordinator-p"]')).toBeNull();
    await page.getByRole("button", { name: "Open project Launch" }).click();
    expect(open).toHaveBeenCalledWith("p");
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the row menu pauses an active schedule and resumes a paused one", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  setFacts();
  toggle.mockClear();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<BotsOverview data={data} selectDot={noop} editDot={noop} newDot={noop} />),
    );
    await page.getByRole("button", { name: "More actions for Researcher" }).click();
    await page.getByText("Pause Researcher's schedule").click();
    expect(toggle).toHaveBeenCalledWith("a", true);
    await page.getByRole("button", { name: "More actions for Writer" }).click();
    await page.getByText("Resume Writer's schedule").click();
    expect(toggle).toHaveBeenLastCalledWith("b", false);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the row menu edits a Bot's settings and never jumps to a workspace", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  setFacts();
  const editDot = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<BotsOverview data={data} selectDot={noop} editDot={editDot} newDot={noop} />),
    );
    await page.getByRole("button", { name: "More actions for Researcher" }).click();
    await page.getByText("Edit Researcher settings").click();
    expect(editDot).toHaveBeenCalledWith("a");
    await page.getByRole("button", { name: "More actions for Researcher" }).click();
    await expect.element(page.getByText("Edit Researcher settings")).toBeVisible();
    expect(page.getByText("View Researcher's workspace").query()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a host-reported stop shows on the row and the Projects menu assigns", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  setFacts();
  facts.map.set("b", {
    project: null,
    budgetStop: { state: "stopped", reason: "running_time" },
    cost: null,
    schedule: { kind: "none" },
    scheduleKnown: true,
  });
  const assign = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsOverview
          data={data}
          selectDot={noop}
          editDot={noop}
          assignProject={assign}
          newDot={noop}
        />,
      ),
    );
    await page.getByRole("button", { name: "More actions for Writer" }).click();
    await expect.element(page.getByText("Stopped at your running-time limit")).toBeVisible();
    await page.getByText("Projects for Writer").click();
    await page.getByText("Add to Launch").click();
    expect(assign).toHaveBeenCalledWith("b", "p", true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([1200, 390])(
  "bots at rest sit under their project headings, which fold and open their room at %ipx",
  async (width) => {
    appearance.mode = "light";
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    setFacts();
    const open = vi.fn();
    const move = vi.fn();
    const edit = vi.fn();
    const container = document.createElement("div");
    container.style.cssText = "height:100vh;display:flex;flex-direction:column";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const pet = "bot-a";
    try {
      await act(async () =>
        root.render(
          <BotsOverview
            data={data}
            selectDot={noop}
            editDot={noop}
            newDot={noop}
            openProject={open}
            moveProject={move}
            editProject={edit}
          />,
        ),
      );
      const headings = () =>
        [...container.querySelectorAll('[data-testid^="bots-heading-fold-"]')].map((node) =>
          node.getAttribute("data-testid"),
        );
      expect(headings()).toEqual(["bots-heading-fold-p", "bots-heading-fold-other"]);
      await expect.element(page.getByTestId(pet)).toBeVisible();
      await page.getByTestId("bots-heading-fold-p").click();
      expect(container.querySelector(`[data-testid="${pet}"]`)).toBeNull();
      await page.getByTestId("bots-heading-fold-p").click();
      await expect.element(page.getByTestId(pet)).toBeVisible();
      await page.getByTestId("bots-heading-menu-p").click();
      await page.getByText("botsHeadings.teamChat").click();
      expect(open).toHaveBeenCalledWith("p");
      await page.getByTestId("bots-heading-menu-p").click();
      await page.getByText("botsHeadings.settings").click();
      expect(edit).toHaveBeenCalledWith("p");
      expect(move).not.toHaveBeenCalled();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("a phone's Home offers New project with no team yet", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  setFacts();
  const newProject = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsOverview
          data={data}
          selectDot={noop}
          editDot={noop}
          newDot={noop}
          openProject={noop}
          newProject={newProject}
        />,
      ),
    );
    await page.getByTestId("bot-new-project").click();
    expect(newProject).toHaveBeenCalledOnce();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the message box follows the Bots when Bots can be mentioned, and is absent otherwise", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  setFacts();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const router = { bots: data.dots.map((dot) => ({ id: dot.id, name: dot.name })), route: vi.fn() };
  try {
    await act(async () =>
      root.render(<BotsOverview data={data} selectDot={noop} editDot={noop} newDot={noop} />),
    );
    expect(container.querySelector('[data-testid="bot-home-start"]')).toBeNull();
    await act(async () =>
      root.render(
        <BotMentionProvider router={router}>
          <BotsOverview data={data} selectDot={noop} editDot={noop} newDot={noop} />
        </BotMentionProvider>,
      ),
    );
    await expect.element(page.getByTestId("bot-home-start")).toBeVisible();
    const start = container.querySelector('[data-testid="bot-home-start"]')!;
    const roster = container.querySelector('[data-testid="bot-roster"]')!;
    // The Bots come first, then the box, and it fits the page.
    expect(roster.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

/** A failed run, a plain approval wait, and a Bot's own long question. */
const waiting: HubItem[] = [
  { name: "Community Manager", reason: "failed" as const, note: null },
  { name: "Writer", reason: "approval" as const, note: null },
  {
    name: "Quarterly marketing research and competitor analysis coordinator",
    reason: "approval" as const,
    note: "Which of these two launch dates should I use for the announcement post?",
  },
].map(({ name, reason, note }, index) => ({
  dot: { ...data.dots[0]!, id: `n${index}`, name },
  bucket: "needs" as const,
  reason,
  draft: null,
  chat: null,
  status: note ? ({ note } as HubItem["status"]) : undefined,
}));

function expectInside(card: Element, where: string) {
  const right = card.getBoundingClientRect().right + 1;
  for (const node of card.querySelectorAll<HTMLElement>("*")) {
    const box = node.getBoundingClientRect();
    if (box.width) expect(box.right, where).toBeLessThanOrEqual(right);
  }
}

/** Stands in for large system text, which the browser does not apply on its own. */
function largeText() {
  const style = document.createElement("style");
  style.textContent =
    '[data-testid^="bot-needs-n"] * { font-size: 30px !important; line-height: 36px !important; }';
  document.head.append(style);
  return style;
}

// 320 is the iPhone SE (first generation), 375 the current SE, 390 an ordinary phone.
test.each([320, 375, 390])(
  "Needs you keeps its buttons under the text at %ipx in every language",
  async (width) => {
    appearance.mode = "dark";
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    const container = document.createElement("div");
    container.style.cssText = "display:flex;flex-direction:column;padding:0 16px";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      for (const locale of ["en" as const, ...TRANSLATED_LOCALES]) {
        setBotsLocale(locale);
        await act(async () =>
          root.render(
            <NeedsYou
              key={locale}
              needs={waiting}
              teams={[]}
              chats={[]}
              hasBots
              known
              selectDot={noop}
            />,
          ),
        );
        for (const [index, item] of waiting.entries()) {
          const card = page.getByTestId(`bot-needs-n${index}`).element();
          const open = page.getByTestId(`bot-needs-n${index}-open`).element();
          const name = [...card.querySelectorAll<HTMLElement>("div")].find(
            (node) => node.textContent === item.dot.name && !node.children.length,
          )!;
          const where = `${locale} ${item.dot.name}`;
          const bounds = card.getBoundingClientRect();
          const text = name.parentElement!.getBoundingClientRect();
          // The text has the card's width, less the padding and the picture.
          expect(text.width, where).toBeGreaterThan(bounds.width - 90);
          expect(open.getBoundingClientRect().top, where).toBeGreaterThanOrEqual(text.bottom);
          expectInside(card, where);
        }
        expect(card0Text(), locale).toContain(translateNow("See what happened"));
        const large = largeText();
        for (const index of waiting.keys()) {
          expectInside(page.getByTestId(`bot-needs-n${index}`).element(), `large ${locale}`);
        }
        large.remove();
      }
    } finally {
      setBotsLocale("en");
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

function card0Text() {
  return page.getByTestId("bot-needs-n0").element().textContent;
}

test("with no Bots the message box heads the page and there is no placeholder", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 844);
  setFacts();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const none = { ...data, dots: [], projects: [], chats: [] };
  try {
    await act(async () =>
      root.render(
        <BotMentionProvider router={{ bots: [], route: vi.fn() }}>
          <BotsOverview data={none} selectDot={noop} editDot={noop} newDot={noop} />
        </BotMentionProvider>,
      ),
    );
    await expect.element(page.getByTestId("bot-home-start")).toBeVisible();
    expect(container.querySelector('[data-testid="bot-roster"]')).toBeNull();
    expect(container.textContent).not.toContain("Your bots will appear here.");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
