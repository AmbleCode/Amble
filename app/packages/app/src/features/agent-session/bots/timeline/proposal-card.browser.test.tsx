import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import type { Dot, DotChat } from "../model";
import { BotsProposalCard } from "./proposal-card";

const state = vi.hoisted(() => ({
  supported: true,
  snapshot: null as unknown,
  pushed: [] as unknown[],
}));
vi.mock("../host-capabilities", () => ({
  supportsBotsKnowledge: () => state.supported,
  requestBotsKnowledge: async () => {
    if (!state.snapshot) throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    return state.snapshot;
  },
}));
vi.mock("expo-router", () => ({
  router: { push: (route: unknown) => state.pushed.push(route) },
}));
vi.mock("react-i18next", async () => {
  const { botsReviewDelegateResources } = await import("@/i18n/resources/bots-review-delegate");
  const defaults: Record<string, string> = botsReviewDelegateResources.en;
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, string> = {}) => {
        const leaf = key.slice(key.lastIndexOf(".") + 1);
        const text = defaults[leaf] ?? key;
        return Object.entries(values).reduce(
          (shown, [name, value]) =>
            name === "defaultValue" ? shown : shown.replaceAll(`{{${name}}}`, String(value)),
          text,
        );
      },
    }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const dot: Dot = { id: "dot", name: "Researcher", instructions: "", spaceId: null };
const chat: DotChat = {
  draftId: "draft",
  dotId: "dot",
  pageId: null,
  title: "Launch chat",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
};
const proposal: BotLearningProposal = {
  id: "proposal-1",
  requestId: "request-1",
  digest: "a".repeat(64),
  kind: "skill",
  title: "Launch checklist",
  content: "---\nname: launch-checklist\n---\n\nCheck the store listing.",
  captureIds: ["capture-1"],
  origin: {
    agentId: "agent",
    dotId: "dot",
    bindingRevision: 1,
    pageBindingRevision: 1,
    enrollmentId: "enrollment",
    createdAt: 1,
    method: "agent-reported",
  },
  decision: "pending",
  decidedAt: null,
  memoryId: null,
  appliedSkill: null,
};

let root: ReturnType<typeof createRoot> | null = null;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(value: BotLearningProposal = proposal) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const mounted = createRoot(container);
  await act(async () =>
    mounted.render(
      <BotsProposalCard
        serverId="host"
        agentId="agent"
        chat={chat}
        dot={dot}
        proposal={value}
        active
      />,
    ),
  );
  root = mounted;
  return container;
}

test("a proposed skill is a card with the way to its review", async () => {
  state.supported = true;
  state.snapshot = null;
  await render();
  expect(page.getByTestId("bot-proposal-card")).toBeTruthy();
  expect(document.body.textContent).toContain("Proposed skill");
  expect(document.body.textContent).toContain("Launch checklist");
  expect(document.body.textContent).toContain("Waiting for your review");
  await act(async () => page.getByTestId("bot-proposal-review").click());
  expect(state.pushed).toEqual([
    {
      pathname: "/dots",
      params: { specialist: "dot", conversation: "draft", panel: "skills" },
    },
  ]);
});

test("View changes shows the proposal's own lines as additions, and hides them again", async () => {
  state.supported = true;
  state.snapshot = null;
  await render();
  expect(document.querySelector('[data-testid="bot-proposal-diff"]')).toBeNull();
  await act(async () => page.getByTestId("bot-proposal-toggle").click());
  const diff = document.querySelector('[data-testid="bot-proposal-diff"]');
  expect(diff).not.toBeNull();
  expect(diff!.textContent).toContain("+ ---");
  expect(diff!.textContent).toContain("+ Check the store listing.");
  expect(document.body.textContent).toContain("New skill draft");
  await act(async () => page.getByTestId("bot-proposal-toggle").click());
  expect(document.querySelector('[data-testid="bot-proposal-diff"]')).toBeNull();
});

test("what was decided since the call ran is shown, and a memory change shows what it replaces", async () => {
  state.supported = true;
  state.snapshot = {
    type: "snapshot",
    snapshot: {
      generation: 2,
      binding: null,
      latestCapture: null,
      archive: [],
      memories: [
        {
          id: "memory-1",
          title: "Launch checklist",
          text: "Check the store listing.",
          revision: 1,
          enabled: true,
          deleted: false,
          origin: proposal.origin,
          updatedAt: 1,
        },
      ],
      proposals: [{ ...proposal, kind: "memory", decision: "approved" }],
    },
  };
  await render({ ...proposal, kind: "memory", content: "Check the store listing and the FAQ." });
  await act(async () => page.getByTestId("bot-proposal-toggle").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Approved"));
  const diff = document.querySelector('[data-testid="bot-proposal-diff"]');
  expect(diff!.textContent).toContain("- Check the store listing.");
  expect(diff!.textContent).toContain("+ Check the store listing and the FAQ.");
  expect(document.body.textContent).toContain("New memory");
});

test("a computer that cannot show the review says so instead of offering it", async () => {
  state.supported = false;
  state.snapshot = null;
  await render();
  expect(document.querySelector('[data-testid="bot-proposal-review"]')).toBeNull();
  expect(document.body.textContent).toContain("This computer can't show the review yet.");
});
