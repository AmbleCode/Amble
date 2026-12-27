import { describe, expect, it } from "vitest";
import type {
  BotLiveBrowserResult,
  BotLiveControlState,
} from "@getpaseo/protocol/bot-live-browser";
import { computerScreenModel, type ComputerScreenInput } from "./computer-pane-model";
import { botsComputerPaneKeys as K } from "./computer-pane-keys";
import { botsComputerPaneResources } from "../../../../i18n/resources/bots-computer-pane";

const idle: BotLiveControlState = {
  botId: "b",
  holder: "bot",
  heldBy: null,
  request: null,
  resumeSnapshotRequired: false,
  recoveryRequired: false,
};
const result = (
  state: Partial<BotLiveControlState>,
  extra: Partial<BotLiveBrowserResult> = {},
): BotLiveBrowserResult => ({
  state: { ...idle, ...state },
  heldByYou: false,
  interactive: true,
  frame: null,
  ...extra,
});
const input = (over: Partial<ComputerScreenInput> = {}): ComputerScreenInput => ({
  hasChat: true,
  hostOnline: true,
  supported: true,
  result: result({}),
  errorCode: null,
  failed: false,
  busyAction: null,
  paused: false,
  localWebview: false,
  ...over,
});
const holding = (extra: Partial<BotLiveBrowserResult> = {}) =>
  result({ holder: "human", heldBy: "me" }, { heldByYou: true, ...extra });

describe("computerScreenModel", () => {
  it("keeps no chat, offline, unsupported and loading distinct, in that order of precedence", () => {
    expect(computerScreenModel(input({ hasChat: false, hostOnline: false })).kind).toBe("no_chat");
    expect(computerScreenModel(input({ hostOnline: false })).kind).toBe("offline");
    expect(computerScreenModel(input({ supported: false, result: null })).kind).toBe("unsupported");
    expect(computerScreenModel(input({ result: null })).kind).toBe("loading");
  });

  it("names the host-refusal codes", () => {
    const failed = (errorCode: string | null) =>
      computerScreenModel(input({ result: null, failed: true, errorCode })).kind;
    expect(failed("BOT_LIVE_DENIED")).toBe("denied");
    expect(failed("BOT_LIVE_REVOKED")).toBe("no_grant");
    expect(failed("BOT_CAPABILITY_UNAVAILABLE")).toBe("unsupported");
    expect(failed("BOT_LIVE_UNAVAILABLE")).toBe("failed");
    expect(failed(null)).toBe("failed");
    expect(
      computerScreenModel(input({ result: null, errorCode: "BOT_LIVE_REVOKED" })),
    ).toMatchObject({ offerSettings: true });
    expect(computerScreenModel(input({ result: null, failed: true }))).toMatchObject({
      offerRetry: true,
      action: null,
    });
  });

  it("offers no control without a browser grant, and watches only when there is a picture", () => {
    expect(computerScreenModel(input({ noGrant: true }))).toMatchObject({
      kind: "no_grant",
      action: null,
      surface: "none",
      offerSettings: true,
    });
    expect(computerScreenModel(input({ noGrant: true, watched: "frame" }))).toMatchObject({
      kind: "no_grant",
      action: null,
      surface: "frame",
      detail: K.detail.watching,
    });
    // A recovery still needs its own button: confirming a page needs no grant.
    expect(
      computerScreenModel(input({ noGrant: true, result: result({ recoveryRequired: true }) }))
        .action,
    ).toBe("check");
  });

  it("says the Bot has control and offers Take control", () => {
    expect(computerScreenModel(input())).toMatchObject({
      kind: "bot_has_control",
      status: K.status.botHasControl,
      action: "take",
      actionLabel: K.action.take,
      actionDisabled: false,
      surface: "frame",
      detail: null,
    });
  });

  it("is honest when the channel is passive (screenshots only)", () => {
    const model = computerScreenModel(input({ result: result({}, { interactive: false }) }));
    expect(model.kind).toBe("bot_has_control");
    expect(model.detail).toBe(K.detail.screenshots);
    expect(model.action).toBe("take");
  });

  it("shows the finishing state while a take is in flight and disables the button", () => {
    expect(computerScreenModel(input({ busyAction: "take" }))).toMatchObject({
      kind: "transitioning",
      status: K.status.transitioning,
      actionDisabled: true,
      actionPending: true,
      action: "take",
    });
  });

  it("shows handing back while a release is in flight", () => {
    expect(computerScreenModel(input({ result: holding(), busyAction: "release" }))).toMatchObject({
      kind: "handing_back",
      actionDisabled: true,
    });
  });

  it("says you have control and offers Hand back", () => {
    expect(computerScreenModel(input({ result: holding() }))).toMatchObject({
      kind: "you_have_control",
      action: "release",
      actionLabel: K.action.release,
      detail: K.detail.youPaused,
    });
  });

  it("sends a passive channel to the real tab, and uses the real webview when local", () => {
    const held = holding({ interactive: false });
    expect(computerScreenModel(input({ result: held })).detail).toBe(K.detail.youTab);
    expect(computerScreenModel(input({ result: held, localWebview: true }))).toMatchObject({
      surface: "webview",
      detail: K.detail.youPaused,
    });
  });

  it("keeps frames, not the webview, while the Bot has control on this computer", () => {
    expect(computerScreenModel(input({ localWebview: true })).surface).toBe("frame");
  });

  it("lets any owner hand back when another device holds control", () => {
    const other = result({ holder: "human", heldBy: "phone" }, { heldByYou: false });
    expect(computerScreenModel(input({ result: other }))).toMatchObject({
      kind: "other_has_control",
      action: "release",
    });
  });

  it("states recovery, help with the reason the Bot gave, and ended control", () => {
    expect(
      computerScreenModel(input({ result: result({ recoveryRequired: true }) })),
    ).toMatchObject({ kind: "recovery", action: "check", actionLabel: K.action.check });
    const request = {
      status: "waiting" as const,
      reason: "Sign in to the bank",
      requestedAt: 1,
      expiresAt: 2,
    };
    expect(computerScreenModel(input({ result: result({ request }) }))).toMatchObject({
      kind: "help",
      reason: "Sign in to the bank",
      detail: null,
      action: "take",
    });
    const ended = result({ request: { ...request, status: "interrupted" } });
    expect(computerScreenModel(input({ result: ended }))).toMatchObject({
      kind: "interrupted",
      action: "take",
    });
  });

  it("replaces the frame with a paused surface while a secret field has focus", () => {
    expect(computerScreenModel(input({ paused: true })).surface).toBe("paused");
  });

  it("keeps the real tab on this computer when the host has no live screen", () => {
    const model = computerScreenModel(
      input({ supported: false, result: null, localWebview: true }),
    );
    expect(model).toMatchObject({
      kind: "unsupported",
      surface: "webview",
      detail: K.detail.unsupportedLocal,
      hideSettings: true,
    });
  });

  it("offers the computer settings only where grants are the way forward", () => {
    expect(computerScreenModel(input({ supported: false, result: null })).hideSettings).toBe(true);
    expect(
      computerScreenModel(input({ errorCode: "BOT_LIVE_REVOKED", result: null })).hideSettings,
    ).toBe(false);
  });
});

function flat(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  return Object.assign(
    {},
    ...Object.entries(value as object).map(([key, child]) =>
      flat(child, prefix ? `${prefix}.${key}` : key),
    ),
  );
}

describe("pane keys and catalogs", () => {
  it("every key the pane reads exists in the English catalog, and nothing is unused", () => {
    const english = Object.keys(flat(botsComputerPaneResources.en, "botsComputerPane")).sort();
    expect(Object.keys(flat(K)).length).toBeGreaterThan(0);
    expect(Object.values(flat(K)).sort()).toEqual(english);
  });

  it("every locale carries the same keys and the same placeholders", () => {
    const placeholders = (text: string) =>
      [...text.matchAll(/\{\{\w+\}\}/g)].map((match) => match[0]).sort();
    const english = flat(botsComputerPaneResources.en);
    for (const [locale, resource] of Object.entries(botsComputerPaneResources)) {
      const strings = flat(resource);
      expect(Object.keys(strings).sort(), locale).toEqual(Object.keys(english).sort());
      for (const [key, value] of Object.entries(strings)) {
        expect(value.trim(), `${locale} ${key}`).not.toBe("");
        expect(placeholders(value), `${locale} ${key}`).toEqual(placeholders(english[key]!));
      }
    }
  });
});

describe("take-over turned off on the computer", () => {
  it("says so instead of offering Take control, and still lets a hold be handed back", () => {
    const off = computerScreenModel(input({ result: result({}, { takeoverOff: true }) }));
    expect(off).toMatchObject({ action: null, actionLabel: null, detail: K.detail.takeoverOff });
    expect(botsComputerPaneResources.en.detail.takeoverOff).toBe(
      "Take-over from other devices is turned off on this computer.",
    );
    const held = computerScreenModel(input({ result: holding({ takeoverOff: true }) }));
    expect(held.action).toBe("release");
  });
});
