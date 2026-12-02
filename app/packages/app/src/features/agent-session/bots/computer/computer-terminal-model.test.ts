import { describe, expect, it } from "vitest";
import type {
  SongLiveBrowserResult,
  SongLiveControlState,
} from "@getpaseo/protocol/song-live-browser";
import {
  computerTerminalModel,
  pickBotTerminal,
  type ComputerTerminalInput,
} from "./computer-terminal-model";
import { botsComputerPaneKeys as K } from "./computer-pane-keys";

const idle: SongLiveControlState = {
  botId: "b",
  holder: "bot",
  heldBy: null,
  request: null,
  resumeSnapshotRequired: false,
  recoveryRequired: false,
};
const result = (
  state: Partial<SongLiveControlState>,
  extra: Partial<SongLiveBrowserResult> = {},
): SongLiveBrowserResult => ({
  state: { ...idle, ...state },
  heldByYou: false,
  interactive: true,
  frame: null,
  ...extra,
});
const input = (over: Partial<ComputerTerminalInput> = {}): ComputerTerminalInput => ({
  hasChat: true,
  hostOnline: true,
  supported: true,
  result: result({}),
  errorCode: null,
  failed: false,
  busyAction: null,
  list: "ready",
  terminalId: "t1",
  ...over,
});
const holding = () => result({ holder: "human", heldBy: "me" }, { heldByYou: true });

describe("computerTerminalModel", () => {
  it("shows the terminal watch-only while the Bot has control, with Take control", () => {
    expect(computerTerminalModel(input())).toMatchObject({
      kind: "bot_has_control",
      surface: "terminal",
      typing: false,
      action: "take",
      detail: K.terminal.detail.botHas,
    });
  });

  it("lets this person type only while they hold the computer", () => {
    expect(computerTerminalModel(input({ result: holding() }))).toMatchObject({
      kind: "you_have_control",
      surface: "terminal",
      typing: true,
      action: "release",
      detail: K.terminal.detail.youHave,
    });
  });

  it("never types while another device holds, a take or hand back is in flight, or control is unknown", () => {
    const other = result({ holder: "human", heldBy: "someone" }, { heldByYou: false });
    expect(computerTerminalModel(input({ result: other })).typing).toBe(false);
    expect(computerTerminalModel(input({ result: holding(), busyAction: "release" })).typing).toBe(
      false,
    );
    expect(computerTerminalModel(input({ busyAction: "take" })).typing).toBe(false);
    expect(computerTerminalModel(input({ result: null })).typing).toBe(false);
  });

  it("says there is no terminal yet, with no action, once the list is known", () => {
    expect(computerTerminalModel(input({ terminalId: null }))).toMatchObject({
      kind: "no_terminal",
      surface: "none",
      action: null,
      typing: false,
      status: K.terminal.status.none,
    });
  });

  it("keeps list loading and a failed list distinct, and a failed list can be retried", () => {
    expect(computerTerminalModel(input({ list: "loading", terminalId: null }))).toMatchObject({
      kind: "loading",
      surface: "none",
      status: K.terminal.status.loading,
    });
    expect(computerTerminalModel(input({ list: "failed", terminalId: null }))).toMatchObject({
      kind: "failed",
      offerRetry: true,
      status: K.terminal.status.listFailed,
    });
  });

  it("shows no terminal and no action when there is no chat, the computer is offline or access is denied", () => {
    for (const over of [
      { hasChat: false },
      { hostOnline: false },
      { result: null, failed: true, errorCode: "SONG_LIVE_DENIED" },
    ] as const) {
      expect(computerTerminalModel(input(over))).toMatchObject({
        surface: "none",
        action: null,
        typing: false,
      });
    }
    expect(computerTerminalModel(input({ hasChat: false })).detail).toBe(K.terminal.detail.noChat);
    expect(computerTerminalModel(input({ hostOnline: false })).detail).toBe(
      K.terminal.detail.offline,
    );
  });

  it("is honest when control is unavailable: the terminal may be watched, never typed into", () => {
    expect(computerTerminalModel(input({ supported: false, result: null }))).toMatchObject({
      kind: "unsupported",
      surface: "terminal",
      typing: false,
      action: null,
      status: K.terminal.status.noControl,
    });
    const revoked = computerTerminalModel(
      input({ result: null, failed: true, errorCode: "SONG_LIVE_REVOKED" }),
    );
    expect(revoked).toMatchObject({ kind: "no_grant", typing: false, offerSettings: true });
    expect(revoked.detail).toBe(K.terminal.detail.noGrant);
  });

  it("asks the person to check the terminal after a restart, then returns to the Bot", () => {
    const model = computerTerminalModel(input({ result: result({ recoveryRequired: true }) }));
    expect(model).toMatchObject({
      kind: "recovery",
      action: "check",
      actionLabel: K.terminal.action.check,
      status: K.terminal.status.recovery,
      typing: false,
    });
  });

  it("shows the Bot's help request as the screen does", () => {
    const waiting = result({
      request: { status: "waiting", reason: "Log in", requestedAt: 1, expiresAt: 2 },
    });
    expect(computerTerminalModel(input({ result: waiting }))).toMatchObject({
      kind: "help",
      reason: "Log in",
      action: "take",
      surface: "terminal",
    });
  });
});

describe("pickBotTerminal", () => {
  it("returns null for no terminals and ignores workspace scripts", () => {
    expect(pickBotTerminal([])).toBeNull();
    expect(pickBotTerminal([{ id: "s", isScript: true }])).toBeNull();
  });

  it("picks the newest the Bot opened; one without a time is oldest; a tie keeps the later", () => {
    expect(
      pickBotTerminal([
        { id: "old", createdAt: "2026-11-20T10:00:00Z" },
        { id: "new", createdAt: "2026-11-20T11:00:00Z" },
        { id: "script", createdAt: "2026-11-20T12:00:00Z", isScript: true },
        { id: "none" },
      ]),
    ).toBe("new");
    expect(pickBotTerminal([{ id: "a" }, { id: "b" }])).toBe("b");
  });
});
