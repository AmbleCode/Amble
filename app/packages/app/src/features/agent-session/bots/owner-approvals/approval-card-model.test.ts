import { describe, expect, test } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { SongOwnerApprovalRow } from "@getpaseo/protocol/song-owner-approvals";
import {
  deriveOwnerApprovalIntent,
  ownerApprovalNeedsPolling,
  parseOwnerApprovalRequest,
  resolveOwnerApprovalState,
} from "./approval-card-model";

function detail(output: unknown): ToolCallDetail {
  return { type: "unknown", input: {}, output } as ToolCallDetail;
}

const AWAITING = {
  agentId: "agent-a",
  status: "awaiting_owner_approval",
  approvalId: "7b9fcf0f-a177-473a-9d4c-45a4b2f485f2",
  expiresAt: 2_000,
};

function row(overrides: Partial<SongOwnerApprovalRow> = {}): SongOwnerApprovalRow {
  return {
    id: AWAITING.approvalId,
    kind: "grant_space",
    targetBotId: "agent-a",
    summary: "Let Yoimiya use Marketing Team",
    createdAt: 1_000,
    expiresAt: 2_000,
    ...overrides,
  };
}

describe("parseOwnerApprovalRequest", () => {
  test("reads the request from a structured tool result", () => {
    expect(parseOwnerApprovalRequest("completed", detail({ structuredContent: AWAITING }))).toEqual(
      { approvalId: AWAITING.approvalId, expiresAt: 2_000 },
    );
  });

  test("reads it from a JSON text result and from a bare object", () => {
    const expected = { approvalId: AWAITING.approvalId, expiresAt: 2_000 };
    expect(parseOwnerApprovalRequest("completed", detail(JSON.stringify(AWAITING)))).toEqual(
      expected,
    );
    expect(
      parseOwnerApprovalRequest(
        "completed",
        detail({ content: [{ type: "text", text: JSON.stringify(AWAITING) }] }),
      ),
    ).toEqual(expected);
    expect(parseOwnerApprovalRequest("completed", detail(AWAITING))).toEqual(expected);
  });

  test("finds the request in every shape a provider may hand back", () => {
    const expected = { approvalId: AWAITING.approvalId, expiresAt: 2_000 };
    const text = JSON.stringify(AWAITING);
    const shapes: unknown[] = [
      // a bare array of MCP text blocks
      [{ type: "text", text }],
      // blocks next to an empty structured wrapper
      {
        content: [
          { type: "text", text },
          { type: "text", text: "ok" },
        ],
        isError: false,
      },
      // nested under output or result
      { output: { structuredContent: AWAITING } },
      { result: [{ type: "text", text }] },
      // a double-encoded string
      JSON.stringify({ content: [{ type: "text", text }] }),
    ];
    for (const output of shapes)
      expect(parseOwnerApprovalRequest("completed", detail(output))).toEqual(expected);
  });

  test("does not depend on the detail type the provider chose", () => {
    const plain = {
      type: "plain_text",
      text: JSON.stringify(AWAITING),
    } as unknown as ToolCallDetail;
    expect(parseOwnerApprovalRequest("completed", plain)).toEqual({
      approvalId: AWAITING.approvalId,
      expiresAt: 2_000,
    });
  });

  test("ignores a call that is unfinished, failed or not waiting for the owner", () => {
    expect(parseOwnerApprovalRequest("running", detail(AWAITING))).toBeNull();
    expect(parseOwnerApprovalRequest("failed", detail(AWAITING))).toBeNull();
    expect(
      parseOwnerApprovalRequest("completed", detail({ ...AWAITING, status: "saved" })),
    ).toBeNull();
    expect(parseOwnerApprovalRequest("completed", undefined)).toBeNull();
    expect(
      parseOwnerApprovalRequest("completed", {
        type: "shell",
        command: "echo",
      } as unknown as ToolCallDetail),
    ).toBeNull();
  });

  test("rejects an id or expiry that cannot name a host request", () => {
    for (const bad of [
      { ...AWAITING, approvalId: "" },
      { ...AWAITING, approvalId: "../escape" },
      { ...AWAITING, approvalId: 7 },
      { ...AWAITING, approvalId: "x".repeat(121) },
      { ...AWAITING, expiresAt: "soon" },
      { ...AWAITING, expiresAt: Number.NaN },
      { ...AWAITING, expiresAt: -1 },
    ]) {
      expect(parseOwnerApprovalRequest("completed", detail(bad))).toBeNull();
    }
  });
});

describe("resolveOwnerApprovalState", () => {
  const request = { approvalId: AWAITING.approvalId, expiresAt: 2_000 };
  const base = {
    request,
    intent: null,
    rows: null,
    readFailed: false,
    decided: null,
    now: 1_500,
  } as const;

  test("checks until the host has answered, and says so when it cannot", () => {
    expect(resolveOwnerApprovalState(base)).toEqual({ kind: "checking" });
    expect(resolveOwnerApprovalState({ ...base, readFailed: true })).toEqual({
      kind: "unavailable",
    });
  });

  test("offers the decision while the host still lists the request", () => {
    expect(resolveOwnerApprovalState({ ...base, rows: [row()] })).toEqual({
      kind: "pending",
      row: row(),
    });
    // A request for another change never stands in for this one.
    expect(resolveOwnerApprovalState({ ...base, rows: [row({ id: "other" })] })).toEqual({
      kind: "settled",
    });
  });

  test("a list that no longer has the request means expired once its time has passed", () => {
    expect(resolveOwnerApprovalState({ ...base, rows: [] })).toEqual({ kind: "settled" });
    expect(resolveOwnerApprovalState({ ...base, rows: [], now: 2_000 })).toEqual({
      kind: "expired",
    });
    expect(resolveOwnerApprovalState({ ...base, rows: [row()], now: 2_500 })).toEqual({
      kind: "expired",
    });
  });

  test("a decision made on this card is reported as made, whatever the list says", () => {
    expect(resolveOwnerApprovalState({ ...base, rows: [], decided: "approved" })).toEqual({
      kind: "approved",
    });
    expect(resolveOwnerApprovalState({ ...base, rows: [row()], decided: "declined" })).toEqual({
      kind: "declined",
    });
  });

  test("only a request that can still change is polled", () => {
    expect(ownerApprovalNeedsPolling({ kind: "checking" })).toBe(true);
    expect(ownerApprovalNeedsPolling({ kind: "pending", row: row() })).toBe(true);
    for (const kind of ["unavailable", "approved", "declined", "expired", "settled"] as const)
      expect(ownerApprovalNeedsPolling({ kind })).toBe(false);
  });
});

describe("deriveOwnerApprovalIntent", () => {
  const call = (name: string, input: unknown, status = "completed") =>
    deriveOwnerApprovalIntent(name, status, {
      type: "unknown",
      input,
      output: null,
    } as ToolCallDetail);

  test("a Space grant, a computer grant and a resume are the changes that wait for the owner", () => {
    expect(call("mcp__amble__assign_bot", { agentId: "a", spaceId: "space-1" })).toEqual({
      targetBotId: "a",
      kinds: ["grant_space"],
    });
    expect(call("assign_bot", { agentId: "a", authorizeSpaceIds: ["s"] })?.kinds).toEqual([
      "grant_space",
    ]);
    expect(call("set_bot_computer_grant", { agentId: "a", enabled: true })).toEqual({
      targetBotId: "a",
      kinds: ["grant_computer"],
    });
    expect(call("amble.set_bots_runtime_paused", { paused: false })).toEqual({
      targetBotId: null,
      kinds: ["resume_runtime"],
    });
  });

  test("changes that never wait for the owner get no card", () => {
    expect(call("assign_bot", { agentId: "a", addProjectIds: ["p"] })).toBeNull();
    expect(call("assign_bot", { agentId: "a", spaceId: null })).toBeNull();
    expect(call("assign_bot", { agentId: "a", revokeSpaceIds: ["s"] })).toBeNull();
    expect(call("set_bot_computer_grant", { agentId: "a", enabled: false })).toBeNull();
    expect(call("set_bots_runtime_paused", { paused: true })).toBeNull();
    expect(call("list_bots", {})).toBeNull();
    expect(call("assign_bot", { agentId: "a", spaceId: "s" }, "failed")).toBeNull();
    expect(call("assign_bot", { agentId: "a", spaceId: "s" }, "running")).toBeNull();
  });

  test("reads an input that arrives as a JSON string", () => {
    expect(call("assign_bot", JSON.stringify({ agentId: "a", spaceId: "s" }))?.targetBotId).toBe(
      "a",
    );
  });
});

describe("a card keyed only by what the call asked for", () => {
  const intent = { targetBotId: "agent-a", kinds: ["grant_space"] as const };
  const base = { request: null, intent, readFailed: false, decided: null, now: 1_500 } as const;

  test("shows nothing until a matching request is actually waiting", () => {
    expect(resolveOwnerApprovalState({ ...base, rows: null })).toEqual({ kind: "none" });
    expect(resolveOwnerApprovalState({ ...base, rows: [] })).toEqual({ kind: "none" });
    expect(resolveOwnerApprovalState({ ...base, rows: [row({ targetBotId: "other" })] })).toEqual({
      kind: "none",
    });
    expect(resolveOwnerApprovalState({ ...base, rows: [row({ kind: "grant_computer" })] })).toEqual(
      { kind: "none" },
    );
    expect(resolveOwnerApprovalState({ ...base, rows: [row({ expiresAt: 1_000 })] })).toEqual({
      kind: "none",
    });
  });

  test("finds the newest waiting request for the Bot and offers the decision", () => {
    const older = row({ id: "older", createdAt: 1_000 });
    const newer = row({ id: "newer", createdAt: 1_400 });
    expect(resolveOwnerApprovalState({ ...base, rows: [older, newer] })).toEqual({
      kind: "pending",
      row: newer,
    });
  });
});
