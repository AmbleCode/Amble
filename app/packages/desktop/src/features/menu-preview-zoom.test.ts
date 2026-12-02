import { expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  on: vi.fn(),
  settings: vi.fn(async () => ({ interfaceZoom: 110 })),
}));
vi.mock("electron", () => ({
  app: { on: fixture.on },
  Menu: { buildFromTemplate: vi.fn(), setApplicationMenu: vi.fn() },
  BrowserWindow: {},
  ipcMain: { handle: vi.fn() },
}));
vi.mock("../settings/desktop-settings-electron.js", () => ({
  getDesktopSettingsStore: () => ({ get: fixture.settings }),
}));
vi.mock("./browser-access/browser-webviews/index.js", () => ({
  getActivePaseoBrowserWebContentsForHostWindow: vi.fn(),
}));

import { setupApplicationMenu } from "./menu.js";

it("retains host interface zoom without registering it on an offscreen preview", async () => {
  setupApplicationMenu({ onNewWindow: vi.fn(), isTrustedRequest: () => true });
  const created = fixture.on.mock.calls.find(([event]) => event === "browser-window-created")?.[1];
  const preview = { webContents: { isOffscreen: () => true, on: vi.fn() } };
  created({}, preview);
  expect(preview.webContents.on).not.toHaveBeenCalled();
  expect(fixture.settings).not.toHaveBeenCalled();

  const host = {
    isDestroyed: () => false,
    webContents: {
      isOffscreen: () => false,
      isDestroyed: () => false,
      on: vi.fn(),
      setZoomFactor: vi.fn(),
    },
  };
  created({}, host);
  const loaded = host.webContents.on.mock.calls.find(([event]) => event === "did-finish-load")?.[1];
  loaded();
  await vi.waitFor(() => expect(host.webContents.setZoomFactor).toHaveBeenCalledWith(1.1));
});
