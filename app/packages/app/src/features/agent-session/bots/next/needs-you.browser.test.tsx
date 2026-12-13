// Needs you in the new layout: the shared screen of what the person's Bots asked, answered in
// place. Each answer is sent only by the person's own press, once, and only as an answer the host
// offered; a question is answered only when the host still lists it as a question, so a tool's
// permission can never be allowed from here.
import React, { act } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRoot } from "react-dom/client";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import * as answers from "../seams/bindings/approvals";
import { bindSeamHost, type SeamClient, type SeamQuestion } from "../seams/host";
import { PERSON_PRESS_REQUIRED, takePersonPress } from "../seams/person";
import {
  getDeviceCheckInDismissals,
  resetDeviceCheckInDismissalsForTests,
} from "../check-ins/dismissals";
import { dotsRepository } from "../device-store";
import { setKeyStoreForTests } from "../seams/storage";
import { BotsFrame } from "./frame";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));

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
// Each face says which pet it draws: the Bot's chosen one, or the automatic pick.
vi.mock("../mascot", async () => {
  const { useMascotChoice } = await import("../mascot-choice");
  return {
    DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
      React.createElement("div", {
        "data-testid": `pet-${identity}`,
        "data-pet": useMascotChoice(identity) ?? "automatic",
        style: { width: size },
      }),
  };
});
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../bot-look-picker", () => ({ BotLookPicker: () => null }));
// The composer itself is proved by its own files; here only Home's hand-off of its text matters.
vi.mock("../start-composer", () => ({
  BotsStartComposer: (props: { dot: { name: string }; textRequest?: { text: string } }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-start-composer" },
      props.dot.name,
      props.textRequest
        ? React.createElement(
            "span",
            { "data-testid": "fake-text-request" },
            props.textRequest.text,
          )
        : null,
    ),
}));
vi.mock("../conversation-panel", () => ({ BotsConversationPanel: () => null }));

const staging = vi.hoisted(() => ({
  calls: [] as unknown[],
  result: "staged" as "staged" | "already-staged",
}));
vi.mock("../check-ins/work-on-it", () => ({
  stageWorkOnIt: async (input: unknown) => {
    staging.calls.push(input);
    return staging.result;
  },
}));

const WRITER_AGENT = "11111111-1111-4111-8111-111111111111";
const SCOUT_AGENT = "22222222-2222-4222-8222-222222222222";
const STORE_INPUT = { questions: [{ header: "Store", question: "Which store?" }] };

interface Row {
  id: string;
  kind: "grant_computer" | "grant_space";
  targetBotId: string;
  summary: string;
  createdAt: number;
  expiresAt: number;
  answers?: ("once" | "conversation" | "always")[];
}

let approvals: Row[] = [];
let questions: SeamQuestion[] = [];
/** The request as the host itself holds it, read again before a question is answered. */
let pendingKind: "question" | "tool" = "question";
let sent: unknown[][] = [];
/** What the host recorded for the check-ins on the Bots' chats: the output of each one's newest run. */
/** What the host says when it is asked to decide: null answers, a code refuses. */
let decideRefusal: string | null = null;
let checkInRuns: Record<string, string> = {};
let cleanup: (() => Promise<void>) | null = null;

/** What reached the host that answers or decides something. */
function answered() {
  return sent.filter(
    ([method, request]) =>
      method === "respondToPermission" ||
      (method === "botOwnerApprovals" && (request as { action: string }).action !== "list"),
  );
}

beforeEach(() => {
  // No press carries over from another case.
  takePersonPress();
  sent = [];
  checkInRuns = {};
  decideRefusal = null;
  staging.calls = [];
  staging.result = "staged";
  resetDeviceCheckInDismissalsForTests();
  pendingKind = "question";
  approvals = [
    {
      id: "a1",
      kind: "grant_computer",
      targetBotId: "writer",
      summary: "Use the browser on example.com",
      createdAt: 5_000,
      expiresAt: 9_000_000_000_000,
    },
  ];
  questions = [];
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage", "workspace.write"],
      features: { botOwnerApprovals: true },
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
        chats: [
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
        ],
      },
    }),
    scheduleList: async () => ({
      error: null,
      schedules: Object.keys(checkInRuns).map((agentId) => ({
        id: `s-${agentId}`,
        name: `Check-in: Weekly brief ${agentId === WRITER_AGENT ? "" : "prices"}`.trim(),
        prompt: "p",
        cadence: { type: "every", everyMs: 3_600_000 },
        target: { type: "agent", agentId },
        status: "active",
        createdAt: "2026-11-22T08:00:00.000Z",
        updatedAt: "2026-11-22T08:00:00.000Z",
        nextRunAt: null,
        lastRunAt: null,
      })),
    }),
    scheduleInspect: async ({ id }: { id: string }) => {
      const agentId = id.slice(2);
      return {
        error: null,
        schedule: {
          id,
          runs: [
            {
              id: "r1",
              scheduledFor: "2026-11-22T09:00:00.000Z",
              startedAt: "2026-11-22T09:00:00.000Z",
              endedAt: "2026-11-22T09:00:30.000Z",
              status: "succeeded",
              agentId,
              output: checkInRuns[agentId] ?? "",
              error: null,
            },
          ],
        },
      };
    },
    botOwnerApprovals: async (request: { action: string; approvalId?: string }) => {
      sent.push(["botOwnerApprovals", request]);
      if (request.action === "decide") {
        if (decideRefusal) throw new Error(decideRefusal);
        approvals = approvals.filter((row) => row.id !== request.approvalId);
        return { approvals: [], outcome: "approved" };
      }
      return { approvals, outcome: null };
    },
    fetchAgent: async ({ agentId }: { agentId: string }) => ({
      agent: {
        id: agentId,
        workspaceId: "w",
        archivedAt: null,
        pendingPermissions: questions
          .filter((question) => question.agentId === agentId)
          .map((question) => ({ id: question.id, kind: pendingKind, input: STORE_INPUT })),
      },
    }),
    respondToPermission: async (...args: unknown[]) => {
      sent.push(["respondToPermission", ...args]);
      questions = [];
    },
  };
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    questions: () => questions,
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

const NOTHING = () => undefined;

function device(): DotsData {
  return {
    ...emptyDotsData(),
    dots: [
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
      { id: "scout", name: "Scout", instructions: "", spaceId: null, mascot: "creature-penguin" },
    ],
    chats: [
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
    ],
  };
}

/**
 * Mounts the layout opened at Needs you, as a notification's link opens it: nothing is pressed. A
 * link carries a request id, or any params a crafted link could carry.
 */
async function mountAtNeedsYou(
  width = 1440,
  link?: string | Record<string, string>,
  options: { loading?: boolean; data?: DotsData } = {},
) {
  const params = typeof link === "string" ? { requestId: link } : (link ?? {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = "light";
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  sharedNavigation.reset({ view: "approvals", params });
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const data = options.data ?? device();
  const render = (loading: boolean) =>
    act(async () =>
      root.render(
        <CommandCenterProvider>
          <QueryClientProvider client={client}>
            <ReducedMotionConfig mode={ReduceMotion.Always} />
            <BottomSheetModalProvider>
              <SharedScreenTheme>
                <BotsFrame
                  data={data}
                  hostId="host"
                  loading={loading}
                  linkedBotId={null}
                  openInCurrent={NOTHING}
                />
              </SharedScreenTheme>
            </BottomSheetModalProvider>
          </QueryClientProvider>
        </CommandCenterProvider>,
      ),
    );
  await render(options.loading ?? false);
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  /** The host's first list of agents arrives. */
  return { listsRead: () => render(false) };
}

/** The pet each face inside `testId` draws, by Bot. */
function petsIn(testId: string): Record<string, string | null> {
  const place = document.querySelector(`[data-testid="${testId}"]`);
  return Object.fromEntries(
    [...(place?.querySelectorAll<HTMLElement>('[data-testid^="pet-"]') ?? [])].map((node) => [
      node.dataset.testid!.slice("pet-".length),
      node.dataset.pet ?? null,
    ]),
  );
}

/** The text of each row Needs you draws ringed, as the row a notification opened is. */
function ringed(): string[] {
  const needsYou = document.querySelector('[data-testid="bots-next-needs-you"]');
  return [...(needsYou?.querySelectorAll<HTMLElement>("div") ?? [])]
    .filter((node) => getComputedStyle(node).borderTopWidth === "2px")
    .map((node) => node.textContent ?? "");
}

/** Whether the person's focus sits on a control inside Needs you. */
function focusInNeedsYou(): boolean {
  const needsYou = document.querySelector('[data-testid="bots-next-needs-you"]');
  return Boolean(
    needsYou &&
    document.activeElement !== document.body &&
    needsYou.contains(document.activeElement),
  );
}

function buttonsNamed(name: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="button"]')].filter(
    (node) => node.getAttribute("aria-label") === name || node.textContent?.trim() === name,
  );
}

describe("Needs you in the new layout", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: lists what waits with only the answers the host offered`, async () => {
      approvals.push({
        id: "a2",
        kind: "grant_space",
        targetBotId: "scout",
        summary: "Read the Launch Space",
        createdAt: 6_000,
        expiresAt: 9_000_000_000_000,
        answers: ["once", "conversation", "always"],
      });
      questions = [
        {
          id: "q1",
          agentId: SCOUT_AGENT,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
        },
      ];
      await mountAtNeedsYou(width);
      await expect.element(page.getByText("Approvals and questions")).toBeVisible();
      await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
      await expect.element(page.getByText("Read the Launch Space")).toBeVisible();
      await expect.element(page.getByText("Which store?")).toBeVisible();
      // The writer's approval listed no standing answers; the scout's listed both.
      expect(buttonsNamed("Allow once")).toHaveLength(2);
      expect(buttonsNamed("Deny")).toHaveLength(2);
      // The two that keep a standing rule wait under More choices, on the scout's approval only.
      expect(buttonsNamed("More choices")).toHaveLength(1);
      expect(buttonsNamed("Allow for this conversation")).toHaveLength(0);
      expect(buttonsNamed("Always allow here")).toHaveLength(0);
      buttonsNamed("More choices")[0]!.click();
      await expect.poll(() => buttonsNamed("Allow for this conversation")).toHaveLength(1);
      expect(buttonsNamed("Always allow here")).toHaveLength(1);
      expect(buttonsNamed("I did it myself")).toHaveLength(0);
      expect(answered()).toEqual([]);
    });
  }

  it("rings the request a notification opened, on Home", async () => {
    approvals.push({
      id: "a2",
      kind: "grant_space",
      targetBotId: "scout",
      summary: "Read the Launch Space",
      createdAt: 6_000,
      expiresAt: 9_000_000_000_000,
    });
    await mountAtNeedsYou(1440, "owner:a1");
    await expect.element(page.getByTestId("bots-next-home")).toBeVisible();
    await expect.element(page.getByTestId("bots-next-needs-you")).toBeVisible();
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    await expect.element(page.getByText("Read the Launch Space")).toBeVisible();
    // Only the request the link named is ringed; the ring moves nothing and answers nothing.
    expect(ringed()).toHaveLength(1);
    expect(ringed()[0]).toContain("Use the browser on example.com");
    expect(ringed()[0]).not.toContain("Read the Launch Space");
    expect(focusInNeedsYou()).toBe(false);
    // A waiting Bot opens beside its chat; Home at the column's foot comes back to Needs you.
    await page.getByTestId("bots-next-home-waiting-writer").click();
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(document.querySelector('[data-testid="bots-next-home"]')).toBeNull();
    await page.getByTestId("bot-board-overview").click();
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    await page.getByRole("button", { name: "Back to chat" }).click();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    expect(answered()).toEqual([]);
  });

  it("Home lists the Bots that wait, most first, from what Needs you reads, answering nothing", async () => {
    approvals.push({
      id: "a2",
      kind: "grant_space",
      targetBotId: "scout",
      summary: "Read the Launch Space",
      createdAt: 6_000,
      expiresAt: 9_000_000_000_000,
    });
    questions = [
      {
        id: "q1",
        agentId: SCOUT_AGENT,
        question: "Which store?",
        createdAt: 7_000,
        answerKey: "Store",
      },
    ];
    await mountAtNeedsYou(1440);
    await expect.element(page.getByTestId("bots-next-home-waiting")).toBeVisible();
    await expect.element(page.getByText("Which store?")).toBeVisible();
    const waiting = [
      ...document.querySelectorAll<HTMLElement>('[data-testid^="bots-next-home-waiting-"]'),
    ];
    expect(waiting.map((node) => node.textContent?.trim())).toEqual(["Scout · 2", "Writer · 1"]);
    expect(waiting[0]!.getAttribute("aria-label")).toBe("Open Scout, 2 waiting for you");
    // The heading's count is the Needs you tab's badge count.
    await expect.element(page.getByTestId("bot-board-overview")).toHaveTextContent("3 need you");
    // Home's message box answers nothing either: it opens a chat, it does not send.
    await page.getByTestId("bot-home-input").fill("@Scout Try the corner store");
    await page.getByTestId("bot-home-continue").click();
    // The message is in Scout's composer, unsent, and nothing was answered.
    await expect
      .element(page.getByTestId("fake-text-request"))
      .toHaveTextContent("Try the corner store");
    expect(answered()).toEqual([]);
  });

  it("a press answers once, as the answer pressed, and spends the press", async () => {
    approvals.push({
      id: "a2",
      kind: "grant_space",
      targetBotId: "scout",
      summary: "Read the Launch Space",
      createdAt: 6_000,
      expiresAt: 9_000_000_000_000,
      answers: ["once", "conversation", "always"],
    });
    await mountAtNeedsYou();
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    await page.getByRole("button", { name: "Allow once" }).first().click();
    await expect.poll(answered).toHaveLength(1);
    expect(answered()).toEqual([
      ["botOwnerApprovals", { action: "decide", approvalId: "a1", decision: "approve" }],
    ]);
    await expect.poll(() => page.getByText("Use the browser on example.com").query()).toBeNull();
    // The press is spent: an answer sent after it, as an effect would send one, is refused.
    await expect(
      answers.decideApproval("", "me", "owner:a2", { decision: "allow_always" }),
    ).rejects.toMatchObject({ code: PERSON_PRESS_REQUIRED });
    expect(answered()).toHaveLength(1);
  });

  it("no press means no answer: not on opening, not from code, not from a scripted click", async () => {
    questions = [
      {
        id: "q1",
        agentId: SCOUT_AGENT,
        question: "Which store?",
        createdAt: 7_000,
        answerKey: "Store",
      },
    ];
    await mountAtNeedsYou(1440, "owner:a1");
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    await expect.element(page.getByText("Which store?")).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(answered()).toEqual([]);
    await expect(
      answers.decideApproval("", "me", "owner:a1", { decision: "allow_once" }),
    ).rejects.toMatchObject({ code: PERSON_PRESS_REQUIRED });
    await expect(
      answers.respondToQuestion("", "me", "q1", { response: "Corner shop" }),
    ).rejects.toMatchObject({ code: PERSON_PRESS_REQUIRED });
    await expect(answers.dismissQuestion("", "me", "q1")).rejects.toMatchObject({
      code: PERSON_PRESS_REQUIRED,
    });
    const allow = buttonsNamed("Allow once")[0]!;
    await act(async () => {
      allow.click();
      allow.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      allow.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      allow.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(answered()).toEqual([]);
  });

  it("sends a typed answer to a question the host still lists as a question", async () => {
    questions = [
      {
        id: "q1",
        agentId: SCOUT_AGENT,
        question: "Which store?",
        createdAt: 7_000,
        answerKey: "Store",
      },
    ];
    await mountAtNeedsYou();
    await page.getByRole("textbox", { name: "Your answer" }).fill("Corner shop");
    await page.getByRole("button", { name: "Send answer" }).click();
    await expect.poll(answered).toHaveLength(1);
    expect(answered()).toEqual([
      [
        "respondToPermission",
        SCOUT_AGENT,
        "q1",
        { behavior: "allow", updatedInput: { ...STORE_INPUT, answers: { Store: "Corner shop" } } },
        { answeredBy: "person" },
      ],
    ]);
  });

  for (const [name, link] of [
    ["an unknown request", { requestId: "owner:zzz" }],
    // Another computer's approval: this host never listed it.
    ["another computer's request", { requestId: "owner:other-host-a1" }],
    ["a crafted answer", { requestId: "q1", decision: "allow_always", response: "Corner shop" }],
  ] as const) {
    it(`a link to ${name} rings nothing else, answers nothing and moves no focus`, async () => {
      questions = [
        {
          id: "q1",
          agentId: SCOUT_AGENT,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
        },
      ];
      await mountAtNeedsYou(1440, link);
      await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
      await expect.element(page.getByText("Which store?")).toBeVisible();
      await new Promise((resolve) => setTimeout(resolve, 500));
      // Only a row this host listed under the link's id is ringed, and nothing else.
      const rings = ringed();
      expect(rings).toHaveLength(link.requestId === "q1" ? 1 : 0);
      expect(rings.filter((text) => !text.includes("Which store?"))).toEqual([]);
      expect(focusInNeedsYou()).toBe(false);
      expect(page.getByRole("textbox", { name: "Your answer" }).element()).toHaveValue("");
      expect(answered()).toEqual([]);
    });
  }

  it("a press on another control can't answer later: it ends with its own event", async () => {
    await mountAtNeedsYou(1440);
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    // Pin a Bot from its menu, then open another one: presses that answer nothing.
    await page.getByRole("button", { name: "More actions for Scout" }).click();
    await page.getByTestId("bot-roster-pin-scout").click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(
      answers.decideApproval("", "me", "owner:a1", { decision: "allow_once" }),
    ).rejects.toMatchObject({ code: PERSON_PRESS_REQUIRED });
    await page.getByTestId("bot-board-bot-writer").click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(
      answers.decideApproval("", "me", "owner:a1", { decision: "allow_once" }),
    ).rejects.toMatchObject({ code: PERSON_PRESS_REQUIRED });
    expect(answered()).toEqual([]);
  });

  it("a question answered in its chat has no answer box here, and still counts", async () => {
    questions = [{ id: "q3", agentId: SCOUT_AGENT, question: "Pick a colour", createdAt: 7_000 }];
    await mountAtNeedsYou(1440);
    await expect.element(page.getByText("Pick a colour")).toBeVisible();
    await expect.element(page.getByText("Answer this in its chat.")).toBeVisible();
    expect(page.getByRole("textbox", { name: "Your answer" }).query()).toBeNull();
    expect(buttonsNamed("Send answer")).toHaveLength(0);
    await expect.element(page.getByTestId("bot-board-overview")).toHaveTextContent("2 need you");
    const waiting = [
      ...document.querySelectorAll<HTMLElement>('[data-testid^="bots-next-home-waiting-"]'),
    ];
    expect(waiting.map((node) => node.textContent?.trim())).toEqual(["Writer · 1", "Scout · 1"]);
    // Its row opens the Bot whose chat asked.
    await page.getByRole("button", { name: "Open Scout", exact: true }).click();
    await expect.element(page.getByRole("heading", { name: "Scout" })).toBeVisible();
    expect(answered()).toEqual([]);
  });

  it("with only questions answered in chat, Needs you does not say nothing needs you", async () => {
    approvals = [];
    questions = [{ id: "q3", agentId: SCOUT_AGENT, question: "Pick a colour", createdAt: 7_000 }];
    await mountAtNeedsYou(1440);
    await expect.element(page.getByText("Pick a colour")).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(page.getByText("Nothing needs you").query()).toBeNull();
  });

  it("draws no Allow once for an approval the host gave no Allow once", async () => {
    approvals.push({
      id: "a4",
      kind: "grant_space",
      targetBotId: "scout",
      summary: "Always read the Launch Space",
      createdAt: 6_000,
      expiresAt: 9_000_000_000_000,
      answers: ["always"],
    });
    await mountAtNeedsYou(1440);
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    await expect.element(page.getByText("Always read the Launch Space")).toBeVisible();
    // Only the writer's approval has answer buttons; the scout's is answered in its chat.
    expect(buttonsNamed("Allow once")).toHaveLength(1);
    expect(buttonsNamed("Deny")).toHaveLength(1);
    expect(buttonsNamed("Always allow here")).toHaveLength(0);
    await expect.element(page.getByTestId("bot-board-overview")).toHaveTextContent("2 need you");
    expect(answered()).toEqual([]);
  });

  it("never answers a tool permission as a question, even when it is listed as one", async () => {
    // The listing says question, the host's own request says tool: the host is believed.
    pendingKind = "tool";
    questions = [
      {
        id: "q1",
        agentId: SCOUT_AGENT,
        question: "Which store?",
        createdAt: 7_000,
        answerKey: "Store",
      },
    ];
    await mountAtNeedsYou();
    await page.getByRole("textbox", { name: "Your answer" }).fill("Corner shop");
    await page.getByRole("button", { name: "Send answer" }).click();
    await expect
      .element(page.getByText("This is not a question. Answer it in its chat."))
      .toBeVisible();
    expect(answered()).toEqual([]);
  });

  it("shows a computer approval the host names by its agent under the Bot that asked", async () => {
    // Hosts send the agent a computer change is for as its target, not the Bot.
    approvals = [
      {
        id: "a5",
        kind: "grant_computer",
        targetBotId: SCOUT_AGENT,
        summary: "Loosen computer rules for this Bot",
        createdAt: 6_000,
        expiresAt: 9_000_000_000_000,
      },
    ];
    await mountAtNeedsYou(1440);
    await expect.element(page.getByText("Loosen computer rules for this Bot")).toBeVisible();
    await expect.element(page.getByText(/^Scout wants to /)).toBeVisible();
    expect(page.getByText(/^Your Bot wants to /).query()).toBeNull();
    // The row draws Scout's face, Home lists Scout as waiting and Scout's tile waits too.
    expect(Object.keys(petsIn("bots-next-needs-you"))).toEqual(["scout"]);
    const waiting = [
      ...document.querySelectorAll<HTMLElement>('[data-testid^="bots-next-home-waiting-"]'),
    ];
    expect(waiting.map((node) => node.textContent?.trim())).toEqual(["Scout · 1"]);
    await expect.element(page.getByTestId("bot-board-dot-scout")).toBeVisible();
    expect(page.getByTestId("bot-board-dot-writer").query()).toBeNull();
    expect(answered()).toEqual([]);
  });

  it("draws each Bot's chosen pet in its tile, its Home chip and its approval row", async () => {
    approvals.push({
      id: "a2",
      kind: "grant_space",
      targetBotId: "scout",
      summary: "Read the Launch Space",
      createdAt: 6_000,
      expiresAt: 9_000_000_000_000,
    });
    await mountAtNeedsYou(1440);
    await expect.element(page.getByText("Read the Launch Space")).toBeVisible();
    await expect.element(page.getByTestId("bots-next-home-waiting-scout")).toBeVisible();
    // Scout chose the penguin; Writer chose nothing, so it keeps the automatic pick.
    await expect
      .poll(() => petsIn("bots-next-column"))
      .toEqual({ writer: "automatic", scout: "creature-penguin" });
    expect(petsIn("bots-next-home-waiting-scout")).toEqual({ scout: "creature-penguin" });
    expect(petsIn("bots-next-needs-you")).toEqual({
      writer: "automatic",
      scout: "creature-penguin",
    });
  });

  for (const width of [1440, 390]) {
    it(`${width}px: says it is loading until the host's first list arrives`, async () => {
      questions = [
        {
          id: "q1",
          agentId: SCOUT_AGENT,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
        },
      ];
      const mounted = await mountAtNeedsYou(width, undefined, { loading: true });
      await expect.element(page.getByTestId("bots-next-needs-you-loading")).toBeVisible();
      await new Promise((resolve) => setTimeout(resolve, 300));
      // Nothing claims that nothing waits, nor counts what waits, before the host has said.
      expect(page.getByText("Nothing needs you").query()).toBeNull();
      expect(buttonsNamed("Allow once")).toHaveLength(0);
      expect(page.getByText("Which store?").query()).toBeNull();
      if (width === 390) {
        expect(page.getByRole("tab", { name: /waiting for you/ }).query()).toBeNull();
      } else {
        // The count beside "Messages" shows only once something is known to wait.
        await expect
          .element(page.getByTestId("bot-board-overview"))
          .not.toHaveTextContent("need you");
        expect(page.getByTestId("bots-next-home-waiting").query()).toBeNull();
        // No Bot reads as ready, working or waiting yet.
        await expect.element(page.getByText("Loading…").first()).toBeVisible();
        expect(document.querySelector('[data-testid^="bot-board-dot-"]')).toBeNull();
      }
      await mounted.listsRead();
      await expect.element(page.getByText("Which store?")).toBeVisible();
      await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
      expect(page.getByTestId("bots-next-needs-you-loading").query()).toBeNull();
      if (width === 390) {
        await expect
          .element(page.getByRole("tab", { name: "Needs you, 2 waiting for you" }))
          .toBeVisible();
      } else {
        await expect
          .element(page.getByTestId("bot-board-overview"))
          .toHaveTextContent("2 need you");
      }
      expect(answered()).toEqual([]);
    });
  }
});

describe("Needs you: the four answers", () => {
  const scoutApproval = () => ({
    id: "a2",
    kind: "grant_space" as const,
    targetBotId: "scout",
    summary: "Read the Launch Space",
    createdAt: 6_000,
    expiresAt: 9_000_000_000_000,
    answers: ["once", "conversation", "always"] as ("once" | "conversation" | "always")[],
  });

  for (const width of [1440, 390]) {
    it(`${width}px: Allow once and Deny lead, the two standing answers open under More choices and say what they keep`, async () => {
      approvals = [scoutApproval()];
      await mountAtNeedsYou(width);
      await expect.element(page.getByText("Read the Launch Space")).toBeVisible();
      expect(buttonsNamed("Allow once")).toHaveLength(1);
      expect(buttonsNamed("Deny")).toHaveLength(1);
      expect(buttonsNamed("Allow for this conversation")).toHaveLength(0);
      expect(buttonsNamed("Always allow here")).toHaveLength(0);
      const more = buttonsNamed("More choices")[0]!;
      expect(more.getAttribute("aria-expanded")).toBe("false");
      more.click();
      await expect.element(page.getByText("Always allow here")).toBeVisible();
      expect(buttonsNamed("More choices")[0]!.getAttribute("aria-expanded")).toBe("true");
      await expect
        .element(page.getByText("The Bot does it now, and here without asking from now on."))
        .toBeVisible();
      expect(answered()).toEqual([]);
      await page.getByRole("button", { name: "Allow for this conversation" }).click();
      await expect.poll(answered).toHaveLength(1);
      expect(answered()).toEqual([
        [
          "botOwnerApprovals",
          { action: "decide", approvalId: "a2", decision: "approve", answer: "conversation" },
        ],
      ]);
    });
  }

  it("keeps all four a keyboard away: Tab runs Allow once, Deny, More choices, then the two standing answers", async () => {
    approvals = [scoutApproval()];
    await mountAtNeedsYou();
    await expect.element(page.getByText("Read the Launch Space")).toBeVisible();
    buttonsNamed("Allow once")[0]!.focus();
    await userEvent.tab();
    expect(document.activeElement?.textContent?.trim()).toBe("Deny");
    await userEvent.tab();
    expect(document.activeElement?.textContent?.trim()).toBe("More choices");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Always allow here")).toBeVisible();
    await userEvent.tab();
    expect(document.activeElement?.textContent?.trim()).toBe("Allow for this conversation");
    await userEvent.tab();
    expect(document.activeElement?.textContent?.trim()).toBe("Always allow here");
    // Nothing was answered by moving about or by opening.
    expect(answered()).toEqual([]);
    await userEvent.keyboard("{Enter}");
    await expect.poll(answered).toHaveLength(1);
    expect(answered()[0]).toEqual([
      "botOwnerApprovals",
      { action: "decide", approvalId: "a2", decision: "approve", answer: "always" },
    ]);
  });

  it("keeps the request when the host refuses the answer", async () => {
    approvals = [scoutApproval()];
    decideRefusal = "BOT_OWNER_APPROVAL_DENIED";
    await mountAtNeedsYou();
    await expect.element(page.getByText("Read the Launch Space")).toBeVisible();
    buttonsNamed("More choices")[0]!.click();
    await expect.element(page.getByText("Always allow here")).toBeVisible();
    await page.getByRole("button", { name: "Always allow here" }).click();
    await expect.poll(answered).toHaveLength(1);
    await expect.element(page.getByText("Read the Launch Space")).toBeVisible();
    expect(approvals).toHaveLength(1);
  });
});

describe("Home: nothing waiting", () => {
  it("says All caught up in one card under Needs you, with no header above the list", async () => {
    approvals = [];
    await mountAtNeedsYou(1440);
    await expect.element(page.getByTestId("bot-hub-clear")).toHaveTextContent("All caught up");
    expect(page.getByText("Nothing needs you").query()).toBeNull();
    expect(answered()).toEqual([]);
  });
});

describe("Home: team chats", () => {
  function withTeam(coordinator: boolean): DotsData {
    const base = device();
    return {
      ...base,
      dots: coordinator
        ? [
            ...base.dots,
            { id: "coordinator-launch", name: "Lead", instructions: "", spaceId: null },
          ]
        : base.dots,
      projects: [{ id: "launch", name: "Launch", spaceId: null, dotIds: ["writer", "scout"] }],
    } as DotsData;
  }

  it("lists each team below Needs you with its Coordinator, counting what its members wait on", async () => {
    approvals.push({
      id: "a2",
      kind: "grant_space",
      targetBotId: "scout",
      summary: "Read the Launch Space",
      createdAt: 6_000,
      expiresAt: 9_000_000_000_000,
      answers: ["once"],
    });
    await mountAtNeedsYou(1440, undefined, { data: withTeam(true) });
    await expect.element(page.getByTestId("bots-next-home-teams")).toBeVisible();
    const team = page.getByTestId("bots-next-home-team-launch");
    await expect.element(team).toHaveTextContent("Launch");
    await expect.element(team).toHaveTextContent("Coordinator: Lead");
    await expect.element(team).toHaveTextContent("2");
    expect(
      document.querySelector('[data-testid="bots-next-needs-you"]')!.getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(team.element().getBoundingClientRect().top);
    expect(team.element().getAttribute("aria-label")).toBe(
      "Open team chat Launch, 2 waiting for you",
    );
  });

  it("says there is no Coordinator yet, and counts nothing while nothing waits", async () => {
    approvals = [];
    await mountAtNeedsYou(1440, undefined, { data: withTeam(false) });
    const team = page.getByTestId("bots-next-home-team-launch");
    await expect.element(team).toHaveTextContent("No Coordinator yet");
    expect(team.element().textContent).not.toMatch(/\d/);
    expect(team.element().getAttribute("aria-label")).toBe("Open team chat Launch");
  });

  it("opens the team chat from its row, and sends and answers nothing", async () => {
    await mountAtNeedsYou(1440, undefined, { data: withTeam(true) });
    await page.getByTestId("bots-next-home-team-launch").click();
    await expect.element(page.getByTestId("bots-next-conversations-place")).toBeVisible();
    expect(answered()).toEqual([]);
  });

  it("draws no Team chats card with no project", async () => {
    await mountAtNeedsYou(1440);
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    expect(document.querySelector('[data-testid="bots-next-home-teams"]')).toBeNull();
  });
});

describe("Needs you: check-in offers", () => {
  const RUN = "Looked at the brief.\nNeeds you: Approve the Friday budget line";
  for (const width of [1440, 390]) {
    it(`lists what a check-in found, and Start only stages it unsent (${width}px)`, async () => {
      checkInRuns = { [WRITER_AGENT]: RUN };
      await dotsRepository.load();
      expect(dotsRepository.change(() => device())).toBe(true);
      const mounted = await mountAtNeedsYou(width);
      await mounted.listsRead();
      await expect.element(page.getByText("Approve the Friday budget line")).toBeVisible();
      await expect.element(page.getByText("From check-ins")).toBeVisible();
      await expect
        .element(
          page.getByText("Start puts this in your message. It is not sent until you send it."),
        )
        .toBeVisible();
      expect(staging.calls).toEqual([]);
      buttonsNamed("Start")[0]!.click();
      await expect.poll(() => staging.calls.length).toBe(1);
      expect(staging.calls[0]).toMatchObject({
        serverId: "host",
        item: { subject: "Weekly brief", text: "Approve the Friday budget line" },
      });
      // Nothing reached the Bot: no message was sent and nothing was answered.
      expect(sent.filter(([method]) => method === "sendAgentMessage")).toEqual([]);
      expect(answered()).toEqual([]);
      await expect.poll(() => page.getByText("Approve the Friday budget line").query()).toBeNull();
    });
  }

  it("Hide is remembered on this device and sends nothing", async () => {
    checkInRuns = { [WRITER_AGENT]: RUN };
    await dotsRepository.load();
    expect(dotsRepository.change(() => device())).toBe(true);
    const mounted = await mountAtNeedsYou();
    await mounted.listsRead();
    await expect.element(page.getByText("Approve the Friday budget line")).toBeVisible();
    buttonsNamed("Hide")[0]!.click();
    await expect.poll(() => page.getByText("Approve the Friday budget line").query()).toBeNull();
    expect(staging.calls).toEqual([]);
    expect(answered()).toEqual([]);
    expect(getDeviceCheckInDismissals().getSnapshot().size).toBe(1);
  });

  it("lists nothing for a run that needs nothing, or a check-in the person has not got", async () => {
    checkInRuns = { [WRITER_AGENT]: "All good.\nNeeds you: nothing" };
    const mounted = await mountAtNeedsYou();
    await mounted.listsRead();
    await expect
      .element(page.getByText("Which store?").or(page.getByText("Use the browser")))
      .toBeVisible();
    expect(page.getByText("From check-ins").query()).toBeNull();
  });
});
