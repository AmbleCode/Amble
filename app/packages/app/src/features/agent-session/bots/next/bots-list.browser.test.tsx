// The Bots list in the new layout: the shared list screen, drawn with Amble's tiles. Each tile has
// the Bot's face, its one status line and dot, and the roster menu, with Pin and Hide kept on this
// device; the host's order gives way to the person's pins and this device's own order.
import React, { act } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRoot } from "react-dom/client";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { lightTheme, type Theme } from "@/styles/theme";
import { sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { dotsRepository } from "../device-store";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, type SeamClient } from "../seams/host";
import { ROSTER_KEY, setKeyStoreForTests } from "../seams/storage";
import { BotsFrame } from "./frame";
import { leaveNewBot, nameStartedBot } from "./new-bot";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    // The test runner keeps the runtime at one breakpoint: read it from the window, as a phone would.
    useUnistyles: () => ({
      theme: theme(),
      rt: { ...original.useUnistyles().rt, breakpoint: window.innerWidth < 600 ? "xs" : "md" },
    }),
    UnistylesRuntime: { ...original.UnistylesRuntime, getTheme: () => theme() },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? "")),
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
const rowFacts = vi.hoisted(() => ({
  facts: new Map<string, unknown>(),
  paused: [] as [string, boolean][],
  changed: true,
}));
// What a computer reports about a Bot has its own suites: here the line is what the tile draws.
vi.mock("../bots-overview/use-row-facts", () => ({
  useBotRowFacts: () => ({
    facts: rowFacts.facts,
    setSchedulePaused: async (id: string, paused: boolean) => {
      rowFacts.paused.push([id, paused]);
      return rowFacts.changed;
    },
  }),
}));
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));

vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../bot-look-picker", () => ({ BotLookPicker: () => null }));

let saved: Record<string, string> = {};
let hostBots: { id: string; name: string; instructions: string; spaceId: null }[] = [];
let cleanup: (() => Promise<void>) | null = null;

beforeEach(async () => {
  // New Bot makes a Bot in the device's store, as it is on a loaded screen.
  leaveNewBot();
  await dotsRepository.load();
  saved = {};
  hostBots = [
    { id: "writer", name: "Writer", instructions: "Drafts and edits.", spaceId: null },
    { id: "scout", name: "Scout", instructions: "Finds things.", spaceId: null },
  ];
  setKeyStoreForTests({
    getItem: async (key) => saved[key] ?? null,
    setItem: async (key, value) => {
      saved[key] = value;
    },
  });
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage"],
      features: { botOwnerApprovals: true },
    }),
    bots: async () => ({
      type: "document",
      generation: 1,
      document: { version: 1, bots: hostBots, spaces: [], projects: [], chats: [] },
    }),
    scheduleList: async () => ({ schedules: [], error: null }),
    // The writer waits on one approval.
    botOwnerApprovals: async () => ({
      approvals: [
        {
          id: "a1",
          kind: "grant_computer",
          targetBotId: "writer",
          summary: "Use the browser on example.com",
          createdAt: 5_000,
          expiresAt: 9_000_000_000_000,
        },
      ],
      outcome: null,
    }),
  };
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    botOrder: () => ["writer", "scout"],
    nameNewBot: nameStartedBot,
  });
  reportSessionChanged();
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  bindSeamHost(null);
  reportSessionChanged();
  sharedNavigation.reset();
  vi.unstubAllGlobals();
});

const NOTHING = () => undefined;

function dot(id: string, name: string): Dot {
  return { id, name, instructions: "", spaceId: null };
}

function device(patch: Partial<DotsData> = {}): DotsData {
  return { ...emptyDotsData(), dots: [dot("writer", "Writer"), dot("scout", "Scout")], ...patch };
}

async function mount(
  data: DotsData,
  width = 1440,
  link: {
    page?: { spaceId: string; pageId?: string };
    bot?: string;
    chat?: { draftId: string; panel?: string };
  } = {},
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = "light";
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <BottomSheetModalProvider>
            <SharedScreenTheme>
              <BotsFrame
                data={data}
                hostId="host"
                linkedBotId={link.bot ?? null}
                linkedPage={link.page}
                linkedChat={link.chat}
                turnOff={NOTHING}
                openInCurrent={NOTHING}
                showBotsSettings={NOTHING}
              />
            </SharedScreenTheme>
          </BottomSheetModalProvider>
        </QueryClientProvider>
      </CommandCenterProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

function tileNames(): string[] {
  return [...document.querySelectorAll('[data-testid="bots-next-column"] [role="button"]')]
    .map((node) => node.getAttribute("aria-label"))
    .filter((label): label is string => label === "Writer" || label === "Scout");
}

function computed(color: string): string {
  const probe = document.createElement("div");
  probe.style.backgroundColor = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return value;
}

describe("the Bots list in the new layout", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: shows each Bot as a tile with its status line, dot and roster menu`, async () => {
      await mount(device(), width);
      await expect.element(page.getByText("Ready to review · 1 approval")).toBeVisible();
      await expect.element(page.getByText("Ready when you are")).toBeVisible();
      const writerDot = document.querySelector<HTMLElement>('[data-testid="bot-tile-dot-writer"]')!;
      expect(getComputedStyle(writerDot).backgroundColor).toBe(
        computed(lightTheme.colors.statusDotWarning),
      );
      expect(document.querySelector('[data-testid="bot-tile-dot-scout"]')).toBeNull();
      await expect
        .element(page.getByRole("button", { name: "More actions for Writer" }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "More actions for Scout" }))
        .toBeVisible();
      expect(tileNames()).toEqual(["Writer", "Scout"]);
    });
  }

  it("R77 shows what the computer reported under a Bot: its next run, a paused schedule, a stop and the cost", async () => {
    rowFacts.facts = new Map<string, unknown>([
      [
        "writer",
        {
          budgetStop: { state: "stopped", reason: "reported_cost" },
          cost: { amount: "1.20", overWarning: true },
          schedule: { kind: "paused", scheduleId: "s1" },
          scheduleKnown: true,
          project: "Launch",
        },
      ],
      [
        "scout",
        {
          budgetStop: null,
          cost: null,
          schedule: { kind: "active", scheduleId: "s2", nextRunAt: "2030-01-05T09:30:00.000Z" },
          scheduleKnown: true,
          project: null,
        },
      ],
    ]);
    try {
      await mount(device());
      const writer = page.getByTestId("bot-facts-writer");
      await expect.element(writer).toHaveTextContent("Stopped at your cost limit");
      await expect.element(writer).toHaveTextContent("Cost 1.20 USD");
      await expect.element(writer).toHaveTextContent("Schedule paused");
      await expect.element(writer).toHaveTextContent("Over your cost warning");
      // The project is the heading the Bot sits under, so the line does not repeat it.
      expect(document.querySelector('[data-testid="bot-facts-writer"]')?.textContent).not.toContain(
        "Launch",
      );
      await expect.element(page.getByTestId("bot-facts-scout")).toHaveTextContent("Next run");
    } finally {
      rowFacts.facts = new Map();
    }
  });

  it("keeps this device's own order over the host's", async () => {
    hostBots.reverse();
    await mount(device());
    await expect.element(page.getByText("Ready when you are")).toBeVisible();
    expect(tileNames()).toEqual(["Writer", "Scout"]);
  });

  it("pins a Bot to the top and hides one, on this device only", async () => {
    await mount(device());
    await expect.element(page.getByText("Ready when you are")).toBeVisible();
    await page.getByRole("button", { name: "More actions for Scout" }).click();
    await page.getByTestId("bot-roster-pin-scout").click();
    await expect.poll(tileNames).toEqual(["Scout", "Writer"]);
    expect(JSON.parse(saved[ROSTER_KEY]!)).toEqual({ version: 1, pinned: ["scout"], hidden: [] });
    await page.getByRole("button", { name: "More actions for Writer" }).click();
    await page.getByTestId("bot-roster-hide-writer").click();
    await expect.poll(tileNames).toEqual(["Scout"]);
    await page.getByTestId("bots-next-hidden").click();
    await page.getByTestId("bots-next-unhide-writer").click();
    await expect.poll(tileNames).toEqual(["Scout", "Writer"]);
    // Only the device's own roster was written: the Bots document is untouched.
    expect(Object.keys(saved)).toEqual([ROSTER_KEY]);
  });

  it("R1 a Bot's menu pauses or resumes its one schedule, and says when it could not", async () => {
    rowFacts.facts = new Map<string, unknown>([
      [
        "writer",
        {
          budgetStop: null,
          cost: null,
          schedule: { kind: "paused", scheduleId: "s1" },
          scheduleKnown: true,
          project: null,
        },
      ],
      [
        "scout",
        {
          budgetStop: null,
          cost: null,
          schedule: { kind: "active", scheduleId: "s2" },
          scheduleKnown: true,
          project: null,
        },
      ],
    ]);
    rowFacts.paused = [];
    try {
      await mount(device());
      await expect.element(page.getByText("Ready when you are")).toBeVisible();
      await page.getByRole("button", { name: "More actions for Scout" }).click();
      await expect
        .element(page.getByTestId("bot-roster-schedule-scout"))
        .toHaveTextContent("Pause Scout's schedule");
      await page.getByTestId("bot-roster-schedule-scout").click();
      await page.getByRole("button", { name: "More actions for Writer" }).click();
      await expect
        .element(page.getByTestId("bot-roster-schedule-writer"))
        .toHaveTextContent("Resume Writer's schedule");
      rowFacts.changed = false;
      await page.getByTestId("bot-roster-schedule-writer").click();
      expect(rowFacts.paused).toEqual([
        ["scout", true],
        ["writer", false],
      ]);
      await expect
        .element(
          page.getByText(
            "Could not change this Bot's schedule. Nothing changed. DOTS_SCHEDULE_UNSAVED",
          ),
        )
        .toBeVisible();
    } finally {
      rowFacts.facts = new Map();
      rowFacts.changed = true;
    }
  });

  it("R1 a Bot with no schedule has no Pause or Resume in its menu", async () => {
    await mount(device());
    await expect.element(page.getByText("Ready when you are")).toBeVisible();
    await page.getByRole("button", { name: "More actions for Scout" }).click();
    await expect.element(page.getByTestId("bot-roster-pin-scout")).toBeVisible();
    expect(document.querySelector('[data-testid="bot-roster-schedule-scout"]')).toBeNull();
  });

  it("R1 a Bot's menu adds it to a project and removes it, through the Bots store", async () => {
    const withProjects = device({
      projects: [
        { id: "launch", name: "Launch", spaceId: null, dotIds: ["scout"] },
        { id: "ops", name: "Ops", spaceId: null, dotIds: [] },
      ],
    });
    dotsRepository.change((current) => ({ ...current, ...withProjects }));
    await mount(withProjects);
    const members = (id: string) =>
      dotsRepository.getSnapshot().data.projects?.find((project) => project.id === id)?.dotIds;
    await page.getByRole("button", { name: "More actions for Writer" }).click();
    await page.getByTestId("bot-roster-projects-writer").click();
    await page.getByTestId("bot-roster-project-writer-ops").click();
    await expect.poll(() => members("ops")).toEqual(["writer"]);
    await page.getByRole("button", { name: "More actions for Scout" }).click();
    await page.getByTestId("bot-roster-projects-scout").click();
    await expect
      .element(page.getByTestId("bot-roster-project-scout-launch"))
      .toHaveTextContent("Remove from Launch");
    await page.getByTestId("bot-roster-project-scout-launch").click();
    await expect.poll(() => members("launch")).toEqual([]);
    dotsRepository.change(() => emptyDotsData());
  });

  it("R1 a device with no project has no Projects item in a Bot's menu", async () => {
    await mount(device());
    await expect.element(page.getByText("Ready when you are")).toBeVisible();
    await page.getByRole("button", { name: "More actions for Scout" }).click();
    await expect.element(page.getByTestId("bot-roster-pin-scout")).toBeVisible();
    expect(document.querySelector('[data-testid="bot-roster-projects-scout"]')).toBeNull();
  });

  it("R25 Change pet in a Bot's menu opens that Bot's panel in this layout, where the chooser is", async () => {
    await mount(device());
    await expect.element(page.getByText("Ready when you are")).toBeVisible();
    expect(document.querySelector('[data-testid="bots-next-bot-panel"]')).toBeNull();
    await page.getByRole("button", { name: "More actions for Scout" }).click();
    await page.getByTestId("bot-roster-pet-scout").click();
    await expect.element(page.getByTestId("bots-next-bot-panel")).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Scout" })).toBeVisible();
  });

  it("opens a Bot beside its chat from its tile", async () => {
    await mount(device());
    await page.getByRole("button", { name: "Scout", exact: true }).click();
    await expect.element(page.getByRole("heading", { name: "Scout" })).toBeVisible();
  });

  it("says when there are no Bots yet", async () => {
    hostBots = [];
    await mount(device({ dots: [] }));
    await expect
      .element(page.getByTestId("bots-next-column").getByText("No Bots yet"))
      .toBeVisible();
  });

  it("opens New Bot from the list's New Bot button", async () => {
    await mount(device());
    await page.getByRole("button", { name: "New Bot" }).click();
    await expect.element(page.getByTestId("bots-next-new-bot-place")).toBeVisible();
  });

  it("opens New Bot from Home's Bot selector when there are no Bots", async () => {
    hostBots = [];
    await mount(device({ dots: [] }));
    await page.getByTestId("bot-selector-new").click();
    await expect.element(page.getByTestId("bots-next-new-bot-place")).toBeVisible();
  });

  it("says when the device holds as many Bots as it can, and opens no New Bot", async () => {
    const dots = Array.from({ length: 64 }, (_, index) => dot(`bot-${index}`, `Bot ${index}`));
    await mount(device({ dots }));
    await expect
      .element(page.getByText("Bot limit reached. Delete a bot before adding another.").first())
      .toBeVisible();
    await page.getByRole("button", { name: "New Bot" }).click();
    expect(page.getByTestId("bots-next-new-bot-place").query()).toBeNull();
  });
});

describe("New Bot in the new layout", () => {
  const savedDots = () => dotsRepository.getSnapshot().data.dots;
  const unnamed = () => savedDots().filter((bot) => bot.name === "");
  it("makes one unnamed Bot with no access when it opens, and shows the naming fields", async () => {
    await mount(device());
    const before = savedDots().length;
    await page.getByRole("button", { name: "New Bot" }).click();
    await expect.element(page.getByTestId("bots-next-new-bot-place")).toBeVisible();
    await expect.element(page.getByPlaceholder("Research")).toBeVisible();
    await expect.element(page.getByPlaceholder("Finds and sums up what's out there")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Create" })).toBeDisabled();
    expect(savedDots()).toHaveLength(before + 1);
    const made = savedDots().at(-1)!;
    expect(made.name).toBe("");
    // It holds no access: no Space, computer, profile or capability settings.
    expect(made.spaceId).toBeNull();
    expect(made.policy).toBeUndefined();
    expect(made.computerBinding).toBeUndefined();
    expect(made.authorizedSpaceIds).toBeUndefined();
    expect(made.profileBinding ?? null).toBeNull();
  });

  it("opening New Bot again while it is open does not make a second Bot", async () => {
    await mount(device());
    const before = savedDots().length;
    await page.getByRole("button", { name: "New Bot" }).click();
    await expect.element(page.getByTestId("bots-next-new-bot-place")).toBeVisible();
    await page.getByRole("button", { name: "New Bot" }).first().click();
    expect(savedDots()).toHaveLength(before + 1);
  });

  it("names that Bot with the name, title line and instructions, then opens it", async () => {
    await mount(device());
    const before = savedDots().length;
    const unnamedBefore = unnamed().length;
    await page.getByRole("button", { name: "New Bot" }).click();
    await page.getByPlaceholder("Research").fill("  Planner ");
    await page.getByPlaceholder("Finds and sums up what's out there").fill("Plans launches");
    await page
      .getByPlaceholder("How it should work, what to check first, what to leave alone.")
      .fill("Keep it short.");
    await page.getByRole("button", { name: "Create" }).click();
    await expect.poll(() => page.getByTestId("bots-next-new-bot-place").query()).toBeNull();
    // The same Bot was named: no second one, nothing sent to the host's Bots document.
    expect(savedDots()).toHaveLength(before + 1);
    expect(unnamed()).toHaveLength(unnamedBefore);
    const named = savedDots().at(-1)!;
    expect(named).toMatchObject({
      name: "Planner",
      identity: "Plans launches",
      instructions: "Keep it short.",
      spaceId: null,
    });
    expect(named.policy).toBeUndefined();
    expect(named.computerBinding).toBeUndefined();
    expect(page.getByTestId("bots-next-new-bot-place").query()).toBeNull();
  });

  it("creates a Bot from a name alone, and gives it no title and no access", async () => {
    await mount(device());
    await page.getByRole("button", { name: "New Bot" }).click();
    await page.getByPlaceholder("Research").fill("Planner");
    await page.getByRole("button", { name: "Create" }).click();
    await expect.poll(() => page.getByTestId("bots-next-new-bot-place").query()).toBeNull();
    const named = savedDots().at(-1)!;
    expect(named.name).toBe("Planner");
    expect(named.identity).toBeUndefined();
    expect(named.instructions).toContain("You are Planner.");
    expect(named.policy).toBeUndefined();
  });

  it("keeps the unnamed Bot when it is closed, and the next New Bot starts another", async () => {
    await mount(device());
    const before = savedDots().length;
    const unnamedBefore = unnamed().length;
    await page.getByRole("button", { name: "New Bot" }).click();
    await page.getByTestId("bots-next-new-bot-close").click();
    expect(page.getByTestId("bots-next-new-bot-place").query()).toBeNull();
    expect(savedDots()).toHaveLength(before + 1);
    expect(unnamed()).toHaveLength(unnamedBefore + 1);
    await page.getByRole("button", { name: "New Bot" }).click();
    await expect.element(page.getByTestId("bots-next-new-bot-place")).toBeVisible();
    expect(savedDots()).toHaveLength(before + 2);
  });

  it("390px: New Bot takes the phone's screen with a Close", async () => {
    await mount(device(), 390);
    await page.getByRole("button", { name: "New Bot" }).click();
    await expect.element(page.getByTestId("bots-next-new-bot-place")).toBeVisible();
    await page.getByTestId("bots-next-new-bot-close").click();
    expect(page.getByTestId("bots-next-new-bot-place").query()).toBeNull();
  });
});

const projectOrder = () => dotsRepository.getSnapshot().data.projects?.map(idOf);
const idOf = (project: { id: string }) => project.id;

describe("the Bots list under project headings", () => {
  const projects = [
    { id: "launch", name: "Launch", spaceId: null, dotIds: ["scout"] },
    { id: "ops", name: "Ops", spaceId: null, dotIds: ["scout"] },
  ];
  const headed = () => device({ projects });

  it("lists a resting Bot under each project it is in, and keeps a waiting Bot above the headings", async () => {
    await mount(headed());
    await expect.element(page.getByTestId("bots-heading-launch")).toBeVisible();
    await expect.element(page.getByTestId("bots-heading-ops")).toBeVisible();
    // The writer waits on an approval, so it is not filed; the scout is listed under both.
    expect(tileNames()).toEqual(["Writer", "Scout", "Scout"]);
  });

  it("folds a heading on this device and unfolds it again", async () => {
    await mount(headed());
    await page.getByTestId("bots-heading-fold-launch").click();
    await expect.poll(tileNames).toEqual(["Writer", "Scout"]);
    await page.getByTestId("bots-heading-fold-launch").click();
    await expect.poll(tileNames).toEqual(["Writer", "Scout", "Scout"]);
  });

  it("moves a project's heading through the Bots store, and opens its settings", async () => {
    dotsRepository.change((current) => ({ ...current, ...headed() }));
    await mount(headed());
    await page.getByTestId("bots-heading-menu-launch").click();
    await page.getByText("botsHeadings.moveDown").click();
    await expect.poll(projectOrder).toEqual(["ops", "launch"]);
    await page.getByTestId("bots-heading-menu-ops").click();
    await page.getByText("botsHeadings.settings").click();
    await expect.element(page.getByTestId("bots-next-amble-projects")).toBeVisible();
  });

  it("is the plain list when no resting Bot is in a project", async () => {
    await mount(device());
    expect(document.querySelector('[data-testid^="bots-heading-"]')).toBeNull();
    expect(tileNames()).toEqual(["Writer", "Scout"]);
  });
});

/** Drags a row with the keyboard: focus its grip, lift it, move it by steps, drop it. */
async function dragWithKeyboard(name: string, steps: number, key: "ArrowUp" | "ArrowDown") {
  const source = page.getByRole("button", { name, exact: true }).element() as HTMLElement;
  source.focus();
  source.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }),
  );
  await vi.waitFor(() => expect(source.getAttribute("aria-pressed")).toBe("true"));
  // The keyboard sensor starts listening for arrows in a timer after the lift; an arrow sent
  // before it has run is lost.
  await new Promise((resolve) => setTimeout(resolve, 0));
  // The drag says what it is over in a live region; a drop sent before it has said so is lost.
  const said = () => document.querySelector('[role="status"][id^="DndLiveRegion"]')?.textContent;
  for (let step = 0; step < steps; step += 1) {
    const before = said();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(said()).not.toBe(before));
  }
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }),
  );
}
const savedOrder = () => dotsRepository.getSnapshot().data.messageOrder;

describe("dragging a Bot among the others in the new layout", () => {
  it("R1 drags a Bot above another and saves this device's order, which the current layout also reads", async () => {
    const seeded = device();
    dotsRepository.change(() => ({ ...emptyDotsData(), ...seeded }));
    await mount(seeded);
    await expect.element(page.getByText("Ready when you are")).toBeVisible();
    await dragWithKeyboard("Reorder Scout", 1, "ArrowUp");
    await expect.poll(savedOrder).toEqual(["bot:scout", "bot:writer"]);
    dotsRepository.change(() => emptyDotsData());
  });

  it("R1 a drag under a heading moves the Bot among that heading's Bots and leaves the rest where they were", async () => {
    hostBots.push({ id: "ranger", name: "Ranger", instructions: "Checks things.", spaceId: null });
    const seeded = device({
      dots: [dot("writer", "Writer"), dot("scout", "Scout"), dot("ranger", "Ranger")],
      projects: [{ id: "launch", name: "Launch", spaceId: null, dotIds: ["scout", "ranger"] }],
    });
    dotsRepository.change(() => ({ ...emptyDotsData(), ...seeded }));
    await mount(seeded);
    await expect.element(page.getByTestId("bots-heading-launch")).toBeVisible();
    await dragWithKeyboard("Reorder Ranger", 1, "ArrowUp");
    await expect
      .poll(savedOrder)
      .toEqual(["project:launch", "bot:writer", "bot:ranger", "bot:scout"]);
    dotsRepository.change(() => emptyDotsData());
  });

  it("R1 a Bot that waits on the person stays above the headings and is not dragged into them", async () => {
    const seeded = device({
      projects: [{ id: "launch", name: "Launch", spaceId: null, dotIds: ["scout"] }],
    });
    dotsRepository.change(() => ({ ...emptyDotsData(), ...seeded }));
    await mount(seeded);
    await expect.element(page.getByTestId("bots-heading-launch")).toBeVisible();
    expect(document.querySelector('[aria-label="Reorder Writer"]')).toBeNull();
    expect(savedOrder()).toBeUndefined();
    dotsRepository.change(() => emptyDotsData());
  });
});

describe("a page link in the new layout", () => {
  it("opens the Space's page in the Spaces place, when this device holds it", async () => {
    const space = { id: "notes", name: "Notes", description: "" };
    const note = {
      id: "plan",
      spaceId: "notes",
      parentId: null,
      title: "Launch plan",
      content: "Ship it.",
      updatedAt: 2,
      revision: 1,
    };
    dotsRepository.change((current) => ({
      ...current,
      ...device(),
      spaces: [space],
      pages: [note],
    }));
    await mount(device({ spaces: [space], pages: [note] } as Partial<DotsData>), 1440, {
      page: { spaceId: "notes", pageId: "plan" },
    });
    await expect.element(page.getByTestId("bots-next-amble-spaces")).toBeVisible();
    await expect.poll(() => dotsRepository.getSnapshot().data.selectedPageId).toBe("plan");
  });

  it("opens nothing for a Space this device does not hold", async () => {
    await mount(device(), 1440, { page: { spaceId: "gone" } });
    await expect.element(page.getByTestId("bots-next-open-amble-tools")).toBeVisible();
    expect(document.querySelector('[data-testid="bots-next-amble-spaces"]')).toBeNull();
    expect(dotsRepository.getSnapshot().data.selectedSpaceId).not.toBe("gone");
  });
});

describe("a notification link in the new layout", () => {
  it("says so when the conversation is not on this device", async () => {
    await mount(device(), 1440, { bot: "writer", chat: { draftId: "gone", panel: "computer" } });
    await expect.element(page.getByText("This conversation is not on this device.")).toBeVisible();
    expect(document.querySelector('[data-testid="bots-next-bot-panel"]')).toBeNull();
  });
});
