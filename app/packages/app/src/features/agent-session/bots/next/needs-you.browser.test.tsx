// Needs you in the new layout: the shared screen of what the person's Bots asked, answered in
// place. Each answer is sent only by the person's own press, once, and only as an answer the host
// offered; a question is answered only when the host still lists it as a question, so a tool's
// permission can never be allowed from here.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import * as answers from "../seams/bindings/approvals";
import { bindSeamHost, type SeamClient, type SeamQuestion } from "../seams/host";
import { PERSON_PRESS_REQUIRED, takePersonPress } from "../seams/person";
import { setKeyStoreForTests } from "../seams/storage";
import { BotsFrame } from "./frame";
import { takeHomeMessage } from "./home-handoff";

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
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../bot-look-picker", () => ({ BotLookPicker: () => null }));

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
let cleanup: (() => Promise<void>) | null = null;

/** What reached the host that answers or decides something. */
function answered() {
  return sent.filter(
    ([method, request]) =>
      method === "respondToPermission" ||
      (method === "songOwnerApprovals" && (request as { action: string }).action !== "list"),
  );
}

beforeEach(() => {
  // No press carries over from another case.
  takePersonPress();
  sent = [];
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
      features: { songOwnerApprovals: true },
    }),
    songBots: async () => ({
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
    songOwnerApprovals: async (request: { action: string; approvalId?: string }) => {
      sent.push(["songOwnerApprovals", request]);
      if (request.action === "decide") {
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
      { id: "scout", name: "Scout", instructions: "", spaceId: null },
    ],
  };
}

/** Mounts the layout opened at Needs you, as a notification's link opens it: nothing is pressed. */
async function mountAtNeedsYou(width = 1440, requestId?: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = "light";
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  sharedNavigation.reset({ view: "approvals", params: requestId ? { requestId } : {} });
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <BottomSheetModalProvider>
          <SharedScreenTheme>
            <BotsFrame
              data={device()}
              hostId="host"
              linkedBotId={null}
              turnOff={NOTHING}
              openInCurrent={NOTHING}
            />
          </SharedScreenTheme>
        </BottomSheetModalProvider>
      </QueryClientProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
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
      expect(buttonsNamed("Allow for this conversation")).toHaveLength(1);
      expect(buttonsNamed("Always allow here")).toHaveLength(1);
      expect(buttonsNamed("I did it myself")).toHaveLength(0);
      expect(answered()).toEqual([]);
    });
  }

  it("rings the request a notification opened, on Home", async () => {
    await mountAtNeedsYou(1440, "owner:a1");
    await expect.element(page.getByTestId("bots-next-home")).toBeVisible();
    await expect.element(page.getByTestId("bots-next-needs-you")).toBeVisible();
    await expect.element(page.getByText("Use the browser on example.com")).toBeVisible();
    // A waiting Bot opens beside its chat; Home at the column's foot comes back to Needs you.
    await page.getByTestId("bots-next-home-waiting-writer").click();
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(document.querySelector('[data-testid="bots-next-home"]')).toBeNull();
    await page.getByTestId("bots-next-open-home").click();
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
    // The foot's count is the Needs you tab's badge count.
    await expect
      .element(page.getByTestId("bots-next-open-home"))
      .toHaveTextContent("Home · 3 need you");
    // Home's message box answers nothing either: it opens a chat, it does not send.
    await page.getByTestId("song-home-input").fill("@Scout Try the corner store");
    await page.getByTestId("song-home-continue").click();
    expect(takeHomeMessage("scout")).toBe("Try the corner store");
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
      ["songOwnerApprovals", { action: "decide", approvalId: "a1", decision: "approve" }],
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
});
