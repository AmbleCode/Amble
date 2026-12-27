// The Bot selector in Bots: v0.2.4's "Messages" list of Bots and projects. Each Bot row has
// its face, status line and dot, what the computer reported about it, and the roster menu, with Pin
// and Hide kept on this device; the person's pins and this device's own order win. New bot and New
// project open in a modal, and nothing is made until Create.
import React, { act, useSyncExternalStore, type ComponentProps } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { dotsRepository } from "../device-store";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, type SeamClient } from "../seams/host";
import { ROSTER_KEY, setKeyStoreForTests } from "../seams/storage";
import { BotsFrame } from "./frame";
import { createNamedBot } from "./new-bot";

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
// A stand-in for the look picker with one choice, so a test can pick it.
vi.mock("../bot-look-picker", () => ({
  BotLookPicker: ({ onChange }: { onChange(choice: string): void }) =>
    React.createElement(
      "button",
      { type: "button", onClick: () => onChange("pet:fox") },
      "Change icon",
    ),
}));

// A Bot with no chat opens Amble's New chat screen, which this list does not need.
vi.mock("../conversation-panel", () => ({ BotsConversationPanel: () => null }));
vi.mock("@/screens/new-workspace-screen", () => ({ NewWorkspaceScreen: () => null }));

let saved: Record<string, string> = {};
let hostBots: { id: string; name: string; instructions: string; spaceId: null }[] = [];
let cleanup: (() => Promise<void>) | null = null;
/** The Bot the host says waits on one approval. */
let approvalBot = "writer";

beforeEach(async () => {
  approvalBot = "writer";
  // Create makes a Bot in the device's store, as it is on a loaded screen.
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
    botOwnerApprovals: async () => ({
      approvals: [
        {
          id: "a1",
          kind: "grant_computer",
          targetBotId: approvalBot,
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
    nameNewBot: createNamedBot,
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
    live?: boolean;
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
  const root = createRegistriesRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const frame = {
    hostId: "host",
    linkedBotId: link.bot ?? null,
    linkedPage: link.page,
    linkedChat: link.chat,
    showBotsSettings: NOTHING,
  };
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <BottomSheetModalProvider>
            <SharedScreenTheme>
              {link.live ? <LiveFrame {...frame} /> : <BotsFrame data={data} {...frame} />}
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

/** The frame fed from the device's store, as `entry.tsx` feeds it, so a new Bot reaches it. */
function LiveFrame(props: Omit<ComponentProps<typeof BotsFrame>, "data">) {
  const snapshot = useSyncExternalStore(dotsRepository.subscribe, dotsRepository.getSnapshot);
  return <BotsFrame {...props} data={snapshot.data} />;
}

/** The selector's Bot rows, top to bottom, by name. */
function tileNames(): string[] {
  return [...document.querySelectorAll('[data-testid^="bot-board-bot-"]')].map(
    (node) => (node.getAttribute("aria-label") ?? "").replace("Open bot ", "").split(". ")[0],
  );
}

/** The host's answers are in: Scout, with nothing going on, says so to a screen reader. */
async function scoutIsReady() {
  await expect
    .element(page.getByTestId("bot-board-bot-scout"))
    .toHaveAttribute("aria-label", "Open bot Scout. Ready when you are");
}

async function openNewBot() {
  // A phone's Home has its own New bot button; beside the chat it is under the selector's +.
  if (window.innerWidth < 600) {
    await page.getByRole("button", { name: "New bot" }).click();
    return;
  }
  await page.getByTestId("bot-board-add").click();
  await page.getByTestId("bot-board-new-bot").click();
}

describe("the Bot selector in the new layout", () => {
  for (const width of [1440, 800]) {
    it(`${width}px: shows each Bot as a row with its status icon and roster menu`, async () => {
      await mount(device(), width);
      const column = page.getByTestId("bots-next-column");
      await expect.element(column.getByText("Ready to review · 1 approval")).toBeVisible();
      // Beside the list, Home does not draw the same Bots a second time.
      expect(document.querySelector('[data-testid="bot-status-writer-needs_input"]')).toBeNull();
      await scoutIsReady();
      expect(document.body.textContent).not.toContain("Ready when you are");
      await expect.element(page.getByTestId("bot-board-dot-writer")).toBeInTheDocument();
      expect(document.querySelector('[data-testid="bot-board-dot-scout"]')).toBeNull();
      await expect.element(page.getByTestId("bot-roster-more-writer")).toBeVisible();
      await expect.element(page.getByTestId("bot-roster-more-scout")).toBeVisible();
      expect(tileNames()).toEqual(["Writer", "Scout"]);
    });
  }

  it("390px: a Home card's menu holds the same actions as the Bot's row in the list", async () => {
    await mount(device(), 390);
    await page.getByRole("button", { name: "More actions for Writer" }).click();
    for (const item of ["open", "new-task", "rename", "pet", "export", "remove", "settings"]) {
      await expect.element(page.getByTestId(`bot-roster-${item}-writer`)).toBeVisible();
    }
  });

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
      // Home's pet cards report the same facts: these are the selector's rows.
      const column = page.getByTestId("bots-next-column");
      const writer = column.getByTestId("bot-facts-writer");
      await expect.element(writer).toHaveTextContent("Stopped at your cost limit");
      await expect.element(writer).toHaveTextContent("Cost 1.20 USD");
      await expect.element(writer).toHaveTextContent("Schedule paused");
      await expect.element(writer).toHaveTextContent("Over your cost warning");
      // The project has its own row in the selector, so the line does not repeat it.
      expect(writer.element().textContent).not.toContain("Launch");
      await expect.element(column.getByTestId("bot-facts-scout")).toHaveTextContent("Next run");
    } finally {
      rowFacts.facts = new Map();
    }
  });

  it("shows the next run while a row is highlighted; a paused schedule always shows", async () => {
    const fact = (schedule: object) => ({
      budgetStop: null,
      cost: null,
      schedule,
      scheduleKnown: true,
      project: null,
    });
    rowFacts.facts = new Map<string, unknown>([
      ["writer", fact({ kind: "paused", scheduleId: "s1" })],
      [
        "scout",
        fact({
          kind: "active",
          scheduleId: "s2",
          nextRunAt: "2030-01-05T09:30:00.000Z",
        }),
      ],
    ]);
    try {
      await mount(device());
      await scoutIsReady();
      const column = page.getByTestId("bots-next-column");
      const opacity = (id: string) =>
        getComputedStyle(column.getByTestId(`bot-facts-${id}`).element()).opacity;
      expect(opacity("writer")).toBe("1");
      expect(opacity("scout")).toBe("0");
      await page.getByTestId("bot-board-bot-scout").hover();
      await expect.poll(() => opacity("scout")).toBe("1");
      await page.getByTestId("bot-board-bot-writer").hover();
      await expect.poll(() => opacity("scout")).toBe("0");
      (page.getByTestId("bot-board-bot-scout").element() as HTMLElement).focus();
      await expect.poll(() => opacity("scout")).toBe("1");
    } finally {
      rowFacts.facts = new Map();
    }
  });

  it("keeps this device's own order over the host's", async () => {
    hostBots.reverse();
    await mount(device());
    await scoutIsReady();
    expect(tileNames()).toEqual(["Writer", "Scout"]);
  });

  it("pins a Bot to the top and hides one, on this device only", async () => {
    await mount(device());
    await scoutIsReady();
    await page.getByTestId("bot-roster-more-scout").click();
    await page.getByTestId("bot-roster-pin-scout").click();
    await expect.poll(tileNames).toEqual(["Scout", "Writer"]);
    expect(JSON.parse(saved[ROSTER_KEY]!)).toEqual({ version: 1, pinned: ["scout"], hidden: [] });
    await page.getByTestId("bot-roster-more-writer").click();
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
      await scoutIsReady();
      await page.getByTestId("bot-roster-more-scout").click();
      await expect
        .element(page.getByTestId("bot-roster-schedule-scout"))
        .toHaveTextContent("Pause Scout's schedule");
      await page.getByTestId("bot-roster-schedule-scout").click();
      await page.getByTestId("bot-roster-more-writer").click();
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
    await scoutIsReady();
    await page.getByTestId("bot-roster-more-scout").click();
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
    await page.getByTestId("bot-roster-more-writer").click();
    await page.getByTestId("bot-roster-projects-writer").click();
    await page.getByTestId("bot-roster-project-writer-ops").click();
    await expect.poll(() => members("ops")).toEqual(["writer"]);
    await page.getByTestId("bot-roster-more-scout").click();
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
    await scoutIsReady();
    await page.getByTestId("bot-roster-more-scout").click();
    await expect.element(page.getByTestId("bot-roster-pin-scout")).toBeVisible();
    expect(document.querySelector('[data-testid="bot-roster-projects-scout"]')).toBeNull();
  });

  it("R25 Change pet in a Bot's menu opens that Bot's panel in this layout, where the chooser is", async () => {
    await mount(device());
    await scoutIsReady();
    expect(document.querySelector('[data-testid="bots-next-bot-panel"]')).toBeNull();
    await page.getByTestId("bot-roster-more-scout").click();
    await page.getByTestId("bot-roster-pet-scout").click();
    await expect.element(page.getByTestId("bots-next-bot-panel")).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Scout" })).toBeVisible();
  });

  it("opens a Bot beside its chat from its row", async () => {
    await mount(device());
    await page.getByTestId("bot-board-bot-scout").click();
    await expect.element(page.getByRole("heading", { name: "Scout" })).toBeVisible();
  });

  it("says when there are no Bots yet", async () => {
    hostBots = [];
    await mount(device({ dots: [] }));
    await expect.element(page.getByText("Add a bot or a project to get started.")).toBeVisible();
  });

  it("offers New bot and New project from the + button", async () => {
    await mount(device());
    await page.getByTestId("bot-board-add").click();
    await expect.element(page.getByTestId("bot-board-new-bot")).toBeVisible();
    await expect.element(page.getByTestId("bot-board-new-project")).toBeVisible();
  });

  it("opens New Bot from Home's Bot selector when there are no Bots", async () => {
    hostBots = [];
    await mount(device({ dots: [] }));
    await page.getByTestId("bot-selector-new").click();
    await expect.element(page.getByTestId("bots-next-new-bot")).toBeVisible();
  });

  it("says when the device holds as many Bots as it can, and opens no New Bot", async () => {
    const dots = Array.from({ length: 64 }, (_, index) => dot(`bot-${index}`, `Bot ${index}`));
    await mount(device({ dots }));
    await expect
      .element(page.getByText("Bot limit reached. Delete a bot before adding another.").first())
      .toBeVisible();
    await openNewBot();
    expect(page.getByTestId("bots-next-new-bot").query()).toBeNull();
  });
});

describe("New bot and New project in the new layout", () => {
  const savedDots = () => dotsRepository.getSnapshot().data.dots;
  const modal = () => page.getByTestId("bots-next-new-bot").query();

  for (const width of [1440, 390]) {
    it(`${width}px: New bot opens a modal and Close makes nothing`, async () => {
      await mount(device(), width);
      const before = savedDots().length;
      await openNewBot();
      await expect.element(page.getByPlaceholder("Research")).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Create" })).toBeDisabled();
      const under = width < 600 ? "bots-next-home-page" : "bots-next-column";
      expect(document.querySelector(`[data-testid="${under}"]`)).not.toBeNull();
      expect(savedDots()).toHaveLength(before);
      // The test translator returns keys: this is the sheet header's Close.
      await page.getByRole("button", { name: "common.actions.close" }).click();
      await expect.poll(modal).toBeNull();
      expect(savedDots()).toHaveLength(before);
    });
  }

  for (const height of [900, 420]) {
    it(`${height}px tall: the New bot dialog is as tall as its form and Create can be reached`, async () => {
      await mount(device());
      await page.viewport(1440, height);
      await openNewBot();
      await expect.element(page.getByPlaceholder("Research")).toBeVisible();
      const create = page.getByRole("button", { name: "Create" });
      const button = () => create.element() as HTMLElement;
      const card = () => button().closest<HTMLElement>('[role="dialog"]')!;
      await expect.poll(() => card().getBoundingClientRect().height).toBeGreaterThan(200);
      button().scrollIntoView({ block: "nearest" });
      const inside = card().getBoundingClientRect();
      const at = button().getBoundingClientRect();
      // Nothing is cut off, and no empty band is left under the button.
      expect(at.bottom).toBeLessThanOrEqual(inside.bottom);
      expect(inside.bottom - at.bottom).toBeLessThan(48);
      expect(inside.height).toBeLessThanOrEqual(height * 0.85 + 1);
    });
  }

  it("makes the Bot with the look picked in New bot", async () => {
    dotsRepository.change(() => ({ ...emptyDotsData(), ...device() }));
    await mount(device(), 1440, { live: true });
    await openNewBot();
    await page.getByPlaceholder("Research").fill("Planner");
    await page.getByRole("button", { name: "Change icon" }).click();
    await page.getByRole("button", { name: "Create" }).click();
    await expect.poll(modal).toBeNull();
    expect(savedDots().at(-1)).toMatchObject({ name: "Planner", mascot: "pet:fox" });
  });

  it("Create makes the Bot with the name, title line and instructions, then opens it", async () => {
    dotsRepository.change(() => ({ ...emptyDotsData(), ...device() }));
    await mount(device(), 1440, { live: true });
    const before = savedDots().length;
    await openNewBot();
    await page.getByPlaceholder("Research").fill("  Planner ");
    await page.getByPlaceholder("Finds and sums up what's out there").fill("Plans launches");
    await page.getByPlaceholder("How it should work.").fill("Keep it short.");
    await page.getByRole("button", { name: "Create" }).click();
    await expect.poll(modal).toBeNull();
    expect(savedDots()).toHaveLength(before + 1);
    const made = savedDots().at(-1)!;
    expect(made).toMatchObject({
      name: "Planner",
      identity: "Plans launches",
      instructions: "Keep it short.",
      spaceId: null,
    });
    // It holds no access: no computer, profile or capability settings.
    expect(made.policy).toBeUndefined();
    expect(made.computerBinding).toBeUndefined();
    expect(made.authorizedSpaceIds).toBeUndefined();
    expect(made.profileBinding ?? null).toBeNull();
    // The layout takes the "open this Bot" route off the stack and shows its chat.
    await expect.element(page.getByTestId("bots-next-chat-header")).toHaveTextContent("Planner");
  });

  it("creates a Bot from a name alone, and gives it no title and no access", async () => {
    await mount(device());
    await openNewBot();
    await page.getByPlaceholder("Research").fill("Planner");
    await page.getByRole("button", { name: "Create" }).click();
    await expect.poll(modal).toBeNull();
    const made = savedDots().at(-1)!;
    expect(made.name).toBe("Planner");
    expect(made.identity).toBeUndefined();
    expect(made.instructions).toContain("You are Planner.");
    expect(made.policy).toBeUndefined();
  });

  it("fills New Bot from a template, keeps the fields editable, and creates one Bot with no access", async () => {
    dotsRepository.change(() => ({ ...emptyDotsData(), ...device() }));
    await mount(device(), 1440, { live: true });
    await openNewBot();
    await page.getByTestId("bot-template-browse").click();
    await expect.element(page.getByTestId("bot-template-list")).toBeVisible();
    await page.getByTestId("bot-template-search").fill("plan");
    await expect.element(page.getByTestId("bot-template-deep-research")).not.toBeInTheDocument();
    await page.getByTestId("bot-template-plan-my-day").click();
    await expect.element(page.getByTestId("bot-template-details")).toBeVisible();
    await expect.element(page.getByText("Plan my day.", { exact: true })).toBeVisible();
    await page.getByTestId("bot-template-use").click();
    await expect
      .element(page.getByTestId("bot-template-selected"))
      .toHaveTextContent("Plan My Day");
    await expect.element(page.getByPlaceholder("Research")).toHaveValue("Planner");
    await expect
      .element(page.getByPlaceholder("Finds and sums up what's out there"))
      .toHaveValue("Plans the day from calendar, tasks and messages");
    const instructions = () =>
      (page.getByPlaceholder("How it should work.").element() as HTMLTextAreaElement).value;
    await expect.poll(instructions).toContain("Start with the fixed commitments");
    // The person can still rename it before Create.
    await page.getByPlaceholder("Research").fill("Day planner");
    await page.getByRole("button", { name: "Create" }).click();
    await expect.poll(modal).toBeNull();
    const made = savedDots().at(-1)!;
    expect(made.name).toBe("Day planner");
    expect(made.identity).toBe("Plans the day from calendar, tasks and messages");
    expect(made.instructions).toContain("Start with the fixed commitments");
    expect(made.policy).toBeUndefined();
    expect(made.computerBinding).toBeUndefined();
    expect(made.authorizedSpaceIds).toBeUndefined();
  });

  it("starts from scratch again and leaves a renamed Bot's name alone", async () => {
    await mount(device());
    await openNewBot();
    await page.getByTestId("bot-template-browse").click();
    await page.getByTestId("bot-template-deep-research").click();
    await page.getByTestId("bot-template-use").click();
    await page.getByPlaceholder("Research").fill("My researcher");
    await page.getByTestId("bot-template-change").click();
    await page.getByTestId("bot-template-blank").click();
    await expect.element(page.getByPlaceholder("Research")).toHaveValue("My researcher");
    await expect
      .element(page.getByPlaceholder("Finds and sums up what's out there"))
      .toHaveValue("");
    await expect.element(page.getByPlaceholder("How it should work.")).toHaveValue("");
    await expect.element(page.getByTestId("bot-template-browse")).toBeVisible();
  });

  it("New project asks for a name; Cancel makes nothing and Create opens its settings", async () => {
    dotsRepository.change(() => ({ ...emptyDotsData(), ...device() }));
    await mount(device());
    const projects = () => dotsRepository.getSnapshot().data.projects ?? [];
    await page.getByTestId("bot-board-add").click();
    await page.getByTestId("bot-board-new-project").click();
    await expect.element(page.getByTestId("bots-next-new-project-submit")).toBeDisabled();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.poll(() => page.getByTestId("bots-next-new-project").query()).toBeNull();
    expect(projects()).toHaveLength(0);
    await page.getByTestId("bot-board-add").click();
    await page.getByTestId("bot-board-new-project").click();
    await page.getByTestId("bots-next-new-project-name").fill("Launch");
    await page.getByTestId("bots-next-new-project-submit").click();
    await expect.element(page.getByTestId("bots-next-amble-projects")).toBeVisible();
    expect(projects().map((project) => project.name)).toEqual(["Launch"]);
    dotsRepository.change(() => emptyDotsData());
  });
});

describe("projects in the selector", () => {
  const projects = [
    { id: "launch", name: "Launch", spaceId: null, dotIds: ["scout"] },
    { id: "ops", name: "Ops", spaceId: null, dotIds: ["scout"] },
  ];

  it("lists each project as a row beside the Bots", async () => {
    await mount(device({ projects }));
    await expect.element(page.getByTestId("bot-board-project-launch")).toBeVisible();
    await expect.element(page.getByTestId("bot-board-project-ops")).toBeVisible();
    // The team is listed under its project; a Bot in a second project is listed there too.
    expect(tileNames()).toEqual(["Scout", "Writer"]);
    await expect.element(page.getByTestId("bot-board-member-ops-scout")).toBeVisible();
  });

  it("lists every Bot of a project as its own row, and the project row no longer names them", async () => {
    const team = [dot("writer", "Writer"), dot("scout", "Scout"), dot("editor", "Editor")];
    const data = device({
      dots: [...team, dot("loner", "Loner")],
      projects: [
        { id: "launch", name: "Launch", spaceId: null, dotIds: ["writer", "scout", "editor"] },
      ],
      chats: [
        {
          draftId: "team-1",
          dotId: "writer",
          pageId: null,
          title:
            "Make sure you have everything ready to manage your team of bots, Writer, Scout, Editor",
          createdAt: 5,
          serverId: null,
          workspaceId: null,
          agentId: null,
        },
      ],
    });
    await mount(data);
    const project = page.getByTestId("bot-board-project-launch");
    await expect.element(project).toBeVisible();
    for (const id of ["writer", "scout", "editor"]) {
      await expect.element(page.getByTestId(`bot-board-bot-${id}`)).toBeVisible();
    }
    // The project row says how many, not who.
    const projectText = (project.element() as HTMLElement).textContent ?? "";
    expect(projectText).toContain("3 bots");
    for (const name of ["Writer", "Scout", "Editor"]) expect(projectText).not.toContain(name);
    // The members follow the project row, in order, before Bots outside any project.
    const order = [...document.querySelectorAll('[data-testid^="bot-board-"]')]
      .map((node) => node.getAttribute("data-testid"))
      .filter((id) => /^bot-board-(project|bot)-/.test(id ?? ""));
    expect(order).toEqual([
      "bot-board-project-launch",
      "bot-board-bot-writer",
      "bot-board-bot-scout",
      "bot-board-bot-editor",
      "bot-board-bot-loner",
    ]);
    // Rows are a list, and each member's label gives its name and status once.
    expect(document.querySelectorAll('[role="list"] [role="listitem"]').length).toBeGreaterThan(3);
    const label = page.getByTestId("bot-board-bot-scout").element().getAttribute("aria-label");
    expect(label).toMatch(/^Open bot Scout\. \S/);
    // Pressing a member opens that Bot.
    await page.getByTestId("bot-board-bot-scout").click();
  });

  it("shows a waiting Coordinator's dot on its team row, not as a row of its own", async () => {
    approvalBot = "coordinator-launch";
    hostBots.push({ ...hostBots[0]!, id: "coordinator-launch", name: "Launch Coordinator" });
    const dots = [...device().dots, dot("coordinator-launch", "Launch Coordinator")];
    await mount(device({ dots, projects }));
    await expect.element(page.getByTestId("bot-board-dot-launch")).toBeInTheDocument();
    expect(document.querySelector('[data-testid="bot-board-dot-ops"]')).toBeNull();
    // Project members come before the Bots outside any project.
    expect(tileNames()).toEqual(["Scout", "Writer"]);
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
  it("R1 drags a Bot above another and saves this device's order under its saved key", async () => {
    const seeded = device();
    dotsRepository.change(() => ({ ...emptyDotsData(), ...seeded }));
    await mount(seeded);
    await scoutIsReady();
    await dragWithKeyboard("Reorder Scout", 1, "ArrowUp");
    await expect.poll(savedOrder).toEqual(["bot:scout", "bot:writer"]);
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
    await expect.element(page.getByTestId("bot-board-add")).toBeVisible();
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

describe("the desktop's Bots list", () => {
  it("keeps the Bots and their groups in the list, not a second time on Home", async () => {
    await mount(device(), 1440);
    await scoutIsReady();
    expect(document.querySelector('[data-testid="bot-roster"]')).toBeNull();
    expect(document.querySelector('[data-testid="bot-overview-projects"]')).toBeNull();
  });

  it("shows a pinned Bot as a picture above the rows, with the row's menu", async () => {
    await mount(device(), 1440);
    await page.getByTestId("bot-roster-more-scout").click();
    await page.getByTestId("bot-roster-pin-scout").click();
    const band = page.getByTestId("bot-board-pinned");
    await expect.element(band.getByTestId("bot-board-bot-scout")).toBeVisible();
    expect(tileNames()).toEqual(["Scout", "Writer"]);
    await band.getByRole("button", { name: "More actions for Scout" }).click();
    for (const item of ["open", "rename", "pet", "export", "remove"]) {
      await expect.element(page.getByTestId(`bot-roster-${item}-scout`)).toBeVisible();
    }
  });

  it("starts a group from the list's + menu", async () => {
    await mount(device(), 1440);
    await page.getByTestId("bot-board-add").click();
    await page.getByTestId("bot-board-new-group").click();
    await expect.element(page.getByTestId("bot-group-member-writer")).toBeVisible();
    await expect.element(page.getByTestId("bot-group-member-scout")).toBeVisible();
  });
});
