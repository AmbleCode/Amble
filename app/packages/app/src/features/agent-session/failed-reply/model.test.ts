import { describe, expect, it } from "vitest";
import type { StreamItem } from "@/types/stream";
import { diagnostics, findRetryTarget, readFailedReply, timeUntil } from "./model";

describe("readFailedReply", () => {
  it("reads kind, provider and reset time", () => {
    expect(
      readFailedReply("amble-turn-failure:limit:claude:1797350400000:abc", "[System Error] Limit."),
    ).toEqual({ kind: "limit", provider: "claude", resetsAt: 1797350400000, detail: "Limit." });
  });

  it("reads a failure with no reset time and an escaped provider", () => {
    expect(
      readFailedReply("amble-turn-failure:auth:my%3Aprovider:-:abc", "[System Error] 401"),
    ).toEqual({ kind: "auth", provider: "my:provider", resetsAt: null, detail: "401" });
  });

  it("shows a kind from a newer host as the generic card", () => {
    expect(readFailedReply("amble-turn-failure:solar_flare:codex:-:abc", "x")?.kind).toBe(
      "generic",
    );
  });

  it("leaves a row from an older host, and an ordinary reply, alone", () => {
    expect(readFailedReply(undefined, "[System Error] boom")).toBeNull();
    expect(readFailedReply("msg_123", "[System Error] quoted by the model")).toBeNull();
  });

  it("keeps internal product codes out of Details", () => {
    expect(
      readFailedReply(
        "amble-turn-failure:generic:codex:-:a",
        "[System Error] AMBLE_SOME_CODE: nope",
      )?.detail,
    ).toBe("nope");
  });
});

describe("findRetryTarget", () => {
  const timestamp = new Date(0);
  const user = (id: string, text = "Run the tests"): StreamItem => ({
    kind: "user_message",
    id,
    text,
    timestamp,
  });
  const reply = (id: string): StreamItem => ({
    kind: "assistant_message",
    id,
    text: "…",
    timestamp,
  });
  const tool = (synthetic: boolean): StreamItem => ({
    kind: "tool_call",
    id: synthetic ? "retry-line" : "shell",
    timestamp,
    payload: {
      source: "agent",
      data: {
        provider: "claude",
        callId: "c",
        name: "shell",
        status: "completed",
        error: null,
        detail: { type: "unknown", input: null, output: null },
        ...(synthetic ? { metadata: { synthetic: true } } : {}),
      },
    },
  });

  it("finds the message the newest failure answers", () => {
    expect(findRetryTarget([user("u1"), reply("f")], "f")).toMatchObject({
      message: { id: "u1" },
      ranTools: false,
    });
  });

  it("says when steps ran", () => {
    expect(findRetryTarget([user("u1"), tool(false), reply("f")], "f")?.ranTools).toBe(true);
  });

  it("does not count a retrying line as a step", () => {
    expect(findRetryTarget([user("u1"), tool(true), reply("f")], "f")?.ranTools).toBe(false);
  });

  it("offers nothing once another message or reply follows", () => {
    expect(findRetryTarget([user("u1"), reply("f"), user("u2")], "f")).toBeNull();
    expect(findRetryTarget([user("u1"), reply("f"), reply("r2")], "f")).toBeNull();
  });

  it("offers nothing without a message to send again", () => {
    expect(findRetryTarget([reply("f")], "f")).toBeNull();
    expect(findRetryTarget([user("u1", "  "), reply("f")], "f")).toBeNull();
    expect(findRetryTarget([user("u1"), reply("f")], "gone")).toBeNull();
  });

  it("leaves a message with pictures to the composer", () => {
    const withPicture = { ...user("u1"), inlineImages: [{}] } as unknown as StreamItem;
    expect(findRetryTarget([withPicture, reply("f")], "f")).toBeNull();
  });
});

describe("reset countdown and Details", () => {
  it.each([
    [11_520_000, { hours: 3, minutes: 12 }],
    [59_000, { hours: 0, minutes: 1 }],
    [3_600_000, { hours: 1, minutes: 0 }],
  ])("%i ms left", (left, expected) => {
    expect(timeUntil(1_000_000 + left, 1_000_000)).toEqual(expected);
  });

  it("writes provider, reset and the raw error for Copy", () => {
    expect(diagnostics({ kind: "limit", provider: "codex", resetsAt: 0, detail: "HTTP 429" })).toBe(
      "── Amble error details ──\nkind: limit\nprovider: codex\nresets: 1970-01-01T00:00:00.000Z\nerror: HTTP 429",
    );
  });
});
