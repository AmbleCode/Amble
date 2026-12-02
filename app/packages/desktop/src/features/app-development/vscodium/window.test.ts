import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import { expect, test, vi } from "vitest";
const consent = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({ dialog: { showMessageBoxSync: consent } }));
import { configureIdeWindow } from "./window.js";

test("unsaved work stays open by default and only explicit Leave overrides the unload guard", () => {
  const webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn() });
  const view = { webContents } as unknown as BrowserWindow;
  configureIdeWindow(view, "http://127.0.0.1:2222");
  const event = { preventDefault: vi.fn() };
  consent.mockReturnValue(0);
  webContents.emit("will-prevent-unload", event);
  expect(event.preventDefault).not.toHaveBeenCalled();
  expect(consent).toHaveBeenCalledWith(
    view,
    expect.objectContaining({ defaultId: 0, cancelId: 0, buttons: ["Stay", "Leave IDE"] }),
  );
  consent.mockReturnValue(1);
  webContents.emit("will-prevent-unload", event);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  const navigate = { preventDefault: vi.fn() };
  webContents.emit("will-navigate", navigate, "paseo://app/");
  expect(navigate.preventDefault).toHaveBeenCalledOnce();
});
