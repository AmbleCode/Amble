import { expect, it } from "vitest";
import { buildApplicationMenuTemplate } from "./menu.js";

it("offers an explicit Windows Quit through Electron's graceful quit role", () => {
  const menu = buildApplicationMenuTemplate({ onNewWindow: () => {} }, false, "win32");
  const file = menu.find((item) => item.label === "File");
  expect(file?.submenu).toContainEqual({ label: "Quit Amble", role: "quit" });
});

it("names the macOS application menu Amble, not the storage app name", () => {
  const menu = buildApplicationMenuTemplate({ onNewWindow: () => {} }, false, "darwin");
  expect(menu[0]?.label).toBe("Amble");
  const items = menu[0]?.submenu as Electron.MenuItemConstructorOptions[];
  const labels = items.filter((item) => item.role).map((item) => [item.role, item.label]);
  expect(labels).toContainEqual(["about", "About Amble"]);
  expect(labels).toContainEqual(["hide", "Hide Amble"]);
  expect(labels).toContainEqual(["quit", "Quit Amble"]);
});
