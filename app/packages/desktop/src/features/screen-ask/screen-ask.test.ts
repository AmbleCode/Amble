import { describe, expect, it, vi } from "vitest";
import type { ScreenCapture, ScreenWindow } from "./capture.js";
import { ScreenAskController, type ControllerPorts } from "./controller.js";
import { isExcludedApp } from "./exclusions.js";
import { createWindowsGuard, parseScan, windowsScanScript, type Guard } from "./guard.js";
import { blackOut, type Bitmap } from "./redact.js";
import { readSelection, type NativeSelectionReader } from "./selection.js";
import { coerceScreenAskPatch, ScreenAskSettingsSchema } from "./settings.js";

const blank = (width = 100, height = 100): Bitmap => ({
  width,
  height,
  data: Buffer.alloc(width * height * 4, 0xaa),
});
const pixel = (bitmap: Bitmap, x: number, y: number) =>
  bitmap.data.readUInt32LE((y * bitmap.width + x) * 4);
const BLACK = 0xff000000;
const UNTOUCHED = 0xaaaaaaaa;

const window_ = (id: number, app: string, x: number, pid = id): ScreenWindow => ({
  id,
  pid,
  app,
  title: `${app} window`,
  rect: { x, y: 0, width: 20, height: 100 },
});

function setup(
  options: {
    focus?: { app: string; password?: boolean; pid?: number };
    selected?: string;
    windows?: ScreenWindow[];
    fields?: Guard["passwords"];
    missing?: ControllerPorts["missingPermissions"];
    followUps?: boolean;
  } = {},
) {
  const focus = { pid: 10, password: false, secureInput: false, app: "notepad", ...options.focus };
  const frozen = blank();
  const seen: { overlay?: Bitmap } = {};
  const ask = vi.fn(async () => "An answer");
  const windows = options.windows ?? [];
  const capture: ScreenCapture = {
    windows: () => windows,
    display: async () => ({ png: Buffer.from("display"), origin: { x: 0, y: 0 }, scale: 1 }),
    window: async () => ({ png: Buffer.from("window"), origin: { x: 0, y: 0 }, scale: 1 }),
  };
  const selection = vi.fn(() =>
    options.selected === undefined
      ? null
      : { text: options.selected, programName: `${focus.app}.exe`, fromPointerWindow: false },
  );
  const restore = vi.fn();
  const ports: ControllerPorts = {
    ownPid: 1,
    platform: "win32",
    settings: async () => ({
      excludedApps: ["Secret Notes"],
      provider: null,
      model: null,
      thinkingOptionId: null,
    }),
    remember: async () => undefined,
    missingPermissions: options.missing ?? (() => []),
    guard: {
      focus: async () => focus,
      passwords: options.fields ?? (async (list) => new Map(list.map((w) => [w.id, []]))),
    },
    selection,
    capture: () => capture,
    display: () => ({ x: 0, y: 0, width: 100, height: 100, cursor: { x: 5, y: 5 } }),
    capturePoint: () => ({ x: 50, y: 50 }),
    hideOwnWindows: async () => restore,
    images: {
      decode: () => frozen,
      fit: (bitmap) => bitmap,
      dataUrl: (bitmap) => {
        seen.overlay ??= { ...bitmap, data: Buffer.from(bitmap.data) };
        return "data:image/png;base64,AA==";
      },
      encode: (bitmap) => ({ mimeType: "image/png", data: bitmap.data.toString("base64") }),
    },
    host: {
      targets: async () => ({
        targets: [
          { provider: "claude", providerLabel: "Claude", models: [{ id: "m1", label: "M1" }] },
        ],
        followUps: options.followUps ?? true,
        effort: false,
      }),
      ask,
    },
    changed: () => undefined,
  };
  const controller = new ScreenAskController(ports);
  return { controller, ask, selection, restore, frozen, seen };
}

const open = (controller: ScreenAskController) => controller.open(async () => undefined);
const whole = { x: 0, y: 0, width: 100, height: 100 };
const send = (controller: ScreenAskController, extra: { text?: string } = {}) =>
  controller.send({ question: "What is this?", ...extra });

describe("highlighted text", () => {
  it("sends only the question and the text left in the box, after Send", async () => {
    const { controller, ask } = setup({ selected: "hello secret world" });
    await open(controller);
    expect(controller.state().capture).toMatchObject({ kind: "text", source: "notepad" });
    expect(ask).not.toHaveBeenCalled();
    await send(controller, { text: "hello world" });
    expect(ask).toHaveBeenCalledWith(
      { provider: "claude", model: "m1", question: "What is this?", text: "hello world" },
      expect.anything(),
    );
    expect(controller.state().answer).toBe("An answer");
  });

  it.each([
    [{ app: "chrome", password: true }, "password-field"],
    [{ app: "1Password" }, "excluded-app"],
    [{ app: "Secret Notes" }, "excluded-app"],
    [{ app: "amble", pid: 1 }, "excluded-app"],
  ])("does not read the selection for %o", async (focus, notice) => {
    const { controller, selection } = setup({ focus, selected: "do not read" });
    await open(controller);
    expect(selection).not.toHaveBeenCalled();
    expect(controller.state()).toMatchObject({ capture: null, notice });
  });

  it("reads nothing when the password check cannot run", async () => {
    const { controller, selection } = setup({ selected: "x" });
    const broken = controller as unknown as { ports: ControllerPorts };
    broken.ports.guard.focus = async () => {
      throw new Error("blocked");
    };
    await open(controller);
    expect(selection).not.toHaveBeenCalled();
    expect(controller.state().notice).toBe("check-failed");
  });

  it("forgets everything when closed", async () => {
    const { controller, ask } = setup({ selected: "text" });
    await open(controller);
    controller.close();
    expect(controller.state().capture).toBeNull();
    await send(controller, { text: "text" });
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("pictures", () => {
  it("blacks out excluded apps and password fields before the overlay sees them", async () => {
    const { controller, seen, restore } = setup({
      windows: [window_(2, "Bitwarden", 0), window_(3, "chrome", 40), window_(4, "locked", 70)],
      fields: async () =>
        new Map([
          [3, [{ x: 45, y: 50, width: 5, height: 5 }]],
          [4, null],
        ]),
    });
    await open(controller);
    const overlay = seen.overlay!;
    expect(pixel(overlay, 10, 10)).toBe(BLACK); // excluded app
    expect(pixel(overlay, 47, 52)).toBe(BLACK); // password field
    expect(pixel(overlay, 80, 10)).toBe(BLACK); // could not be checked
    expect(pixel(overlay, 30, 10)).toBe(UNTOUCHED);
    expect(restore).toHaveBeenCalled();
    expect(controller.state().windows.map((entry) => entry.id)).toEqual([3, 4]);
  });

  it("freezes the screen before the overlay shows, and hands it over only blacked out", async () => {
    const { controller, restore } = setup({ windows: [window_(2, "Bitwarden", 0)] });
    await controller.open(async () => {
      expect(restore).toHaveBeenCalled();
      expect(controller.state()).toMatchObject({ frozen: null, busy: "capturing" });
    });
    expect(controller.state()).toMatchObject({
      frozen: "data:image/png;base64,AA==",
      busy: null,
      notice: "hidden-areas",
    });
  });

  it("sends only the region that was dragged", async () => {
    const { controller } = setup();
    await open(controller);
    controller.selectRegion({ x: 10, y: 20, width: 30, height: 40 });
    expect(controller.state().capture).toMatchObject({
      kind: "picture",
      width: 30,
      height: 40,
      rect: { x: 10, y: 20, width: 30, height: 40 },
    });
  });

  it("offers no excluded window and refuses one it cannot check", async () => {
    const { controller, ask } = setup({
      windows: [window_(2, "KeePassXC", 0), window_(3, "chrome", 40)],
      fields: async () => new Map([[3, null]]),
    });
    await open(controller);
    expect(controller.state().windows.map((entry) => entry.id)).toEqual([3]);
    await controller.pickWindow(3);
    expect(controller.state()).toMatchObject({ capture: null, notice: "window-unchecked" });
    await send(controller);
    expect(ask).not.toHaveBeenCalled();
  });

  it("applies the person's black-out to what is sent", async () => {
    const { controller, ask } = setup({ windows: [] });
    await open(controller);
    controller.selectRegion(whole);
    controller.blackOut({ x: 0, y: 0, width: 10, height: 10 });
    const sent = blank();
    blackOut(sent, [{ x: 0, y: 0, width: 10, height: 10 }]);
    await send(controller);
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({
        image: { mimeType: "image/png", data: sent.data.toString("base64") },
      }),
      expect.anything(),
    );
  });

  it("captures nothing without the system permissions", async () => {
    const { controller, restore } = setup({ missing: () => ["screen"] });
    await open(controller);
    controller.selectRegion(whole);
    expect(restore).not.toHaveBeenCalled();
    expect(controller.state()).toMatchObject({ capture: null, notice: "permissions" });
  });
});

describe("a picture for the chat draft", () => {
  it("reads no highlighted text and gives only the confirmed picture", async () => {
    const { controller, ask, selection } = setup({ selected: "do not read" });
    await controller.open(async () => undefined, "attach");
    expect(selection).not.toHaveBeenCalled();
    expect(controller.takePicture()).toBeNull();
    controller.selectRegion(whole);
    expect(controller.takePicture()).not.toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it("gives no picture from an ordinary ask", async () => {
    const { controller } = setup();
    await open(controller);
    controller.selectRegion(whole);
    expect(controller.takePicture()).toBeNull();
  });
});

describe("the chat window", () => {
  it("sends a follow-up with the same capture, the same model and the earlier turns", async () => {
    const { controller, ask } = setup({ selected: "captured text" });
    await open(controller);
    await send(controller, { text: "approved text" });
    controller.keepChat();
    await controller.followUp("And then?");
    expect(ask).toHaveBeenLastCalledWith(
      {
        provider: "claude",
        model: "m1",
        text: "approved text",
        question: "And then?",
        history: [{ question: "What is this?", answer: "An answer" }],
      },
      expect.anything(),
    );
    expect(controller.state().turns.map((turn) => turn.question)).toEqual([
      "What is this?",
      "And then?",
    ]);
  });

  it("captures and changes nothing once the chat has taken over", async () => {
    const { controller, ask, restore, seen } = setup({ windows: [window_(3, "chrome", 40)] });
    await open(controller);
    controller.selectRegion(whole);
    await send(controller);
    const sent = controller.state().capture;
    controller.keepChat();
    restore.mockClear();
    expect(controller.state()).toMatchObject({ frozen: null, windows: [], capture: sent });
    expect(seen.overlay).toBeDefined();
    controller.selectRegion({ x: 0, y: 0, width: 5, height: 5 });
    await controller.pickWindow(3);
    controller.blackOut(whole);
    controller.remove();
    await send(controller);
    expect(controller.state().capture).toEqual(sent);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(restore).not.toHaveBeenCalled();
  });

  it("keeps a failed question and lets it be asked again", async () => {
    const { controller, ask } = setup({ selected: "text" });
    ask.mockRejectedValueOnce(new Error("offline"));
    await open(controller);
    await send(controller, { text: "text" });
    controller.keepChat();
    expect(controller.state()).toMatchObject({
      notice: "answer-failed",
      question: "What is this?",
      turns: [],
    });
    await controller.followUp("What is this?");
    expect(controller.state()).toMatchObject({ notice: null, question: null });
    expect(controller.state().turns).toHaveLength(1);
  });

  it("offers no follow-up on a host without it", async () => {
    const { controller, ask } = setup({ selected: "text", followUps: false });
    await open(controller);
    await send(controller, { text: "text" });
    await controller.followUp("More?");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("sends nothing more after it is closed", async () => {
    const { controller, ask } = setup({ selected: "text" });
    await open(controller);
    await send(controller, { text: "text" });
    controller.close();
    await controller.followUp("More?");
    expect(controller.state().turns).toEqual([]);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("parts", () => {
  it("never starts the hooks and turns the clipboard off before reading", () => {
    const calls: string[] = [];
    const reader = {
      start: () => calls.push("start"),
      disableClipboard: () => calls.push("disableClipboard"),
      getCurrentSelection: () => {
        calls.push("read");
        return { text: "a", programName: "x", method: 1 };
      },
    } as unknown as NativeSelectionReader;
    expect(readSelection(reader)?.text).toBe("a");
    expect(calls).toEqual(["disableClipboard", "read"]);
  });

  it("clips black-outs to the picture", () => {
    const bitmap = blank(10, 10);
    blackOut(bitmap, [{ x: -5, y: 8, width: 8, height: 50 }]);
    expect(pixel(bitmap, 2, 9)).toBe(BLACK);
    expect(pixel(bitmap, 3, 9)).toBe(UNTOUCHED);
    expect(pixel(bitmap, 2, 7)).toBe(UNTOUCHED);
  });

  it("matches password managers by name and leaves other apps alone", () => {
    for (const app of ["1Password.exe", "KeePassXC", "Proton Pass", "Amble"])
      expect(isExcludedApp(app), app).toBe(true);
    for (const app of ["notepad", "chrome", "Code"]) expect(isExcludedApp(app), app).toBe(false);
  });

  it("treats a window the helper never reported as unchecked", () => {
    const keys = new Map([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
    const result = parseScan(['{"id":1,"rects":[[1,2,3,4]]}', '{"id":2,"failed":true}'], keys);
    expect(result.get(1)).toEqual([{ x: 1, y: 2, width: 3, height: 4 }]);
    expect(result.get(2)).toBeNull();
    expect(result.get(3)).toBeNull();
  });

  it("puts only window numbers into the Windows script and fails closed", async () => {
    expect(windowsScanScript([5, Number.NaN, -1])).toContain("$handles = @(5)");
    const guard = createWindowsGuard(async () => ({ lines: [], ok: false }));
    await expect(guard.focus()).rejects.toThrow("SCREEN_ASK_GUARD_UNAVAILABLE");
  });

  it("is off by default and when the saved value is unreadable", () => {
    expect(ScreenAskSettingsSchema.parse(undefined).enabled).toBe(false);
    expect(ScreenAskSettingsSchema.parse({ enabled: "yes" }).enabled).toBe(false);
    expect(coerceScreenAskPatch({ shortcut: "A", enabled: true })).toEqual({ enabled: true });
  });
});

describe("choosing the model", () => {
  const choice = { provider: "claude", model: "m1", thinkingOptionId: "high" };

  it("remembers a pick the host offers and sends its effort", async () => {
    const { controller, ask } = setup({ selected: "text" });
    const ports = (controller as unknown as { ports: ControllerPorts }).ports;
    const targets = await ports.host.targets();
    ports.host.targets = async () => ({ ...targets, effort: true });
    const remember = vi.spyOn(ports, "remember");
    await open(controller);
    await expect(controller.chooseModel(choice)).resolves.toBe(true);
    expect(remember).toHaveBeenCalledWith(choice);
    await send(controller, { text: "text" });
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ thinkingOptionId: "high" }),
      expect.anything(),
    );
  });

  it("refuses a model the host does not offer", async () => {
    const { controller } = setup({ selected: "text" });
    await open(controller);
    await expect(controller.chooseModel({ ...choice, provider: "opencode" })).resolves.toBe(false);
    expect(controller.state().provider).toBe("claude");
  });

  it("keeps saying why there is no model after a selection, and can ask again", async () => {
    const { controller } = setup({ selected: "text" });
    const ports = (controller as unknown as { ports: ControllerPorts }).ports;
    const listed = ports.host.targets;
    ports.host.targets = async () => {
      throw new Error("down");
    };
    await open(controller);
    controller.useText();
    expect(controller.state()).toMatchObject({ modelProblem: "host-unavailable", model: null });
    ports.host.targets = listed;
    await controller.reloadModels();
    expect(controller.state()).toMatchObject({ modelProblem: null, model: "m1" });
  });
});
