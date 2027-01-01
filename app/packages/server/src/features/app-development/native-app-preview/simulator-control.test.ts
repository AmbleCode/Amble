import { expect, test, vi } from "vitest";
import { createSimulatorControl, parseUiOrientation } from "./simulator-control.js";

function fixture(flag: string, enabled = true) {
  const calls: string[] = [];
  let value = flag;
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    calls.push(args.slice(3).join(" "));
    if (args.includes("-s")) value = "0";
    return {
      exitCode: 0,
      stdout: `com.apple.coredevice.dtuhidd.active ${value}\n`,
      stderr: "",
    };
  });
  let on = enabled;
  const control = createSimulatorControl({
    enabled: () => on,
    environment: {},
    cwd: "/",
    run,
    settleMs: 0,
  });
  return { control, calls, run, turn: (next: boolean) => (on = next) };
}
const signal = () => new AbortController().signal;

test("input Device Hub holds is taken back: the flag first, then the input daemon", async () => {
  const f = fixture("1");
  expect(await f.control.take("SIM", signal())).toBe(true);
  expect(f.calls).toEqual([
    "notifyutil -g com.apple.coredevice.dtuhidd.active",
    "notifyutil -s com.apple.coredevice.dtuhidd.active 0",
    "launchctl kickstart -k system/com.apple.backboardd",
  ]);
  expect(await f.control.held("SIM", signal())).toBe(false);
});

test("a Simulator that is not held is left running", async () => {
  const f = fixture("0");
  expect(await f.control.take("SIM", signal())).toBe(false);
  expect(f.calls).toHaveLength(1);
});

test("with the setting off nothing is changed, and turning it on applies at once", async () => {
  const f = fixture("1", false);
  expect(await f.control.take("SIM", signal())).toBe(false);
  expect(f.run).not.toHaveBeenCalled();
  expect(await f.control.held("SIM", signal())).toBe(true);
  f.turn(true);
  expect(await f.control.take("SIM", signal())).toBe(true);
});

test("two callers restart the input daemon once", async () => {
  const f = fixture("1");
  const both = await Promise.all([
    f.control.take("SIM", signal()),
    f.control.take("SIM", signal()),
  ]);
  expect(both).toEqual([true, true]);
  expect(f.calls.filter((call) => call.startsWith("launchctl"))).toHaveLength(1);
});

test("the orientation is the main screen's", () => {
  const listing = [
    "(1) LCD:",
    "    Device Name: primary",
    "    Screen Type: Integrated",
    "    UI Orientation: Landscape Left",
    "(2) TVOut:",
    "    Device Name: external-0",
    "    UI Orientation: Ambiguous",
  ].join("\n");
  expect(parseUiOrientation(listing)).toBe("landscape_left");
  // A folding device's inner screen is listed beside the main one.
  const inner = "\n(3) LCD:\n    Device Name: primary-1\n    UI Orientation: Landscape Right";
  expect(parseUiOrientation(listing + inner, "primary-1")).toBe("landscape_right");
  expect(parseUiOrientation(listing + inner)).toBe("landscape_left");
  expect(parseUiOrientation("nothing")).toBeUndefined();
});
