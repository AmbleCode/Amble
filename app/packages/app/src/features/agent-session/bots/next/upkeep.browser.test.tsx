// The Memory and Skills places in the new Bots layout. Memory is one Bot's: read, added, switched
// off and deleted through the host's Bot knowledge, and a delete asks first. Skills are read and
// never written: a link to the skill form lands on a note that says a Bot proposes and the person
// decides, no new, edit or delete is offered, and the host is never sent a write for a skill. Skill upkeep (the
// curator) sits under Skills only.
import React, { act } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { router, sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, type SeamClient } from "../seams/host";
import { setKeyStoreForTests } from "../seams/storage";
import { BotsFrame } from "./frame";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const world = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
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
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../bot-look-picker", () => ({ BotLookPicker: () => null }));
vi.mock("../start-composer", () => ({
  BotsStartComposer: () => React.createElement("div", { "data-testid": "fake-start-composer" }),
}));
vi.mock("../conversation-panel", () => ({ BotsConversationPanel: () => null }));
// The copied page asks before it deletes, through the app's own confirmation.
const asked = vi.hoisted(() => ({ answer: true, titles: [] as string[] }));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (input: { title: string }) => {
    asked.titles.push(input.title);
    return asked.answer;
  },
}));
// The Bot panel is proved by its own suite; here only that its Memory and Skills rows reach these
// places.
vi.mock("./bot-panel", () => ({
  BotPanel: (props: { showUpkeep(place: "memory" | "skills", botId: string): void }) =>
    React.createElement(
      "div",
      null,
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "fake-bot-panel-memory",
          onClick: () => props.showUpkeep("memory", "writer"),
        },
        "Memory row",
      ),
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "fake-bot-panel-skills",
          onClick: () => props.showUpkeep("skills", "writer"),
        },
        "Skills row",
      ),
    ),
}));
// Skill upkeep (the curator) is proved by its own suite; here, where it is mounted and for which
// computer.
vi.mock("../hermes", async (importOriginal) => ({
  // The rest of the module stays real: the Amble tools sheet reaches the settings page that uses it.
  ...(await importOriginal<typeof import("../hermes")>()),
  BotsCuratorSection: (props: { serverId: string }) =>
    React.createElement("div", { "data-testid": "fake-curator" }, props.serverId),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({
    getClient: () => world.client,
    getSnapshot: () => ({}),
  }),
  isHostRuntimeConnected: () => true,
  isHostRuntimeDirectoryLoading: () => false,
  shouldShowHostRuntimeConnectionWarning: () => false,
  hasConfiguredLocalDaemonOverride: () => false,
  readInitialDaemonConnectionHint: () => null,
  getHostRuntimeConnectionStatusSince: () => null,
  useHostRuntimeClient: () => world.client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({}),
  useHostRuntimeConnectionStatus: () => "online",
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHosts: () => [],
  useHostRegistryStatus: () => "ready",
  useHostRegistryLoaded: () => true,
  useHostConfirmation: () => ({}),
  useHostMutations: () => ({}),
}));

const WRITER_AGENT = "11111111-1111-4111-8111-111111111111";
const SCOUT_AGENT = "22222222-2222-4222-8222-222222222222";
const DIGEST = "a".repeat(64);
const CHATS = [
  {
    draftId: "c1",
    dotId: "writer",
    pageId: null,
    title: "Notes",
    createdAt: 1,
    serverId: "host",
    workspaceId: "w",
    agentId: WRITER_AGENT,
  },
  {
    draftId: "c2",
    dotId: "scout",
    pageId: null,
    title: "Prices",
    createdAt: 2,
    serverId: "host",
    workspaceId: "w",
    agentId: SCOUT_AGENT,
  },
];

/** Who the fake computer says wrote its memories. */
let writtenHow = "explicit-save";

function memory(id: string, text: string, agentId: string) {
  return {
    id,
    title: text.slice(0, 20),
    text,
    revision: 3,
    enabled: true,
    deleted: false,
    origin: { method: writtenHow, agentId, createdAt: 10 },
    updatedAt: 20,
  };
}

let sent: Array<[string, Record<string, unknown>]> = [];
let cleanup: (() => Promise<void>) | null = null;
let features: Record<string, boolean> = {};
let marks: Array<{ memoryId: string; pinned: boolean; archived: boolean }> = [];

/** The requests that changed something in Bot knowledge. */
function knowledgeWrites(): string[] {
  return sent
    .filter(([method]) => method === "botKnowledge")
    .map(([, request]) => String(request.action))
    .filter(
      (action) => !["snapshot", "list_memory_marks", "list_skills", "read_skill"].includes(action),
    );
}

beforeEach(() => {
  sent = [];
  asked.answer = true;
  asked.titles = [];
  features = { botKnowledge: true };
  marks = [];
  writtenHow = "explicit-save";
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage", "automation.manage", "workspace.write"],
      features,
    }),
    bots: async () => ({
      type: "document",
      generation: 1,
      document: {
        version: 1,
        bots: [
          { id: "writer", name: "Writer", instructions: "", spaceId: null },
          { id: "scout", name: "Scout", instructions: "", spaceId: null },
        ],
        spaces: [],
        projects: [],
        chats: CHATS,
      },
    }),
    botKnowledge: async (request: Record<string, unknown>) => {
      sent.push(["botKnowledge", request]);
      const agentId = String(request.agentId);
      switch (request.action) {
        case "snapshot":
          return {
            type: "snapshot",
            snapshot: {
              generation: 1,
              binding: null,
              latestCapture: null,
              archive: [],
              proposals: [],
              memories:
                agentId === WRITER_AGENT
                  ? [memory("m-tone", "Keep it plain.", agentId)]
                  : [memory("m-prices", "Quote in euros.", agentId)],
            },
          };
        case "list_skills":
          return {
            type: "skills",
            skills: [{ id: "weekly-recap", name: "Weekly recap", revision: DIGEST }],
          };
        case "read_skill":
          return {
            type: "skill",
            skill: {
              id: "weekly-recap",
              name: "Weekly recap",
              revision: DIGEST,
              content: "Summarise the week in five lines.",
            },
          };
        case "list_memory_marks":
          return { type: "memory-marks", marks };
        case "set_memory_mark":
          marks = [
            {
              memoryId: String(request.memoryId),
              pinned: request.pinned === true,
              archived: request.archived === true,
            },
          ];
          return { type: "memory-marks", marks };
        case "save_memory":
          return {
            type: "memory",
            memory: {
              ...memory(String(request.memoryId), String(request.text), agentId),
              enabled: request.enabled === true,
              revision: 4,
            },
          };
        default:
          return { type: "snapshot" };
      }
    },
    scheduleList: async () => ({ schedules: [], error: null }),
    fetchAgent: async (request: { agentId: string }) => ({
      agent: { id: request.agentId, workspaceId: "w", archivedAt: null, pendingPermissions: [] },
    }),
  };
  world.client = client;
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    botOrder: () => ["writer", "scout"],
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

function device(): DotsData {
  return {
    ...emptyDotsData(),
    selectedDotId: "writer",
    dots: [
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
      { id: "scout", name: "Scout", instructions: "", spaceId: null },
    ],
    chats: CHATS,
  };
}

async function mount(width = 1440) {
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
  const data = device();
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <BottomSheetModalProvider>
            <SharedScreenTheme>
              <BotsFrame data={data} hostId="host" linkedBotId={width < 600 ? "writer" : null} />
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

/** Opens a place the way the Bot panel's rows do. */
async function openPlace(row: "memory" | "skills", width = 1440) {
  await mount(width);
  await page.getByTestId("bots-next-chat-settings").click();
  await page.getByTestId(`fake-bot-panel-${row}`).click();
  await expect.element(page.getByTestId("bots-next-upkeep-place")).toBeVisible();
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("the Memory place", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: shows only this Bot's memories, under its name, and reads without writing`, async () => {
      await openPlace("memory", width);
      await expect
        .element(page.getByTestId("bots-next-upkeep-heading"))
        .toHaveTextContent("Writer's memory");
      await expect.element(page.getByText("Keep it plain.")).toBeVisible();
      expect(testId("bots-next-upkeep-place")!.textContent).not.toContain("Quote in euros.");
      expect(knowledgeWrites()).toEqual([]);
      // The curator belongs under Skills, not here.
      expect(testId("fake-curator")).toBeNull();
    });
  }

  it("adds a memory to that Bot's chat as the person's own save", async () => {
    await openPlace("memory");
    await page.getByRole("button", { name: "Add a memory" }).click();
    await page.getByLabelText("New memory").fill("Greet by first name.");
    await page.getByRole("button", { name: "Remember" }).click();
    await expect.poll(() => knowledgeWrites()).toEqual(["save_memory"]);
    const save = sent.find(([, request]) => request.action === "save_memory")![1];
    expect(save).toMatchObject({
      agentId: WRITER_AGENT,
      expectedRevision: 0,
      text: "Greet by first name.",
      enabled: true,
    });
  });

  it("switches a memory off with the host's own revision", async () => {
    await openPlace("memory");
    await page.getByRole("switch", { name: "Use this memory" }).click();
    await expect.poll(() => knowledgeWrites()).toEqual(["save_memory"]);
    expect(sent.find(([, request]) => request.action === "save_memory")![1]).toMatchObject({
      agentId: WRITER_AGENT,
      memoryId: "m-tone",
      expectedRevision: 3,
      enabled: false,
    });
  });

  it("pins and archives a memory, and narrows the list by view with counts", async () => {
    features = { botKnowledge: true, botMemoryCuration: true };
    await openPlace("memory");
    const view = (name: string) => page.getByRole("button", { name, exact: true });
    await expect.element(view("All · 1")).toBeVisible();
    await expect.element(view("Written by you · 1")).toBeVisible();
    await expect.element(view("Learned · 0")).toBeVisible();

    await page.getByText("Keep it plain.").click();
    await view("Pin").click();
    await expect.element(view("Pinned · 1")).toBeVisible();
    expect(sent.find(([, request]) => request.action === "set_memory_mark")![1]).toMatchObject({
      agentId: WRITER_AGENT,
      memoryId: "m-tone",
      expectedRevision: 3,
      pinned: true,
    });

    await page.getByText("Keep it plain.").click();
    await view("Archive").click();
    await expect.element(view("Archived · 1")).toBeVisible();
    await expect.element(page.getByText("No memories in this view.")).toBeVisible();
    await view("Archived · 1").click();
    await expect.element(page.getByText("Keep it plain.")).toBeVisible();
    expect(page.getByRole("switch", { name: "Use this memory" }).query()).toBeNull();
    await page.getByText("Keep it plain.").click();
    await expect.element(view("Restore")).toBeVisible();
  });

  it("offers no pin or archive on a computer that cannot keep them", async () => {
    await openPlace("memory");
    await expect.element(page.getByRole("button", { name: "All · 1" })).toBeVisible();
    expect(page.getByRole("button", { name: /^(Pinned|Archived) · / }).query()).toBeNull();
    await page.getByText("Keep it plain.").click();
    await expect.element(page.getByRole("button", { name: "Save" })).toBeVisible();
    expect(page.getByRole("button", { name: "Archive", exact: true }).query()).toBeNull();
    expect(sent.filter(([, request]) => request.action === "list_memory_marks")).toEqual([]);
  });

  it("names the Bot that learned a memory", async () => {
    writtenHow = "agent-reported";
    await openPlace("memory");
    await expect.element(page.getByText("Learned by Writer")).toBeVisible();
  });

  it("asks before a delete, and a no sends nothing", async () => {
    await openPlace("memory");
    await page.getByText("Keep it plain.").click();
    asked.answer = false;
    await page.getByRole("button", { name: "Delete" }).click();
    await expect.poll(() => asked.titles).toEqual(["Delete this memory?"]);
    expect(knowledgeWrites()).toEqual([]);
    asked.answer = true;
    await page.getByRole("button", { name: "Delete" }).click();
    await expect.poll(() => knowledgeWrites()).toEqual(["delete_memory"]);
    expect(asked.titles).toEqual(["Delete this memory?", "Delete this memory?"]);
    expect(sent.find(([, request]) => request.action === "delete_memory")![1]).toMatchObject({
      agentId: WRITER_AGENT,
      memoryId: "m-tone",
      expectedRevision: 3,
    });
  });

  it("opens the review of what the Bot learned over the place", async () => {
    await openPlace("memory");
    await page.getByTestId("bots-next-memory-review").click();
    await expect
      .element(page.getByTestId("bots-next-upkeep-heading"))
      .toHaveTextContent("Writer's memory");
    await expect.element(page.getByText(/^Writer · /)).toBeVisible();
  });

  it("goes back to the chat", async () => {
    await openPlace("memory");
    await page.getByTestId("bots-next-upkeep-place").getByRole("button", { name: "Back" }).click();
    expect(testId("bots-next-upkeep-place")).toBeNull();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
  });
});

describe("the Skills place", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: lists what the Bots offer, with skill upkeep under it, and writes nothing`, async () => {
      await openPlace("skills", width);
      await expect.element(page.getByText("Weekly recap")).toBeVisible();
      await expect.element(page.getByTestId("fake-curator")).toHaveTextContent("host");
      expect(testId("bots-next-skills-footer")!.contains(testId("fake-curator"))).toBe(true);
      expect(knowledgeWrites()).toEqual([]);
    });
  }

  it("offers no edit and no delete on a skill, and reads its words from the host", async () => {
    await openPlace("skills");
    await page.getByText("Weekly recap").click();
    await expect.element(page.getByText("Summarise the week in five lines.")).toBeVisible();
    const place = testId("bots-next-upkeep-place")!.textContent ?? "";
    expect(place).not.toContain("Delete skill");
    expect(place).not.toContain("Edit skill");
    expect(knowledgeWrites()).toEqual([]);
    // Upkeep belongs to the list, not to one skill.
    expect(testId("fake-curator")).toBeNull();
  });

  it("offers no way to write a skill, and words the list as the Bots' own", async () => {
    await openPlace("skills");
    await expect.element(page.getByText("Weekly recap")).toBeVisible();
    const place = testId("bots-next-upkeep-place")!.textContent;
    expect(page.getByRole("button", { name: "New skill" }).query()).toBeNull();
    expect(place).toContain("Your Bots' skills");
    expect(place).not.toContain("Organization");
    await page.getByText("Weekly recap").click();
    await expect
      .element(page.getByText("A skill changes only when a Bot proposes it and you approve it."))
      .toBeVisible();
    expect(testId("bots-next-upkeep-place")!.textContent).not.toContain("admin");
  });

  it("a link to the skill form says a Bot proposes and the person decides, and sends nothing", async () => {
    await openPlace("skills");
    await act(async () => router.push("/skill-form"));
    await expect.element(page.getByTestId("bots-next-skill-changes")).toBeVisible();
    expect(testId("bots-next-upkeep-place")!.textContent).toContain(
      "A Bot's skills change when it proposes one",
    );
    expect(knowledgeWrites()).toEqual([]);
    await page.getByTestId("bots-next-skill-back").click();
    expect(testId("bots-next-skill-changes")).toBeNull();
    await expect.element(page.getByText("Weekly recap")).toBeVisible();
  });

  it("the computer's connections list offers no Vault", async () => {
    await openPlace("skills");
    await act(async () => router.push("/connections"));
    await expect.element(page.getByPlaceholder("Search apps")).toBeVisible();
    expect(testId("bots-next-upkeep-place")!.textContent).not.toContain("Vault");
  });
});
