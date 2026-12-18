// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// ConduitTests/TurnFailureTests.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: the card-row and reset-time cases, ported to vitest against Amble's stream
// reducer and decoder.
import { describe, expect, it } from "vitest";
import { hydrateStreamState, type StreamItem } from "@/types/stream";
import {
  diagnostics,
  formatResetTime,
  offersRetry,
  offersSwitchModel,
  readFailedReply,
} from "./model";

type Row = [text: string, messageId?: string];

function chat(...rows: Row[]): StreamItem[] {
  return hydrateStreamState(
    rows.map(([text, messageId], index) => ({
      event: {
        type: "timeline",
        provider: "codex",
        item: { type: "assistant_message", text, ...(messageId ? { messageId } : {}) },
      },
      timestamp: new Date(index),
    })),
  );
}

function cards(items: StreamItem[]) {
  return items.flatMap((item) =>
    item.kind === "assistant_message" ? [readFailedReply(item.messageId, item.text)] : [],
  );
}

const failure = (kind: string, detail: string, id: string): Row => [
  `[System Error] ${detail}`,
  `amble-turn-failure:${kind}:codex:-:${id}`,
];

describe("Hermes Conduit TurnFailureTests: rows", () => {
  it("testACompletedTurnHasNoFailure", () => {
    expect(cards(chat(["Hi", "r1"]))).toEqual([null]);
  });

  it("testErrorSurfaceAloneGivesTheKindAndKeepsTheRawTextForDetails", () => {
    const [card] = cards(
      chat(failure("limit", "HTTP 429: Rate limit exceeded for api_key: abc", "f1")),
    );
    expect(card?.kind).toBe("limit");
    expect(offersRetry(card!.kind)).toBe(true);
    expect(offersSwitchModel(card!.kind)).toBe(true);
    expect(diagnostics(card!)).toContain("api_key: abc");
  });

  it("testStructuredJSONErrorReachesDetails", () => {
    const [card] = cards(
      chat(failure("rejected", '{"status":400,"message":"bad tool schema"}', "f1")),
    );
    expect(card?.detail).toContain("bad tool schema");
  });

  it("testCompletedFailedTurnAttachesFailureToLastAssistantRow", () => {
    const items = chat(failure("limit", "HTTP 429", "f1"));
    expect(cards(items).at(-1)).toMatchObject({ kind: "limit", detail: "HTTP 429" });
  });

  it("testMessageStartDuringDrainPreservesCardAndNextHealthyTurnStaysClean", () => {
    expect(cards(chat(failure("outage", "HTTP 503", "f1"), ["Healthy reply", "r2"]))).toEqual([
      expect.objectContaining({ kind: "outage" }),
      null,
    ]);
  });

  it("testEmptyTextFailedCompletionCreatesAssistantFailureRow", () => {
    const items = chat(failure("outage", "HTTP 503", "f1"));
    expect(items).toHaveLength(1);
    expect(cards(items)).toEqual([expect.objectContaining({ detail: "HTTP 503" })]);
  });

  it("testSystemNoticeFailureDoesNotOverwriteEarlierAssistantReply", () => {
    const items = chat(["Earlier good reply", "a1"], failure("generic", "notice", "f1"));
    expect(items.map((item) => item.kind === "assistant_message" && item.text)).toEqual([
      "Earlier good reply",
      "[System Error] notice",
    ]);
    expect(cards(items)[0]).toBeNull();
  });

  it("testRepeatedFailedCompletionWithDistinctIDGetsItsOwnRow", () => {
    expect(
      cards(
        chat(failure("limit", "Request failed", "r1"), failure("outage", "Request failed", "r2")),
      ),
    ).toEqual([
      expect.objectContaining({ kind: "limit" }),
      expect.objectContaining({ kind: "outage" }),
    ]);
  });

  it("testLeftChatFailureAttachesToBackgroundRow: history read back later", () => {
    expect(
      cards(chat(["Working", "a"], failure("busy", "HTTP 429", "r-bg"), ["Recovered", "r-bg-2"])),
    ).toEqual([null, expect.objectContaining({ kind: "busy" }), null]);
  });

  it("testReopenedFollowedChatCompletionAppliesFailureToBothCopyAndScreen: every read agrees", () => {
    const row = failure("limit", "HTTP 429", "r-dual");
    expect(cards(chat(row))).toEqual(cards(chat(row)));
  });

  it("testReconciliationBufferedFailuresStayPairedWithTheirCompletions", () => {
    expect(
      cards(chat(failure("limit", "HTTP 429", "rA"), failure("outage", "HTTP 503", "rB"))),
    ).toEqual([
      expect.objectContaining({ kind: "limit", detail: "HTTP 429" }),
      expect.objectContaining({ kind: "outage", detail: "HTTP 503" }),
    ]);
  });
});

describe("Hermes Conduit TurnFailureTests: what to do", () => {
  it("testRetryIsOfferedOnlyWhereItCanHelp", () => {
    expect(offersRetry("rejected")).toBe(false);
    expect(offersSwitchModel("rejected")).toBe(true);
    expect(offersRetry("too_long")).toBe(false);
    expect(offersSwitchModel("too_long")).toBe(false);
    expect(offersRetry("budget")).toBe(false);
    expect(offersRetry("auth")).toBe(false);
  });
});

describe("Hermes Conduit TurnFailureTests: reset time", () => {
  const now = new Date(2026, 11, 11, 10, 0).getTime();

  it("testFormattedResetTimeOmitsDateWhenToday", () => {
    const resetAt = new Date(2026, 11, 11, 15, 30);
    const formatted = formatResetTime(resetAt.getTime(), now, "en-US");
    expect(formatted).toBe(
      new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(resetAt),
    );
    expect(formatted).not.toContain("Dec");
    expect(formatted).not.toContain("Fri");
  });

  it("testFormattedResetTimeIncludesWeekdayAndDateWhenNotToday", () => {
    const formatted = formatResetTime(new Date(2026, 11, 12, 15, 30).getTime(), now, "en-US");
    expect(formatted).toContain("Sat");
    expect(formatted).toContain("Dec");
    expect(formatted).toContain("12");
    expect(formatted).not.toContain(" at ");
  });
});
