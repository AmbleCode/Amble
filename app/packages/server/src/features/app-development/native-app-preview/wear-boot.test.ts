import { expect, test, vi } from "vitest";
import { dismissWearFirstBootOverlays } from "./wear-boot.js";

test("clears the charging screen and first-run tray before the app is shown", async () => {
  const command = vi.fn(async () => ({ exitCode: 0 }));
  await dismissWearFirstBootOverlays(command, new AbortController().signal);
  const calls = command.mock.calls.map(([args]) => args.join(" "));
  expect(calls).toEqual([
    "dumpsys battery unplug",
    "settings put global stay_on_while_plugged_in 3",
    "input keyevent 224",
    "wm dismiss-keyguard",
    "input keyevent 4",
    "input keyevent 3",
  ]);
  expect(calls.indexOf("dumpsys battery unplug")).toBeLessThan(calls.indexOf("input keyevent 3"));
});

test("a failed vendor command does not fail the preview", async () => {
  const command = vi.fn(async (args: readonly string[]) => {
    if (args[0] === "wm") throw new Error("unavailable");
    return { exitCode: 0 };
  });
  await expect(
    dismissWearFirstBootOverlays(command, new AbortController().signal),
  ).resolves.toBeUndefined();
  expect(command).toHaveBeenCalledTimes(6);
});

test("cancellation stops the sequence", async () => {
  const controller = new AbortController();
  const command = vi.fn(async () => {
    controller.abort();
    return { exitCode: 0 };
  });
  await dismissWearFirstBootOverlays(command, controller.signal);
  expect(command).toHaveBeenCalledOnce();
});
