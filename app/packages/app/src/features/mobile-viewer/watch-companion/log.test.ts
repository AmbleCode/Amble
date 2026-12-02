import { describe, expect, it } from "vitest";
import {
  boundWatchLog,
  formatWatchLogReport,
  parseWatchLogBatch,
  parseWatchLogLine,
  serializeWatchLogEvent,
  summarizeWatchLog,
  WATCH_LOG_PHONE_MAX_BYTES,
} from "./log";

const line = (value: unknown) => JSON.stringify(value);

describe("watch problem log", () => {
  it("accepts only allowed metadata fields", () => {
    expect(parseWatchLogLine(line({ at: 1, kind: "voice", code: "VOICE_FAILED" }))).toEqual({
      at: 1,
      kind: "voice",
      code: "VOICE_FAILED",
    });
    expect(
      parseWatchLogLine(line({ at: 1, kind: "send", count: 2, bytes: 10, durationMs: 30 })),
    ).toEqual({ at: 1, kind: "send", count: 2, bytes: 10, durationMs: 30 });
  });

  it("rejects a content-shaped field instead of forwarding it", () => {
    for (const value of [
      { at: 1, kind: "voice", text: "my secret note" },
      { at: 1, kind: "voice", title: "Build" },
      { at: 1, kind: "voice", path: "/private/source" },
      { at: 1, kind: "voice", command: "gh auth login" },
    ])
      expect(parseWatchLogLine(line(value))).toBeNull();
  });

  it("rejects unknown kinds, free-text codes and malformed metrics", () => {
    expect(parseWatchLogLine(line({ at: 1, kind: "chat" }))).toBeNull();
    expect(parseWatchLogLine(line({ at: 1, kind: "voice", code: "it broke" }))).toBeNull();
    expect(parseWatchLogLine(line({ at: 1, kind: "voice", code: "lowercase" }))).toBeNull();
    expect(parseWatchLogLine(line({ at: 1, kind: "voice", count: -1 }))).toBeNull();
    expect(parseWatchLogLine(line({ at: 1, kind: "voice", bytes: 1.5 }))).toBeNull();
    expect(parseWatchLogLine(line({ at: 1, kind: "voice", durationMs: "10" }))).toBeNull();
    expect(parseWatchLogLine(line({ at: -1, kind: "voice" }))).toBeNull();
    expect(parseWatchLogLine("not json")).toBeNull();
  });

  it("parses a batch and drops only invalid lines", () => {
    const text = [
      line({ at: 3, kind: "link", code: "REACHABLE" }),
      "not json",
      line({ at: 1, kind: "snapshot", bytes: 900 }),
      line({ at: 2, kind: "voice", text: "hidden" }),
    ].join("\n");
    expect(parseWatchLogBatch(text)).toEqual([
      { at: 3, kind: "link", code: "REACHABLE" },
      { at: 1, kind: "snapshot", bytes: 900 },
    ]);
    expect(
      parseWatchLogBatch(
        JSON.stringify([
          { at: 4, kind: "call", durationMs: 500 },
          { at: 5, kind: "call", text: "hidden" },
        ]),
      ),
    ).toEqual([{ at: 4, kind: "call", durationMs: 500 }]);
  });

  it("serializes only a valid event", () => {
    expect(
      serializeWatchLogEvent({
        at: 1,
        kind: "approval",
        code: "ALLOWED_ONCE",
      }),
    ).toBe('{"at":1,"kind":"approval","code":"ALLOWED_ONCE"}');
    expect(
      serializeWatchLogEvent({
        at: 1,
        kind: "approval",
        code: "not a code",
      }),
    ).toBeNull();
  });

  it("keeps the newest whole lines under the byte cap", () => {
    const events = Array.from({ length: 40 }, (_, index) => ({
      at: index,
      kind: "voice" as const,
      count: index,
    }));
    const text = events.map((event) => line(event)).join("\n");
    const start = text.indexOf(line(events[30]!));
    const bounded = boundWatchLog(text, text.length - start + 1);
    const parsed = parseWatchLogBatch(bounded);
    expect(parsed.at(-1)).toEqual(events.at(-1));
    expect(parsed.length).toBeLessThan(events.length);
    expect(bounded).not.toMatch(/\n$/u);
  });

  it("drops a line larger than the cap rather than keeping a partial one", () => {
    const huge = line({ at: 1, kind: "snapshot", bytes: 999_999_999 });
    expect(boundWatchLog(`${huge}\n${line({ at: 2, kind: "link" })}`, 20)).toBe("");
  });

  it("summarizes and formats without content", () => {
    const text = [
      line({ at: 10, kind: "voice", code: "VOICE_FAILED", durationMs: 4_000 }),
      line({ at: 20, kind: "voice", code: "VOICE_FAILED" }),
      line({ at: 30, kind: "approval", code: "ALLOWED_ONCE" }),
    ].join("\n");
    expect(summarizeWatchLog(text)).toMatchObject({
      events: 3,
      firstAt: 10,
      lastAt: 30,
      kinds: { voice: 2, approval: 1 },
    });
    const report = formatWatchLogReport(text);
    expect(report).toContain("kind=voice");
    expect(report).toContain("durationMs=4000");
    expect(report).not.toContain("note");
  });

  it("uses a 4 MB phone cap by default", () => {
    expect(WATCH_LOG_PHONE_MAX_BYTES).toBe(4_194_304);
  });
});
