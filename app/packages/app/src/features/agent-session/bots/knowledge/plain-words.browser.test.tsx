// What a person reads in research records, learning proposals and the cleanup list: names, dates
// and titles, never the ids and status codes those records are kept under.
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import type {
  BotKnowledgePolicy,
  BotKnowledgeRequest,
  BotKnowledgeResult,
} from "@getpaseo/protocol/bot-knowledge";
import type { Theme } from "@/styles/theme";
import { emptyDotsData } from "../model";
import { BotsResearchSetup } from "../research-setup";
import { BotsKnowledgeModal } from "./modal";
import { SkillProposalReview } from "./panel";

const appearance = vi.hoisted(() => ({ mode: "dark" as "light" | "dark" }));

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
}));
vi.mock("@/features/host-presence/update-notices", () => ({ useHostOutdatedFor: () => false }));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

const dot = { id: "dot", name: "Rimuru", instructions: "", spaceId: null };
const chat = {
  draftId: "draft",
  dotId: "dot",
  pageId: null,
  title: "Get the team ready",
  createdAt: 1,
  serverId: "srv_wVpt7ziF4RPw",
  workspaceId: "workspace",
  agentId: "agent",
};
const data = { ...emptyDotsData(), dots: [dot], chats: [chat] };
const OFF = { research: false, memory: false, learning: false, skillDelivery: false };
const ON = { research: true, memory: true, learning: true, skillDelivery: true };

function binding(policy: BotKnowledgePolicy) {
  return {
    agentId: "agent",
    dotId: "dot",
    revision: 1,
    pageBindingRevision: 1,
    policy,
    enrollment: { id: "e", enabled: false, createdAt: 1, epoch: "e1", sequence: 0 },
  };
}

/** A computer that answers reads with this policy, or refuses them. */
function computer(policy: BotKnowledgePolicy | "denied") {
  let current = policy === "denied" ? OFF : policy;
  return vi.fn(async (_server: string, input: BotKnowledgeRequest): Promise<BotKnowledgeResult> => {
    if (policy === "denied") throw new Error("BOT_KNOWLEDGE_DENIED");
    if (input.action === "bind_policy") {
      current = input.policy;
      return { type: "binding", binding: binding(current) };
    }
    return {
      type: "snapshot",
      snapshot: {
        generation: 0,
        binding: binding(current),
        latestCapture: null,
        archive: [],
        memories: [],
        proposals: [],
      },
    };
  });
}

function portsFor(policy: BotKnowledgePolicy | "denied") {
  let id = 0;
  return {
    computerName: () => "Studio PC",
    curates: () => true,
    request: computer(policy),
    supports: () => true,
    createId: () => `id-${++id}`,
    confirm: vi.fn(async () => true),
    prepareResearch: vi.fn(async () => undefined),
    renderResearch: () => (
      <BotsResearchSetup
        target={{ serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" }}
        ports={{
          supports: () => true,
          request: async () => {
            throw new Error("BOT_RESEARCH_UNAVAILABLE");
          },
          createId: () => "run",
          manageSearchService: () => undefined,
        }}
      />
    ),
  };
}

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function mount(policy: BotKnowledgePolicy | "denied", width = 1440) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const ports = portsFor(policy);
  const close = vi.fn();
  const show = (visible: boolean) =>
    act(async () =>
      root.render(
        <BottomSheetModalProvider>
          <BotsKnowledgeModal
            data={data}
            dot={dot}
            chat={chat}
            ports={ports}
            visible={visible}
            onClose={close}
          />
        </BottomSheetModalProvider>,
      ),
    );
  await show(true);
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  // A skill proposal is read from the Bot's Skills list, which draws this review for it.
  const review = (proposalId: string) =>
    act(async () =>
      root.render(
        <SkillProposalReview
          target={{
            serverId: chat.serverId,
            workspaceId: chat.workspaceId,
            agentId: chat.agentId,
            draftId: "",
            dotId: dot.id,
          }}
          proposalId={proposalId}
          data={data}
          ports={ports}
          onChanged={close}
        />,
      ),
    );
  return { ports, close, show, review };
}

const AGENT = "agent-7f3a";
const origin = {
  agentId: AGENT,
  dotId: "dot",
  bindingRevision: 1,
  pageBindingRevision: 1,
  enrollmentId: "enrollment-2b8c",
  createdAt: 1_760_000_000_000,
  method: "agent-reported" as const,
};
const capture = {
  id: "capture-91bd",
  requestId: "request-4d10",
  digest: "d".repeat(64),
  draft: {
    title: "Pricing pages compared",
    query: "How do competitors price seats?",
    brief: "Two of three publish a price.",
    sources: [{ title: "Public page", url: "https://example.com/price", excerpt: "Per seat." }],
    status: "failed" as const,
    limitations: ["One page did not load."],
    errorCode: "SOURCE_FAILED" as const,
  },
  origin,
  archived: true,
  learningEligible: true,
};
const proposal = {
  id: "proposal-3e10",
  requestId: "request-77aa",
  digest: "e".repeat(64),
  kind: "skill" as const,
  title: "Compare prices",
  content: "Read the pricing page before quoting.",
  captureIds: ["capture-91bd"],
  origin: { ...origin, agentId: "agent" },
  decision: "approved" as const,
  decidedAt: 1_760_000_100_000,
  memoryId: null,
  appliedSkill: { id: "skill-c0de", projectId: null, revision: "f".repeat(64) },
};
const memory = {
  id: "memory-55c2",
  title: "Old launch date",
  text: "The launch was in March.",
  revision: 2,
  enabled: false,
  deleted: true,
  origin,
  updatedAt: 1_760_000_000_000,
};
const HIDDEN = [
  AGENT,
  "capture-91bd",
  "proposal-3e10",
  "memory-55c2",
  "enrollment-2b8c",
  "request-",
  "skill-c0de",
  "SOURCE_FAILED",
  "d".repeat(64),
  "e".repeat(64),
  "f".repeat(64),
];

async function open(tab: "Research" | "Learning", width = 1440) {
  const ui = await mount(ON, width);
  ui.ports.request.mockImplementation(async (_server, input) => {
    if (input.action === "read_capture") return { type: "capture", capture };
    if (input.action === "list_skills")
      return {
        type: "skills",
        skills: [{ id: "skill-c0de", name: "Price research", revision: "f".repeat(64) }],
      };
    if (input.action === "preview_cleanup")
      return {
        type: "cleanup-preview",
        preview: {
          generation: 41,
          digest: "c".repeat(64),
          memories: [memory],
          proposals: [proposal],
          captures: [capture],
          retainedPending: 0,
          retainedUnappliedSkills: 0,
        },
      };
    return {
      type: "snapshot",
      snapshot: {
        generation: 41,
        binding: binding(ON),
        latestCapture: capture,
        archive: [capture],
        memories: [],
        proposals: [proposal],
      },
    };
  });
  if (tab === "Learning") await ui.review(proposal.id);
  else {
    await ui.show(false);
    await ui.show(true);
  }
  return ui;
}

const words = () => document.body.textContent ?? "";
const expectNoCodes = () => {
  for (const code of HIDDEN) expect(words()).not.toContain(code);
};

describe("Bot records in plain words", () => {
  it("opens a research record with its outcome, failure and date in words", async () => {
    await open("Research");
    const record = page.getByTestId("research-record").first();
    await expect.element(record).toBeVisible();
    const show = record.getByRole("button", { name: /^Show details/ });
    if (show.query()) await show.click();
    await expect.element(record).toHaveTextContent("A source could not be read.");
    await expect.element(record).toHaveTextContent("Agent-reported evidence · ");
    expectNoCodes();
  });

  it("names a proposal's conversation, evidence and applied skill", async () => {
    await open("Learning");
    const card = page.getByTestId("learning-proposal");
    await expect.element(card).toHaveTextContent("Source conversation: Get the team ready · ");
    await expect.element(card).toHaveTextContent("Applied to existing skill: Price research");
    await card.getByRole("button", { name: "Review evidence · Pricing pages compared" }).click();
    await expect.element(card).toHaveTextContent("Pricing pages compared · Failed");
    expectNoCodes();
  });

  it("lists cleanup records by kind, title, Bot and date, with their text on request", async () => {
    await open("Research");
    await page.getByTestId("bot-record-storage-toggle").click();
    await page.getByRole("button", { name: "Review closed-record cleanup" }).click();
    const rows = page.getByTestId("cleanup-record");
    await expect.element(rows.first()).toHaveTextContent("Deleted memory · Old launch date");
    await expect.element(rows.first()).toHaveTextContent("Rimuru · ");
    await expect.element(rows.nth(1)).toHaveTextContent("Closed proposal · Compare prices");
    await expect
      .element(rows.nth(2))
      .toHaveTextContent("Older research record · Pricing pages compared");
    expect(words()).not.toContain("The launch was in March.");
    await page.getByRole("button", { name: "Show exact records" }).click();
    await expect.element(rows.first()).toHaveTextContent("The launch was in March.");
    expect(words()).not.toContain("Request generation");
    expectNoCodes();
  });
});
