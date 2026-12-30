// Skills from a Bot's chat: one sheet, the Bot's own skills at the top, and, when the
// computer refuses the conversation, the reason and the Owner's way to give it access. The chat
// header button, the sheet, the panel and the list are the real ones; the computer is a stand-in.
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import {
  BotKnowledgeResultSchema,
  type BotKnowledgeRequest,
  type BotKnowledgeResult,
} from "@getpaseo/protocol/bot-knowledge";
import type { Theme } from "@/styles/theme";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import { ChatHeaderTools } from "./chat-tools";

const appearance = vi.hoisted(() => ({ mode: "dark" as "light" | "dark" }));

/** What the stand-in computer holds, and what was asked of it. */
const world = vi.hoisted(() => ({
  data: null as unknown,
  /** Spaces the conversation was given; none until the Owner gives one. */
  bound: [] as string[],
  skills: true,
  offline: false,
  granted: [] as string[],
  confirms: [] as { title: string; message: string }[],
  changes: [] as BotKnowledgeRequest[],
  /** Rule suggestions waiting on the Bot's computer. */
  waitingRules: [] as unknown[],
}));

vi.mock("../knowledge/corrections-host", () => {
  const port = {
    serverIds: ["host"],
    request: async () => ({
      enabled: true,
      problem: null,
      suggestions: world.waitingRules,
      rules: [],
    }),
  };
  return { useBotCorrectionsPort: () => port };
});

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
      String(values?.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
        String(values?.[name] ?? ""),
      ),
    i18n: { language: "en" },
  };
  return { useTranslation: () => translation, initReactI18next: { type: "3rdParty", init() {} } };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHosts: () => [],
}));
vi.mock("@/features/host-presence/update-notices", () => ({ useHostOutdatedFor: () => false }));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../connections/host-ports", () => ({ stageIntoUnsentMessage: () => async () => {} }));
vi.mock("../knowledge-reviews", () => ({
  useBotsKnowledgeReviews: () => ({
    reviewProjectMemory: async () => {},
    prepareNewSkill: async () => {},
    sheets: null,
  }),
}));
vi.mock("../project-room/room-transcript", () => ({ BotsRoomTranscriptPanel: () => null }));
vi.mock("../project-room/transcript-access", () => ({
  useRoomSharedAvailable: () => false,
  useRoomTranscriptAvailable: () => false,
  tx: () => "",
}));
vi.mock("../device-store", () => ({
  dotsRepository: {
    getSnapshot: () => ({ data: world.data, status: "saved" }),
    flush: async () => {},
    change: () => true,
  },
}));

const DIGEST = "a".repeat(64);
const origin = {
  agentId: "agent",
  dotId: "dot",
  bindingRevision: 1,
  pageBindingRevision: 1,
  enrollmentId: "enrollment",
  createdAt: 1,
  method: "agent-reported" as const,
};

async function answer(_serverId: string, request: BotKnowledgeRequest) {
  if (world.offline) throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
  if (!world.bound.length) throw new Error("BOT_KNOWLEDGE_DENIED");
  if (request.action === "set_skill_grant" || request.action === "decide_proposal") {
    world.changes.push(request);
    return BotKnowledgeResultSchema.parse({ type: "skill-grants", skills: [] });
  }
  if (request.action === "list_skill_grants")
    return BotKnowledgeResultSchema.parse({
      type: "skill-grants",
      skills: world.skills
        ? [
            { id: "release-notes", name: "Release notes", enabled: true },
            { id: "cover-letter", name: "Cover letter", enabled: true, triggers: ["apply"] },
            { id: "old-style", name: "House style", enabled: true, needsReview: true },
            { id: "unused", name: "Not switched on", enabled: false },
          ]
        : [],
    });
  return BotKnowledgeResultSchema.parse({
    type: "snapshot",
    snapshot: {
      generation: 0,
      binding: {
        agentId: "agent",
        dotId: "dot",
        revision: 1,
        pageBindingRevision: 1,
        policy: { research: false, memory: false, learning: false, skillDelivery: false },
        enrollment: {
          id: "enrollment",
          enabled: false,
          createdAt: 1,
          epoch: "epoch",
          sequence: 0,
        },
      },
      latestCapture: null,
      archive: [],
      memories: [],
      proposals: world.skills
        ? [
            {
              id: "waiting",
              requestId: "second",
              digest: DIGEST,
              kind: "skill",
              title: "Meeting notes",
              content: "Summarize the meeting.",
              captureIds: ["capture"],
              origin,
              decision: "pending",
              decidedAt: null,
              memoryId: null,
              appliedSkill: null,
            },
            {
              id: "proposal",
              requestId: "request",
              digest: DIGEST,
              kind: "skill",
              title: "Follow-up email",
              content: "Write a short follow-up.",
              captureIds: ["capture"],
              origin,
              decision: "approved",
              decidedAt: 2,
              memoryId: null,
              appliedSkill: null,
            },
          ]
        : [],
    },
  }) as BotKnowledgeResult;
}

vi.mock("../knowledge/host-ports", () => ({
  useKnowledgeHost: () => ({
    ports: PORTS,
    learningSheet: null,
  }),
}));
const PORTS = {
  computerName: () => "Studio PC",
  request: answer,
  supports: () => true,
  createId: () => "id",
  confirm: async (input: { title: string; message: string }) => {
    world.confirms.push(input);
    return true;
  },
  learning: {
    supports: () => true,
    request: async () => ({
      type: "status" as const,
      configuration: {
        dotId: "dot",
        revision: 0,
        learningAgentId: null,
        model: null,
        scheduleId: null,
      },
      schedule: null,
      skills: world.skills
        ? [
            {
              id: "published",
              dotId: "dot",
              proposalId: "earlier",
              proposalDigest: DIGEST,
              name: "Interview preparation",
              content: "Prepare.",
              digest: DIGEST,
              publishedAt: 1,
              withdrawn: false,
            },
          ]
        : [],
    }),
  },
};
vi.mock("../host-pages", () => ({
  requestBotsPages: async () => ({
    type: "bindings",
    bindings: world.bound.length
      ? [
          {
            agentId: "agent",
            dotId: "dot",
            spaceIds: world.bound,
            defaultSpaceId: null,
            mode: "write",
            revision: 1,
          },
        ]
      : [],
  }),
}));
vi.mock("./bot-removal", () => ({
  framePageActions: () => ({
    setSpaceAccess: async (bot: Dot, spaceId: string) => {
      world.granted.push(`bot:${bot.id}:${spaceId}`);
      const data = world.data as DotsData;
      world.data = {
        ...data,
        dots: [{ ...data.dots[0]!, authorizedSpaceIds: [spaceId] }],
      };
    },
    grantChatPages: async (chat: DotChat, bot: Dot, mode: string) => {
      world.granted.push(`chat:${chat.agentId}:${mode}`);
      world.bound = [...(bot.authorizedSpaceIds ?? [])];
    },
  }),
}));

const bot = { id: "dot", name: "Writer", instructions: "", spaceId: null } as Dot;
const chat = {
  draftId: "draft",
  dotId: "dot",
  pageId: null,
  title: "Job search",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
} as DotChat;

function device(): DotsData {
  return {
    ...emptyDotsData(),
    dots: [bot],
    chats: [chat],
    spaces: [
      {
        id: "projects",
        name: "Projects",
        description: "",
        hostBinding: { serverId: "host", spaceId: "projects" },
      } as DotsData["spaces"][number],
    ],
  };
}

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  world.data = device();
  world.bound = ["projects"];
  world.skills = true;
  world.offline = false;
  world.granted = [];
  world.confirms = [];
  world.changes = [];
  world.waitingRules = [];
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function open(width = 1440) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, width < 600 ? 1500 : 1100);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <BottomSheetModalProvider>
          <ChatHeaderTools
            data={world.data as DotsData}
            dot={bot}
            chat={chat}
            startChat={() => {}}
          />
        </BottomSheetModalProvider>
      </QueryClientProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  await page.getByTestId("bot-learn-skill").click();
  await expect.element(page.getByText("Writer · Skills")).toBeVisible();
}

const skillNames = () =>
  [...document.querySelectorAll('[data-testid="bot-skill"]')].map(
    (row) => row.firstElementChild?.firstElementChild?.textContent,
  );

async function capture(name: string) {
  await page.screenshot({
    path: `../../../../../../../../output/029-bot-skills/${name}.png`,
    element: document.body,
  });
}

describe("Skills from a Bot's chat", () => {
  it("opens one sheet, not a second empty one behind it", async () => {
    await open();
    await expect.element(page.getByTestId("bot-skills")).toBeVisible();
    const titles = [...document.querySelectorAll("*")].filter(
      (node) => !node.children.length && node.textContent?.includes("Writer · Skills"),
    );
    expect(titles.map((node) => node.textContent)).toEqual(["Writer · Skills"]);
  });

  it("counts waiting rules on the header button, and nothing when none wait", async () => {
    await open();
    const button = page.getByTestId("bot-learn-skill");
    expect(button.element().textContent).toBe("");
    await cleanup?.();
    world.waitingRules = [{ id: "s1", rule: "Be brief.", evidence: [] }];
    await open();
    await expect.poll(() => button.element().textContent).toBe("1");
  });

  it("lists the skills the Bot has and uses, without picking a conversation", async () => {
    await open();
    await expect
      .poll(skillNames)
      .toEqual([
        "Meeting notes",
        "Cover letter",
        "House style",
        "Interview preparation",
        "Release notes",
        "Follow-up email",
      ]);
    const list = page.getByTestId("bot-skills");
    await expect.element(list).toHaveTextContent("first message has: apply");
    await expect.element(list).toHaveTextContent("Changed since you turned it on");
    await expect.element(list).toHaveTextContent("Approved, not in use yet");
    await expect.element(list).not.toHaveTextContent("Not switched on");
    await capture("skills-list-desktop");
  });

  it("fits a phone", async () => {
    await open(390);
    await expect.poll(skillNames).toHaveLength(6);
    await capture("skills-list-phone");
  });

  it("says so when the Bot has no skills", async () => {
    world.skills = false;
    await open();
    const empty = page.getByTestId("bot-skills-empty");
    await expect.element(empty).toHaveTextContent("No skills yet");
    await expect.element(empty).toHaveTextContent("Add an installed skill");
    await capture("skills-empty-desktop");
  });

  it("does not call an unread list empty", async () => {
    world.offline = true;
    await open();
    await expect
      .element(page.getByTestId("bot-skills-unread"))
      .toHaveTextContent("Could not read skills on Studio PC");
    expect(page.getByTestId("bot-skills-empty").query()).toBeNull();
    expect(page.getByTestId("bot-space-access").query()).toBeNull();
  });

  it("gives a Bot with no Space one, only after the Owner's yes, and then reads its skills", async () => {
    world.bound = [];
    await open();
    const notice = page.getByTestId("bot-space-access");
    await expect.element(notice).toHaveTextContent("Writer has no Space");
    // One message about it, not a second one saying there are no skills.
    expect(page.getByTestId("bot-skills-empty").query()).toBeNull();
    // Nothing is granted by looking.
    expect(world.granted).toEqual([]);
    await capture("no-space-desktop");
    await page.getByTestId("bot-space-select").click();
    await page.getByText("Projects", { exact: true }).click();
    await expect.poll(skillNames).toHaveLength(6);
    expect(world.confirms.map((input) => input.title)).toEqual(["Give Writer access?"]);
    expect(world.confirms[0]?.message).toContain("read and write pages in Projects");
    expect(world.granted).toEqual(["bot:dot:projects", "chat:agent:write"]);
    await expect.poll(() => page.getByTestId("bot-space-access").query()).toBeNull();
  });

  it("adds, removes and approves a skill from its own buttons", async () => {
    await open();
    await expect.poll(skillNames).toHaveLength(6);
    await page.getByRole("button", { name: "Approve: Meeting notes" }).click();
    await page.getByRole("button", { name: "Remove: Release notes" }).click();
    await page.getByTestId("bot-skill-add").click();
    await page.getByRole("button", { name: "Add skill: Not switched on" }).click();
    await expect.poll(() => world.changes).toHaveLength(3);
    expect(world.changes).toMatchObject([
      { action: "decide_proposal", proposalId: "waiting", decision: "approve" },
      { action: "set_skill_grant", skillId: "release-notes", enabled: false },
      { action: "set_skill_grant", skillId: "unused", enabled: true },
    ]);
    expect(world.confirms.map((input) => input.title)).toEqual([
      "Approve skill draft?",
      "Remove Release notes?",
      "Add Not switched on?",
    ]);
  });

  it("gives only the conversation access when the Bot already has the Space", async () => {
    world.bound = [];
    world.data = {
      ...device(),
      dots: [{ ...bot, authorizedSpaceIds: ["projects"] }],
    };
    await open();
    const notice = page.getByTestId("bot-space-access");
    await expect.element(notice).toHaveTextContent("This conversation has no Space access");
    await notice.getByRole("button", { name: "Give this conversation access" }).click();
    await expect.poll(skillNames).toHaveLength(6);
    expect(world.granted).toEqual(["chat:agent:write"]);
  });
});
