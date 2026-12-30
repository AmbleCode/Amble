/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop -- Synthetic fixtures mount with fresh props per test. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotHandoffRecoveryItem,
  BotHandoffRecoveryRequest,
  BotHandoffRecoveryResult,
} from "@getpaseo/protocol/bot-handoff-recovery";
import { HandoffRecoveryBoard } from "./board";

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
const host = vi.hoisted(() => ({
  features: { botHandoffRecovery: true } as Record<string, boolean>,
  permissions: ["daemon.manage"] as string[],
  client: null as unknown,
  calls: [] as BotHandoffRecoveryRequest[],
  confirm: [] as Array<{ title: string; message: string }>,
  confirmResult: true,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: { serverInfo: { features: host.features, permissions: host.permissions } },
      },
    }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => host.client,
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (input: { title: string; message: string }) => {
    host.confirm.push(input);
    return host.confirmResult;
  },
}));

const item = (overrides: Partial<BotHandoffRecoveryItem> = {}): BotHandoffRecoveryItem => ({
  id: "handoff-1",
  revision: 1,
  from: { agentId: "agent-a", botId: "a", name: "Writer" },
  to: { agentId: "agent-b", botId: "b", name: "Reviewer" },
  task: "Draft the launch note",
  status: "waiting",
  reason: "working",
  ran: false,
  lastProgress: null,
  attempts: 1,
  createdAt: 1000,
  updatedAt: 1001,
  targets: [{ agentId: "agent-c", botId: "c", name: "Editor" }],
  ...overrides,
});

const result = (
  items: BotHandoffRecoveryItem[],
  extra: Partial<BotHandoffRecoveryResult> = {},
): BotHandoffRecoveryResult => ({
  type: "handoffs",
  items,
  outcome: null,
  handoffId: null,
  ...extra,
});

function reset(
  respond?: (request: BotHandoffRecoveryRequest) => Promise<BotHandoffRecoveryResult>,
) {
  host.features = { botHandoffRecovery: true };
  host.permissions = ["daemon.manage"];
  host.calls.length = 0;
  host.confirm.length = 0;
  host.confirmResult = true;
  host.client = {
    botHandoffRecovery: async (request: BotHandoffRecoveryRequest) => {
      host.calls.push(request);
      if (respond) return respond(request);
      return result([item()]);
    },
  };
}

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
});
async function mount(node: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(760, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => root.render(node));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const press = async (container: HTMLElement, testID: string) =>
  act(async () => (container.querySelector(`[data-testid="${testID}"]`) as HTMLElement).click());

test("shows who waits on whom, why, the task and what already ran", async () => {
  reset(async () =>
    result([
      item({
        ran: true,
        lastProgress: "Sent the draft to the team.",
        reason: "waiting_for_you",
      }),
    ]),
  );
  const container = await mount(<HandoffRecoveryBoard serverId="host" projectId="p1" active />);
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-handoff-1"]')).not.toBeNull(),
  );
  const text = container.textContent ?? "";
  expect(text).toContain("Waiting on Bots");
  expect(text).toContain("Writer");
  expect(text).toContain("Reviewer");
  expect(text).toContain("Reviewer is waiting for you");
  expect(text).toContain("Draft the launch note");
  expect(text).toContain("Already ran: Sent the draft to the team.");
  expect(text).toContain("Retry");
  expect(text).toContain("Pause");
  expect(text).toContain("Give to…");
  expect(host.calls).toEqual([{ action: "list", projectId: "p1" }]);
});

test("pauses and continues with the revision the Owner saw", async () => {
  let current = item({ ran: false });
  reset(async (request) => {
    if (request.action === "pause") {
      current = item({
        status: "paused",
        reason: "paused",
        revision: 2,
        ran: true,
        lastProgress: "interrupted",
      });
      return result([current], { outcome: "paused", handoffId: current.id });
    }
    if (request.action === "resume") {
      current = item({ revision: 3, ran: false, lastProgress: null });
      return result([current], { outcome: "resumed", handoffId: current.id });
    }
    return result([current]);
  });
  const container = await mount(<HandoffRecoveryBoard serverId="host" active />);
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-pause-handoff-1"]')).not.toBeNull(),
  );
  await press(container, "bot-handoff-pause-handoff-1");
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-resume-handoff-1"]')).not.toBeNull(),
  );
  expect(host.calls[1]).toMatchObject({
    action: "pause",
    handoffId: "handoff-1",
    expectedRevision: 1,
  });
  expect(typeof (host.calls[1] as { actionId?: string }).actionId).toBe("string");
  expect(container.textContent).toContain("Already ran: interrupted");
  await page.getByTestId("bot-handoff-resume-handoff-1").click();
  await vi.waitFor(() => expect(host.confirm).toHaveLength(1));
  expect(host.confirm[0]!.message).toContain("interrupted");
  await vi.waitFor(() => expect(host.calls).toHaveLength(3));
  expect(host.calls[2]).toMatchObject({
    action: "resume",
    handoffId: "handoff-1",
    expectedRevision: 2,
    acknowledgeRan: true,
  });
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-pause-handoff-1"]')).not.toBeNull(),
  );
});

test("shows what already ran before retrying and sends with acknowledgement", async () => {
  reset(async (request) => {
    if (request.action === "retry")
      return result([item({ revision: 2, ran: false })], {
        outcome: "retried",
        handoffId: "handoff-1",
      });
    return result([item({ ran: true, lastProgress: "Sent the file." })]);
  });
  const container = await mount(<HandoffRecoveryBoard serverId="host" active />);
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-retry-handoff-1"]')).not.toBeNull(),
  );
  await page.getByTestId("bot-handoff-retry-handoff-1").click();
  await vi.waitFor(() => expect(host.confirm).toHaveLength(1));
  expect(host.confirm[0]!.message).toContain("Sent the file.");
  await vi.waitFor(() => expect(host.calls).toHaveLength(2));
  expect(host.calls[1]).toMatchObject({
    action: "retry",
    handoffId: "handoff-1",
    expectedRevision: 1,
    acknowledgeRan: true,
  });
});

test("a declined confirmation sends nothing", async () => {
  reset(async () => result([item({ ran: true, lastProgress: "Sent the file." })]));
  host.confirmResult = false;
  const container = await mount(<HandoffRecoveryBoard serverId="host" active />);
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-retry-handoff-1"]')).not.toBeNull(),
  );
  await page.getByTestId("bot-handoff-retry-handoff-1").click();
  await vi.waitFor(() => expect(host.confirm).toHaveLength(1));
  await act(async () => undefined);
  expect(host.calls).toHaveLength(1);
  expect(host.calls[0]!.action).toBe("list");
});

test("gives a handoff to another allowed Bot from the menu", async () => {
  reset(async (request) => {
    if (request.action === "reassign") {
      return result(
        [
          item({
            to: { agentId: "agent-c", botId: "c", name: "Editor" },
            revision: 2,
            ran: false,
          }),
        ],
        { outcome: "reassigned", handoffId: "handoff-1" },
      );
    }
    return result([item()]);
  });
  const container = await mount(<HandoffRecoveryBoard serverId="host" active />);
  await vi.waitFor(() =>
    expect(
      container.querySelector('[data-testid="bot-handoff-reassign-handoff-1"]'),
    ).not.toBeNull(),
  );
  await page.getByTestId("bot-handoff-reassign-handoff-1").click();
  await expect.element(page.getByText("Editor")).toBeVisible();
  await page.getByTestId("bot-handoff-target-handoff-1-agent-c").click();
  await vi.waitFor(() => expect(host.calls).toHaveLength(2));
  expect(host.calls[1]).toMatchObject({
    action: "reassign",
    handoffId: "handoff-1",
    expectedRevision: 1,
    targetAgentId: "agent-c",
  });
  await vi.waitFor(() => expect(container.textContent).toContain("Editor"));
});

test("a changed handoff is not acted on: it shows why and reads it again", async () => {
  let listed = 0;
  reset(async (request) => {
    if (request.action === "list") {
      listed += 1;
      return result([item({ revision: listed === 1 ? 1 : 2 })]);
    }
    throw new Error("BOT_HANDOFF_RECOVERY_STALE");
  });
  const container = await mount(<HandoffRecoveryBoard serverId="host" active />);
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-retry-handoff-1"]')).not.toBeNull(),
  );
  await press(container, "bot-handoff-retry-handoff-1");
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-handoff-recovery-error"]')).not.toBeNull(),
  );
  expect(container.textContent).toContain("This handoff changed.");
  await vi.waitFor(() => expect(host.calls.filter((c) => c.action === "list")).toHaveLength(2));
});

test("draws nothing on a host without the capability or for a Viewer", async () => {
  reset();
  host.features = {};
  const first = await mount(<HandoffRecoveryBoard serverId="host" active />);
  expect(first.querySelector('[data-testid="bot-handoff-recovery"]')).toBeNull();
  expect(host.calls).toHaveLength(0);
  reset();
  host.permissions = [];
  const second = await mount(<HandoffRecoveryBoard serverId="host" active />);
  expect(second.querySelector('[data-testid="bot-handoff-recovery"]')).toBeNull();
  expect(host.calls).toHaveLength(0);
});

test("does not claim to be reading while it reads nothing", async () => {
  reset();
  const container = await mount(<HandoffRecoveryBoard serverId="host" active={false} />);
  expect(container.textContent).toBe("");
  expect(host.calls).toHaveLength(0);
});
