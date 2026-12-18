import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const show = vi.fn();
  const supported = vi.fn(() => true);
  const construct = vi.fn(function () {
    return { show, on: vi.fn(), close: vi.fn() };
  });
  return {
    show,
    supported,
    construct,
    settings: { notifications: { playSound: false } },
    app: { isPackaged: false, name: "Amble" },
    handlers: new Map<string, (...args: unknown[]) => unknown>(),
  };
});
vi.mock("electron", () => ({
  app: mocks.app,
  Notification: Object.assign(mocks.construct, { isSupported: mocks.supported }),
  BrowserWindow: {},
  nativeImage: {},
  ipcMain: {
    handle: (name: string, handler: (...args: unknown[]) => unknown) =>
      mocks.handlers.set(name, handler),
  },
}));
vi.mock("node:fs", () => ({ existsSync: () => false }));
vi.mock("../settings/desktop-settings-electron.js", () => ({
  getDesktopSettingsStore: () => ({ get: async () => mocks.settings }),
}));
import {
  registerNotificationHandlers,
  ensureNotificationCenterRegistration,
} from "./notifications.js";

const originalPlatform = process.platform;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.handlers.clear();
  mocks.app.isPackaged = false;
  mocks.supported.mockReturnValue(true);
  Object.defineProperty(process, "platform", { value: "win32" });
  registerNotificationHandlers(() => true);
});
afterEach(() => Object.defineProperty(process, "platform", { value: originalPlatform }));

function invoke(name: string, ...args: unknown[]) {
  const handler = mocks.handlers.get(`paseo:notification:${name}`);
  if (!handler) throw new Error("Notification IPC handler missing");
  return handler(...args);
}

it("never probes or constructs native notifications in unpackaged Windows", async () => {
  expect(invoke("isSupported")).toBe(false);
  await expect(invoke("send", {}, { title: "Test" })).resolves.toBe(false);
  ensureNotificationCenterRegistration();
  expect(mocks.supported).not.toHaveBeenCalled();
  expect(mocks.construct).not.toHaveBeenCalled();
});

it.each([
  { platform: "win32", packaged: true },
  { platform: "darwin", packaged: false },
  { platform: "linux", packaged: false },
])(
  "preserves notification delivery on $platform packaged=$packaged",
  async ({ platform, packaged }) => {
    Object.defineProperty(process, "platform", { value: platform });
    mocks.app.isPackaged = packaged;
    expect(invoke("isSupported")).toBe(true);
    await expect(invoke("send", {}, { title: "Test" })).resolves.toBe(true);
    expect(mocks.construct).toHaveBeenCalledOnce();
    expect(mocks.show).toHaveBeenCalledOnce();
  },
);

it.each([
  { playSound: true, silent: undefined, expected: false },
  { playSound: true, silent: true, expected: true },
  { playSound: false, silent: undefined, expected: true },
  { playSound: false, silent: true, expected: true },
])(
  "system sound is off=$expected with Play sound $playSound and silent $silent",
  async ({ playSound, silent, expected }) => {
    Object.defineProperty(process, "platform", { value: "linux" });
    mocks.settings.notifications.playSound = playSound;
    await invoke("send", {}, { title: "Test", ...(silent ? { silent } : {}) });
    expect(mocks.construct).toHaveBeenCalledWith(expect.objectContaining({ silent: expected }));
  },
);

it("retains the platform unsupported result for packaged Windows", async () => {
  mocks.app.isPackaged = true;
  mocks.supported.mockReturnValue(false);
  expect(invoke("isSupported")).toBe(false);
  await expect(invoke("send", {}, { title: "Test" })).resolves.toBe(false);
  expect(mocks.construct).not.toHaveBeenCalled();
});
