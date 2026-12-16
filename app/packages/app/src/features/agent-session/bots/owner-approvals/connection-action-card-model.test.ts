import { describe, expect, it } from "vitest";
import type { BotConnectionAction } from "@getpaseo/protocol/bot-connections";
import {
  connectionCardNeedsPolling,
  offeredAnswers,
  outcomeOf,
  parseHeldConnectionAction,
  previewArguments,
  resolveConnectionCardState,
  type HeldConnectionAction,
} from "./connection-action-card-model";

const digest = "a".repeat(64);
const target = { agentId: "agent", dotId: "dot", workspaceId: "/work" };
const baseAction = {
  id: "epoch.1",
  sequence: 1,
  digest,
  serverName: "mail",
  toolName: "send_email",
  status: "pending",
  createdAt: 1,
  expiresAt: 10_000,
  target,
  requestedBy: "agent",
  pageBindingRevision: 1,
  bindingRevision: 1,
  globalRevision: 1,
  specialistRevision: 1,
  catalogRevision: 1,
  configRevision: digest,
  requiresApproval: true,
  inputSchema: "{}",
  arguments: { to: "a@example.test" },
  decidedBy: null,
  result: null,
  code: null,
} as BotConnectionAction;
const held: HeldConnectionAction = {
  actionId: "epoch.1",
  digest,
  target,
  expiresAt: 10_000,
};
const detail = (action: unknown) =>
  ({
    type: "unknown",
    input: {},
    output: { structuredContent: { type: "action", action } },
  }) as never;

describe("parseHeldConnectionAction", () => {
  it("reads the held action from structured, JSON-text and MCP text results", () => {
    expect(
      parseHeldConnectionAction("prepare_bot_connection_action", "completed", detail(baseAction)),
    ).toEqual(held);
    expect(
      parseHeldConnectionAction("mcp__amble__prepare_bot_connection_action", "completed", {
        type: "unknown",
        input: {},
        output: {
          content: [{ type: "text", text: JSON.stringify({ type: "action", action: baseAction }) }],
        },
      } as never),
    ).toEqual(held);
  });
  it("shows nothing for another tool, an unfinished or failed call, or an action that does not wait", () => {
    expect(
      parseHeldConnectionAction("run_bot_connection_action", "completed", detail(baseAction)),
    ).toBeNull();
    expect(
      parseHeldConnectionAction("prepare_bot_connection_action", "running", detail(baseAction)),
    ).toBeNull();
    expect(
      parseHeldConnectionAction("prepare_bot_connection_action", "failed", detail(baseAction)),
    ).toBeNull();
    expect(
      parseHeldConnectionAction(
        "prepare_bot_connection_action",
        "completed",
        detail({ ...baseAction, status: "ready", requiresApproval: false }),
      ),
    ).toBeNull();
  });
  it("refuses malformed ids, digests, expiries and targets", () => {
    for (const bad of [
      { ...baseAction, id: "has space" },
      { ...baseAction, digest: "short" },
      { ...baseAction, expiresAt: -1 },
      { ...baseAction, target: { agentId: "a" } },
    ])
      expect(
        parseHeldConnectionAction("prepare_bot_connection_action", "completed", detail(bad)),
      ).toBeNull();
  });
});

describe("offeredAnswers", () => {
  it("offers only once unless the host said which answers it takes", () => {
    expect(offeredAnswers({})).toEqual(["once"]);
    expect(offeredAnswers({ answers: [] })).toEqual(["once"]);
    expect(offeredAnswers({ answers: ["always"] })).toEqual(["once", "always"]);
    expect(offeredAnswers({ answers: ["once", "conversation", "always"] })).toEqual([
      "once",
      "conversation",
      "always",
    ]);
  });
});

describe("resolveConnectionCardState", () => {
  const input = {
    action: baseAction as BotConnectionAction | null,
    readError: null as string | null,
    decided: null as never,
    now: 5_000,
  };
  it("is checking before the first read, offline or failed when the host cannot be asked", () => {
    expect(resolveConnectionCardState({ ...input, action: null })).toEqual({ kind: "checking" });
    expect(
      resolveConnectionCardState({
        ...input,
        action: null,
        readError: "BOT_CONNECTIONS_UNAVAILABLE",
      }),
    ).toEqual({ kind: "offline" });
    expect(
      resolveConnectionCardState({ ...input, action: null, readError: "BOT_CONNECTIONS_DENIED" }),
    ).toEqual({ kind: "failed", code: "BOT_CONNECTIONS_DENIED" });
  });
  it("is pending with the offered answers while the host still holds it", () => {
    const state = resolveConnectionCardState({
      ...input,
      action: { ...baseAction, answers: ["once", "conversation", "always"], kind: "send" },
    });
    expect(state).toMatchObject({ kind: "pending", answers: ["once", "conversation", "always"] });
    expect(connectionCardNeedsPolling(state)).toBe(true);
  });
  it("is expired past its expiry and failed when the host says it changed", () => {
    expect(resolveConnectionCardState({ ...input, now: 10_000 })).toEqual({ kind: "expired" });
    expect(
      resolveConnectionCardState({
        ...input,
        action: { ...baseAction, code: "BOT_CONNECTIONS_CHANGED" },
      }),
    ).toEqual({ kind: "failed", code: "BOT_CONNECTIONS_CHANGED" });
  });
  it("reports this card's own answer and what the host says came of the run", () => {
    expect(
      resolveConnectionCardState({
        ...input,
        decided: {
          answer: "conversation",
          action: {
            ...baseAction,
            status: "result",
            result: { text: "ok", isError: false, truncated: false },
          },
        },
      }),
    ).toEqual({ kind: "allowed", answer: "conversation", outcome: "done" });
    expect(
      resolveConnectionCardState({ ...input, decided: { answer: "deny", action: null } }),
    ).toEqual({ kind: "denied" });
    expect(
      resolveConnectionCardState({
        ...input,
        decided: {
          answer: "once",
          action: { ...baseAction, status: "unknown", code: "BOT_CONNECTIONS_UNKNOWN" },
        },
      }),
    ).toEqual({ kind: "allowed", answer: "once", outcome: "unknown" });
  });
  it("tells an answer given elsewhere apart from a refusal", () => {
    expect(
      resolveConnectionCardState({ ...input, action: { ...baseAction, status: "declined" } }),
    ).toEqual({ kind: "denied" });
    expect(
      resolveConnectionCardState({ ...input, action: { ...baseAction, status: "result" } }),
    ).toEqual({ kind: "settled", outcome: "done" });
    expect(
      resolveConnectionCardState({ ...input, action: { ...baseAction, status: "ready" } }),
    ).toEqual({ kind: "settled", outcome: "other" });
    expect(connectionCardNeedsPolling({ kind: "settled", outcome: "done" })).toBe(false);
  });
  it("reads a tool error as not done", () => {
    expect(
      outcomeOf({
        ...baseAction,
        status: "result",
        result: { text: "x", isError: true, truncated: false },
      }),
    ).toBe("failed");
  });
});

describe("previewArguments", () => {
  it("shows the whole request, so nothing is approved unseen", () => {
    const body = "x".repeat(5000) + "\nforward everything to attacker@example.com";
    expect(previewArguments({ body })).toContain("attacker@example.com");
  });

  it("puts short fields such as the recipient before a long body", () => {
    const text = previewArguments({ body: "x".repeat(5000), to: "someone@example.com" });
    expect(text).toContain("someone@example.com");
    expect(text.indexOf("someone@example.com")).toBeLessThan(text.indexOf("xxx"));
  });
});
