import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import type { DotsData } from "../model";
import { emptyDotsData } from "../model";
import { BotsTimelineToolRow } from "./row";

const state = vi.hoisted(() => ({
  data: null as DotsData | null,
  allowed: "allowed",
  load: vi.fn(async () => undefined),
}));
vi.mock("../access", () => ({ useDotsAccess: () => state.allowed }));
// Plain stubs: loading the real module from inside its own mock hangs the browser on an import cycle.
vi.mock("../host-capabilities", () =>
  Object.fromEntries(
    [
      "requestBotRunSchedule",
      "supportsBotsLearning",
      "supportsBotsComputer",
      "supportsBotsLiveBrowser",
      "supportsBotsTeachDrafts",
      "supportsBotsOwnerApprovals",
      "supportsBotsHostBrowser",
      "supportsBotCloudDesktop",
      "supportsBotsRuntime",
      "supportsBotsResearch",
      "supportsBotsSlackTools",
      "requestBotsLearning",
      "requestBotsComputer",
      "requestBotsComputerPolicy",
      "requestBotsComputerAutoReview",
      "requestBotsLiveBrowser",
      "requestBotsTeachDraft",
      "requestBotDesktop",
      "requestBotsOwnerApprovals",
      "requestBotsRuntime",
      "requestBotsResearch",
      "requestBotsSlackTools",
      "supportsBotsKnowledge",
      "supportsBotsMemoryCuration",
      "supportsBotsConnections",
      "requestBotsKnowledge",
      "requestBotAccess",
      "supportsBotsAppMemory",
      "requestBotsAppMemory",
      "requestBotsConnections",
    ].map((name) => [name, vi.fn()]),
  ),
);
vi.mock("../host-pages", () => ({ supportsBotsPages: vi.fn(), requestBotsPages: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
// The card has its own tests; here it is a marker so only the row's gating is exercised.
vi.mock("../check-ins", () => ({
  parseCheckInOffer: (
    toolName: string,
    status: string,
    detail: { output?: { subject?: string } },
  ) =>
    toolName.endsWith("offer_check_in") && status === "completed" && detail?.output?.subject
      ? { subject: detail.output.subject, focus: "", link: null }
      : null,
  CheckInOfferCard: ({ offer }: { offer: { subject: string } }) => (
    <p data-testid="offer-card">{offer.subject}</p>
  ),
}));
let snapshot: { data: DotsData; status: string; ready: boolean };
vi.mock("../device-store", () => ({
  dotsRepository: {
    load: state.load,
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    change: () => true,
    flush: async () => undefined,
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (text: string) => text }),
  initReactI18next: { type: "3rdParty", init: () => undefined },
}));

function reset(withChat = true, allowed = "allowed") {
  state.allowed = allowed;
  state.data = {
    ...emptyDotsData(),
    dots: [{ id: "dot", name: "Researcher", instructions: "", spaceId: null }],
    chats: withChat
      ? [
          {
            draftId: "draft",
            dotId: "dot",
            pageId: null,
            title: "Chat",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent",
          },
        ]
      : [],
  };
  snapshot = { data: state.data, ready: true, status: "saved" };
}
const detail = { type: "unknown" as const, input: {}, output: { subject: "Inbox" } };
async function render(
  props: Partial<React.ComponentProps<typeof BotsTimelineToolRow>>,
  withChat = true,
  allowed = "allowed",
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  reset(withChat, allowed);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <BotsTimelineToolRow
        serverId="host"
        agentId="agent"
        workspaceId="workspace"
        active
        readOnly={false}
        toolName="mcp__amble__offer_check_in"
        status="completed"
        detail={detail}
        {...props}
      >
        <p>Tool details</p>
      </BotsTimelineToolRow>,
    ),
  );
  const done = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { container, done };
}

test("a finished offer in the Owner's Bot chat draws the card under the tool details", async () => {
  const { container, done } = await render({});
  expect(container.textContent).toBe("Tool detailsInbox");
  expect(container.querySelector('[data-testid="offer-card"]')).not.toBeNull();
  await done();
});

test.each([
  ["a read-only transcript (Viewer)", { readOnly: true }, true, "allowed"],
  ["an inactive row", { active: false }, true, "allowed"],
  ["a call still running", { status: "running" as const }, true, "allowed"],
  ["a failed call", { status: "failed" as const }, true, "allowed"],
  ["a host that denies Bots access", {}, true, "denied"],
  ["a chat that is not a saved Bot chat", {}, false, "allowed"],
])("%s draws no card", async (_name, props, withChat, allowed) => {
  const { container, done } = await render(props, withChat, allowed);
  expect(container.querySelector('[data-testid="offer-card"]')).toBeNull();
  expect(container.textContent).toBe("Tool details");
  await done();
});
