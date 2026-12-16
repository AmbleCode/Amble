import { EventEmitter } from "node:events";
import type { Session, WebContents } from "electron";
import { expect, test, vi } from "vitest";

const windows = vi.hoisted(() => ({ all: [] as { webContents: unknown }[] }));
vi.mock("electron", () => ({
  BrowserWindow: { getAllWindows: () => windows.all },
  desktopCapturer: {},
  dialog: {},
  systemPreferences: {},
}));
import { createAddonCapture, type AddonCaptureDeps } from "./index.js";

const EDITOR = "paseo://addon-video-editor/";
const APP = "paseo://app/h/one";

function fixture(
  input: { answers?: number[]; osAllows?: boolean; platform?: NodeJS.Platform } = {},
) {
  const session = {} as Session;
  const editor = { url: EDITOR, detached: false, processId: 2, routingId: 7 } as Record<
    string,
    unknown
  >;
  const main = { url: APP, detached: false, processId: 1, routingId: 1 } as Record<string, unknown>;
  main.framesInSubtree = [main, editor];
  main.top = main;
  editor.top = main;
  const contents = Object.assign(new EventEmitter(), {
    session,
    mainFrame: main,
    getURL: () => APP,
    isDestroyed: () => false,
  }) as unknown as WebContents;
  windows.all = [{ webContents: contents }];
  const answers = [...(input.answers ?? [])];
  const ask = vi.fn<AddonCaptureDeps["ask"]>(async () => answers.shift() ?? 0);
  const capture = createAddonCapture({
    session,
    appOrigin: "paseo://app",
    scheme: "paseo",
    deps: {
      ask,
      osAllows: async () => input.osAllows ?? true,
      sources: async (kind) =>
        Array.from({ length: 8 }, (_, index) => ({
          id: `${kind}:${index}`,
          name: `${kind} ${index}`,
        })),
      platform: input.platform ?? "linux",
      warn: vi.fn(),
    },
  });
  const media = (mediaTypes: string[], details: object = {}) => {
    const reply = vi.fn();
    const handled = capture.request(contents, "media", reply, {
      requestingUrl: EDITOR,
      isMainFrame: false,
      mediaTypes,
      ...details,
    } as never);
    return { handled, reply };
  };
  const screen = (overrides: object = {}) => {
    const reply = vi.fn();
    capture.displayMedia(
      {
        frame: editor,
        securityOrigin: EDITOR,
        videoRequested: true,
        audioRequested: true,
        userGesture: true,
        ...overrides,
      } as never,
      reply,
    );
    return reply;
  };
  return { capture, contents, editor, main, ask, media, screen };
}

test("the microphone is asked for, with Don't allow first", async () => {
  const f = fixture({ answers: [1] });
  const { handled, reply } = f.media(["audio"]);
  expect(handled).toBe(true);
  await vi.waitFor(() => expect(reply).toHaveBeenCalledWith(true));
  expect(f.ask.mock.calls[0]![1].buttons).toEqual(["Don't allow", "Allow"]);
  expect(f.ask.mock.calls[0]![1].message).toBe("Video editor wants to use your microphone");
});

test("refusing, cancelling or a system block all deny", async () => {
  const refused = fixture({ answers: [0] });
  const first = refused.media(["video"]);
  await vi.waitFor(() => expect(first.reply).toHaveBeenCalledWith(false));

  const blocked = fixture({ answers: [1], osAllows: false, platform: "darwin" });
  const second = blocked.media(["video"]);
  await vi.waitFor(() => expect(second.reply).toHaveBeenCalledWith(false));
  expect(blocked.ask.mock.calls[1]![1].detail).toContain("ADDON_CAPTURE_OS_DENIED");
  expect(blocked.ask.mock.calls[1]![1].detail).toContain("Privacy & Security > Camera");
});

test("only the add-on frame inside the app window is answered", () => {
  const f = fixture();
  expect(f.media(["audio"], { requestingUrl: "paseo://addon-other/" }).handled).toBe(false);
  expect(f.media(["audio"], { requestingUrl: "https://example.com/" }).handled).toBe(false);
  expect(f.media(["audio"], { isMainFrame: true }).handled).toBe(false);
  expect(f.ask).not.toHaveBeenCalled();
});

test("a screen request is answered by the person's choice, then carried out once", async () => {
  const f = fixture({ answers: [1, 2] });
  const asked = f.media([]);
  expect(asked.handled).toBe(true);
  await vi.waitFor(() => expect(asked.reply).toHaveBeenCalledWith(true));
  expect(f.ask.mock.calls[0]![1].buttons).toEqual([
    "Don't allow",
    "Choose a screen",
    "Choose a window",
  ]);
  const reply = f.screen({ audioRequested: false });
  expect(reply).toHaveBeenCalledWith({ video: { id: "screen:1", name: "screen 1" } });
  // The choice is used up; a second request has to ask again.
  expect(f.screen()).toHaveBeenCalledWith({});
});

test("the person picks the screen or window; nothing is picked for them", async () => {
  const f = fixture({ answers: [2, 7, 2], platform: "win32" });
  const asked = f.media([]);
  await vi.waitFor(() => expect(asked.reply).toHaveBeenCalledWith(true));
  const reply = f.screen();
  expect(reply.mock.calls[0]![0]).toEqual({
    video: { id: "window:7", name: "window 7" },
    audio: "loopback",
  });
});

test("a screen request that is cancelled, or comes without a choice, gets nothing", async () => {
  const cancelled = fixture({ answers: [0] });
  const first = cancelled.media([]);
  await vi.waitFor(() => expect(first.reply).toHaveBeenCalledWith(false));
  expect(cancelled.screen()).toHaveBeenCalledWith({});

  const f = fixture({ answers: [1, 1] });
  expect(f.screen()).toHaveBeenCalledWith({});
  expect(f.ask).not.toHaveBeenCalled();
});

test("a chosen screen is not handed over without a click or to another page", async () => {
  const f = fixture({ answers: [1, 1] });
  const asked = f.media([]);
  await vi.waitFor(() => expect(asked.reply).toHaveBeenCalledWith(true));
  expect(f.screen({ userGesture: false })).toHaveBeenCalledWith({});
  expect(f.screen({ frame: f.main })).toHaveBeenCalledWith({});
  expect(f.screen()).toHaveBeenCalledWith({ video: { id: "screen:0", name: "screen 0" } });
});

test("Chromium's own screen permission asks the same question", async () => {
  const f = fixture({ answers: [1, 1] });
  const reply = vi.fn();
  const handled = f.capture.request(f.contents, "display-capture" as never, reply, {
    requestingUrl: EDITOR,
    isMainFrame: false,
  } as never);
  expect(handled).toBe(true);
  await vi.waitFor(() => expect(reply).toHaveBeenCalledWith(true));
  expect(f.ask.mock.calls[0]![1].message).toBe("Video editor wants to record your screen");
});

test("Chromium's screen-capture check is let through for the recorder frame only", () => {
  const f = fixture();
  const ask = (permission: string, details: object) =>
    f.capture.check(f.contents, permission as never, "paseo://addon-video-editor", {
      securityOrigin: EDITOR,
      isMainFrame: false,
      ...details,
    } as never);
  expect(ask("display-capture", {})).toBe(true);
  expect(ask("display-capture", { securityOrigin: "https://example.com/" })).toBeNull();
  expect(ask("display-capture", { isMainFrame: true })).toBeNull();
  expect(f.ask).not.toHaveBeenCalled();
});
