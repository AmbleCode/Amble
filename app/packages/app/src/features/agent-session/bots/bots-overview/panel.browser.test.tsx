/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount with a fresh router per test. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsOverview } from "./panel";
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
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("lucide-react-native", async () => await import("lucide-react"));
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
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<BotsOverview data={data} selectDot={noop} editDot={noop} newDot={noop} />),
    );
    const a = page.getByTestId("bot-facts-a");
    await expect.element(a).toBeVisible();
    const text = container.querySelector('[data-testid="bot-facts-a"]')?.textContent ?? "";
    expect(text).toContain("Over your cost warning");
    expect(text).toContain("Launch");
    expect(text).toContain("Cost 5.25 USD");
    expect(text).toContain("Next run");
    // Every Bot is an equal card at every width, so each shows its own facts.
    expect(container.querySelector('[data-testid="bot-facts-b"]')?.textContent).toBe(
      "Schedule paused",
    );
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
  const root = createRoot(container);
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
  const root = createRoot(container);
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

test("the row menu views a Bot's workspace and edits its settings", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  setFacts();
  const withWorkspace = readDotsData({
    ...data,
    chats: [
      {
        draftId: "chat",
        dotId: "a",
        pageId: null,
        title: "Saved",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent",
      },
    ],
  });
  const viewWorkspace = vi.fn();
  const editDot = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsOverview
          data={withWorkspace}
          selectDot={noop}
          editDot={editDot}
          viewWorkspace={viewWorkspace}
          newDot={noop}
        />,
      ),
    );
    await page.getByRole("button", { name: "More actions for Researcher" }).click();
    await page.getByText("View Researcher's workspace").click();
    expect(viewWorkspace).toHaveBeenCalledWith("a");
    await page.getByRole("button", { name: "More actions for Researcher" }).click();
    await page.getByText("Edit Researcher settings").click();
    expect(editDot).toHaveBeenCalledWith("a");
    // A Bot with no conversation on a computer and no computer binding has no workspace to view.
    await page.getByRole("button", { name: "More actions for Writer" }).click();
    await expect.element(page.getByText("Edit Writer settings")).toBeVisible();
    expect(page.getByText("View Writer's workspace").query()).toBeNull();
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
  const root = createRoot(container);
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
    expect(container.querySelector('[data-testid="bot-facts-b"]')?.textContent).toBe(
      "Stopped at your running-time limit",
    );
    await page.getByRole("button", { name: "More actions for Writer" }).click();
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
    const root = createRoot(container);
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

test("the message box leads the home when Bots can be mentioned, and is absent otherwise", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  setFacts();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRoot(container);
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
    // The box comes before the Bots, and fits the page.
    expect(start.textContent).toContain("Message a Bot");
    expect(start.textContent).toContain("Your message opens as a draft.");
    expect(start.compareDocumentPosition(roster) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([1200, 390])(
  "team chats sit above the Bots on a wide window and below them on a phone at %ipx",
  async (width) => {
    appearance.mode = "light";
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    setFacts();
    const container = document.createElement("div");
    container.style.cssText = "height:100vh;display:flex;flex-direction:column";
    document.body.append(container);
    const root = createRoot(container);
    const box = (id: string) =>
      container.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
    try {
      await act(async () =>
        root.render(
          <BotsOverview
            data={data}
            selectDot={noop}
            editDot={noop}
            newDot={noop}
            openProject={noop}
          />,
        ),
      );
      const column = box("bots-overview");
      const outer = container.getBoundingClientRect();
      expect(column.width).toBeLessThanOrEqual(768);
      expect(column.left - outer.left).toBeCloseTo(outer.right - column.right, 0);
      const hub = page.getByTestId("bot-hub-clear");
      if (width > 600) {
        await expect.element(hub).toHaveTextContent("All caught up");
        expect(box("bot-hub-clear").bottom).toBeLessThan(box("bot-overview-projects").top);
        expect(box("bot-overview-projects").bottom).toBeLessThan(box("bot-roster").top);
        expect(box("bot-a").top).toBe(box("bot-b").top);
      } else {
        await expect.element(hub).toHaveTextContent("You're all caught up");
        expect(box("bot-roster").bottom).toBeLessThan(box("bot-overview-projects").top);
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
