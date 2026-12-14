import { describe, expect, it, vi } from "vitest";
import type { BotOwnerApprovalRow } from "@getpaseo/protocol/bot-owner-approvals";
import { emptyDotsData, type DotsData } from "@/features/agent-session/bots/model";
import { createWatchController, type WatchPorts, type WatchTarget } from "./controller";
import { createWatchOwnerRequests } from "./owner-requests";
import { ownerWaitingByBot, readWatchRequests, type WatchOwnerApprovals } from "./requests-source";

const data: DotsData = {
  ...emptyDotsData(),
  dots: [{ id: "scout", name: "Scout", instructions: "", spaceId: null }],
  chats: [
    {
      draftId: "draft",
      dotId: "scout",
      pageId: null,
      title: "chat",
      createdAt: 1,
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
    },
  ],
};
const row = (patch: Partial<BotOwnerApprovalRow> = {}): BotOwnerApprovalRow => ({
  id: "approval",
  kind: "grant_computer",
  targetBotId: "agent",
  summary: "Press Send",
  createdAt: 10,
  expiresAt: 10_000,
  ...patch,
});
const owners = (rows: BotOwnerApprovalRow[]): WatchOwnerApprovals[] => [
  { serverId: "host", identity: "connection", computer: "My Mac", rows },
];
const target = (patch: Partial<WatchTarget> = {}): WatchTarget => ({
  serverId: "host",
  agentId: "agent",
  identity: "connection:project",
  title: "Release",
  computer: "My Mac",
  project: "amble",
  status: "needsInput",
  latestReply: "",
  updatedAt: 5,
  ...patch,
});
const read = (input: { rows?: BotOwnerApprovalRow[]; targets?: WatchTarget[]; now?: number }) =>
  readWatchRequests({
    data,
    targets: input.targets ?? [],
    owners: owners(input.rows ?? []),
    now: input.now ?? 100,
  });

const plain = {
  pending: { requestId: "request", kind: "tool", count: 1, summary: "Run" },
  approval: {
    requestId: "request",
    title: "Bash",
    detail: "Push the branch",
    command: "git push",
  },
};

describe("watch requests: what each row may answer", () => {
  it("offers Allow once and Deny for one plain tool request shown in full", () => {
    expect(read({ targets: [target(plain)] })).toEqual([
      expect.objectContaining({
        kind: "command",
        command: "git push",
        botName: "Scout",
        allow: true,
        deny: true,
      }),
    ]);
  });

  it("offers only Deny when the command was too long to show in full", () => {
    const [ask] = read({
      targets: [target({ ...plain, approval: { ...plain.approval, commandTruncated: true } })],
    });
    expect(ask).toMatchObject({ allow: false, deny: true, blocked: "long" });
  });

  it.each([
    ["plan", 1, "review", "review"],
    ["mode", 1, "review", "review"],
    ["tool", 1, "review", "review"],
    ["tool", 3, "review", "review"],
    ["question", 1, "question", "question"],
  ])("leaves %s (%i) to the iPhone", (kind, count, shown, blocked) => {
    const [ask] = read({
      targets: [target({ pending: { requestId: "r", kind, count, summary: "Which one?" } })],
    });
    expect(ask).toMatchObject({ kind: shown, blocked, allow: false, deny: false });
  });

  it("offers a held action once only when the computer lists once", () => {
    const held = row({ actionKind: "send", answers: ["once", "conversation", "always"] });
    expect(read({ rows: [held] })[0]).toMatchObject({
      kind: "action",
      title: "Send something",
      allow: true,
      deny: true,
      botKey: "scout",
    });
  });

  it.each(["pay", "delete", "credential_change"] as const)(
    "never allows %s, even offered once",
    (actionKind) => {
      expect(read({ rows: [row({ actionKind, answers: ["once"] })] })[0]).toMatchObject({
        allow: false,
        deny: true,
        blocked: "sensitive",
      });
    },
  );

  it.each([
    ["grant_computer", {}, "Use your computer"],
    ["grant_space", {}, "Open a Space"],
    ["resume_runtime", {}, "Resume its runtime"],
    ["grant_computer", { actionKind: "post" }, "Change its rules"],
    ["grant_computer", { actionKind: "post", answers: ["always"] }, "Change its rules"],
  ] as const)("only denies lasting access: %s %o", (kind, patch, title) => {
    const extra = patch as Partial<BotOwnerApprovalRow>;
    expect(read({ rows: [row({ kind, ...extra })] })[0]).toMatchObject({
      kind: "access",
      title,
      allow: false,
      deny: true,
      blocked: "lasting",
    });
  });

  it("drops expired requests and agents that are not a Bot's", () => {
    expect(read({ rows: [row()], now: 10_000 })).toEqual([]);
    expect(read({ targets: [target({ ...plain, agentId: "other" })] })).toEqual([]);
  });

  it("counts computer-held requests toward the Bot that waits", () => {
    expect(ownerWaitingByBot(read({ rows: [row(), row({ id: "two" })] }))).toEqual(
      new Map([["scout", 2]]),
    );
  });
});

describe("watch requests: answering", () => {
  const send = "10000000-0000-4000-8000-000000000001";
  function fixture(patch: Partial<WatchPorts> = {}) {
    let id = 0;
    let now = 100;
    const state = { targets: [target(plain)], rows: [] as BotOwnerApprovalRow[] };
    const answer = vi.fn(async () => true);
    const controller = createWatchController({
      readTargets: () => state.targets.slice(),
      readBots: () => [],
      readRequests: () => read({ targets: state.targets, rows: state.rows, now }),
      answer,
      send: async () => {},
      canSend: () => true,
      now: () => now,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
      ...patch,
    });
    const snapshot = controller.snapshot();
    const request = (decision: "allow" | "deny", messageId = send) => ({
      version: 1,
      action: "answer",
      sessionId: snapshot.sessionId,
      askId: snapshot.requests![0].id,
      messageId,
      decision,
    });
    return {
      controller,
      snapshot,
      request,
      answer,
      state,
      later: (ms: number) => {
        now += ms;
      },
    };
  }

  it("answers once and repeats the same receipt", async () => {
    const test = fixture();
    const done = { ok: true, messageId: send, resolved: "allow" };
    await expect(test.controller.handle(test.request("allow"))).resolves.toEqual(done);
    await expect(test.controller.handle(test.request("allow"))).resolves.toEqual(done);
    expect(test.answer).toHaveBeenCalledTimes(1);
  });

  it("refuses an expired view, a changed request and a decision not offered", async () => {
    const refused = { ok: false, code: "WATCH_APPROVAL_UNAVAILABLE" };
    const expired = fixture();
    expired.later(60_000);
    await expect(expired.controller.handle(expired.request("allow"))).resolves.toEqual(refused);

    const changed = fixture();
    changed.state.targets = [target({ ...plain, identity: "other" })];
    await expect(changed.controller.handle(changed.request("allow"))).resolves.toEqual(refused);

    const access = fixture();
    access.state.targets = [];
    access.state.rows = [row()];
    const snapshot = access.controller.snapshot();
    await expect(
      access.controller.handle({ ...access.request("allow"), askId: snapshot.requests![0].id }),
    ).resolves.toEqual(refused);
    expect(expired.answer).not.toHaveBeenCalled();
    expect(changed.answer).not.toHaveBeenCalled();
    expect(access.answer).not.toHaveBeenCalled();
  });

  it("reports an unconfirmed or failed answer as unknown, never as done", async () => {
    const unknown = { ok: false, code: "WATCH_DELIVERY_UNKNOWN" };
    const unconfirmed = fixture({ answer: async () => false });
    await expect(unconfirmed.controller.handle(unconfirmed.request("deny"))).resolves.toEqual(
      unknown,
    );
    const failed = fixture({
      answer: async () => {
        throw new Error("secret path");
      },
    });
    await expect(failed.controller.handle(failed.request("deny"))).resolves.toEqual(unknown);
  });

  const twelveOf = <T extends object>(ask: T) =>
    Array.from({ length: 12 }, (_, index) => ({ ...ask, key: `${index}` }));

  it("never offers Allow for a command that did not fit the message", () => {
    const test = fixture({
      readRequests: () =>
        read({
          targets: [
            target({ ...plain, approval: { ...plain.approval, command: "x".repeat(6000) } }),
          ],
        }).flatMap(twelveOf),
    });
    const rows = test.snapshot.requests!;
    expect(rows).toHaveLength(8);
    expect(test.snapshot.requestsTotal).toBe(12);
    expect(rows.at(-1)).toMatchObject({ allow: false, commandTruncated: true, blocked: "long" });
    expect(rows.at(-1)).not.toHaveProperty("command");
  });
});

describe("requests computers hold", () => {
  function host(rows: BotOwnerApprovalRow[], identity = "connection") {
    const send = vi.fn(async (request: { action: string; decision?: string }) => {
      if (request.action === "list") return { approvals: rows, outcome: null };
      const outcome = request.decision === "approve" ? "approved" : "declined";
      return { approvals: [], outcome: outcome as "approved" | "declined" };
    });
    return { serverId: "host", identity, computer: "My Mac", send };
  }

  it("reads the request again and sends only the one-time answer", async () => {
    const live = host([row({ actionKind: "send", answers: ["once", "always"] })]);
    const requests = createWatchOwnerRequests(() => [live]);
    await expect(requests.decide("host", "approval", "allow")).resolves.toBe(true);
    expect(live.send.mock.calls.map(([request]) => request)).toEqual([
      { action: "list" },
      { action: "decide", approvalId: "approval", decision: "approve" },
    ]);
  });

  it("does not allow a row without a one-time answer, or one that has gone", async () => {
    const live = host([row()]);
    const requests = createWatchOwnerRequests(() => [live]);
    await expect(requests.decide("host", "approval", "allow")).resolves.toBe(false);
    await expect(requests.decide("host", "gone", "deny")).resolves.toBe(false);
    expect(live.send.mock.calls.every(([request]) => request.action === "list")).toBe(true);
  });

  it("drops what was read when the connection changes or a computer fails", async () => {
    let hosts = [host([row()])];
    const requests = createWatchOwnerRequests(() => hosts);
    await requests.refresh();
    expect(requests.current()).toHaveLength(1);
    hosts = [host([row()], "reconnected")];
    expect(requests.current()).toEqual([]);
    hosts[0].send.mockRejectedValue(new Error("offline"));
    await requests.refresh();
    expect(requests.current()).toEqual([]);
  });
});
