import { describe, expect, it } from "vitest";
import {
  SongBotDesktopCallResponseSchema,
  SongBotDesktopResultSchema,
} from "./song-bot-desktop.js";

// Both `open` results share their `kind` and differ by `ok`. A discriminated union refuses that
// pair with "Duplicate discriminator value" inside parse, so a valid response threw instead of
// being accepted or rejected. These cases keep both outcomes parseable and still strict.
describe("song desktop result", () => {
  it("parses an opened session and a refused open without throwing", () => {
    const opened = SongBotDesktopResultSchema.parse({
      kind: "open",
      ok: true,
      url: "https://desk.example.test/session",
      expiresAtMs: 1_800_000_000_000,
    });
    expect(opened).toEqual({
      kind: "open",
      ok: true,
      url: "https://desk.example.test/session",
      expiresAtMs: 1_800_000_000_000,
    });
    expect(
      SongBotDesktopResultSchema.parse({ kind: "open", ok: false, reason: "NOT_RUNNING" }),
    ).toEqual({ kind: "open", ok: false, reason: "NOT_RUNNING" });
  });

  it("still rejects unknown keys on an open result", () => {
    expect(
      SongBotDesktopResultSchema.safeParse({
        kind: "open",
        ok: true,
        url: "https://desk.example.test/session",
        expiresAtMs: 1,
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      SongBotDesktopResultSchema.safeParse({ kind: "open", ok: false, reason: "ELSEWHERE" })
        .success,
    ).toBe(false);
  });

  it("carries both outcomes in a response", () => {
    for (const result of [
      { kind: "open", ok: true, url: "https://desk.example.test/s", expiresAtMs: 5 },
      { kind: "open", ok: false, reason: "NO_CAPACITY" },
      { kind: "status", status: { state: "starting" } },
      null,
    ]) {
      expect(
        SongBotDesktopCallResponseSchema.safeParse({
          type: "song.bot-desktop.response",
          payload: { requestId: "request-1", result, error: null },
        }).success,
      ).toBe(true);
    }
  });
});
