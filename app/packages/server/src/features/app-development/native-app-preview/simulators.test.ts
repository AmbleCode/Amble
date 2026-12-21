import { describe, expect, it, vi } from "vitest";
import { createSimulatorControl } from "./simulators.js";

const UDID = "11111111-2222-3333-4444-555555555555";
const OWNED = "66666666-7777-8888-9999-000000000000";

function setup(state = "Shutdown") {
  const launch = vi.fn();
  const run = vi.fn(async (executable: string, args: readonly string[]) => {
    if (executable === "xcrun" && args[1] === "list")
      return JSON.stringify({
        devices: {
          "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [
            { udid: UDID, name: "iPhone 18 Pro", state },
            { udid: OWNED, name: `Amble-${OWNED}`, state: "Booted" },
          ],
        },
      });
    if (args[0] === "-list-avds") return "Pixel_9\n";
    if (args[0] === "devices") return "List of devices attached\n";
    return "";
  });
  const control = createSimulatorControl({
    environment: {},
    platform: "darwin",
    home: "/Users/test",
    exists: () => false,
    run,
    launch,
  });
  return { control, run, launch };
}

describe("simulator control", () => {
  it("lists the computer's devices, running ones first, and marks preview copies", async () => {
    const devices = await setup().control.list();
    expect(devices.map((device) => [device.name, device.state, device.preview])).toEqual([
      [`Amble-${OWNED}`, "on", true],
      ["iPhone 18 Pro", "off", false],
      ["Pixel 9", "off", false],
    ]);
  });

  it("boots and shuts down only when the state differs", async () => {
    const off = setup();
    await off.control.power(`ios:${UDID}`, "on");
    expect(off.run).toHaveBeenCalledWith("xcrun", ["simctl", "boot", UDID]);
    await off.control.power(`ios:${UDID}`, "off");
    expect(off.run).not.toHaveBeenCalledWith("xcrun", ["simctl", "shutdown", UDID]);
    const on = setup("Booted");
    await on.control.power(`ios:${UDID}`, "off");
    expect(on.run).toHaveBeenCalledWith("xcrun", ["simctl", "shutdown", UDID]);
  });

  it("starts an emulator by its listed name", async () => {
    const f = setup();
    await f.control.power("avd:Pixel_9", "on");
    expect(f.launch).toHaveBeenCalledWith("emulator", ["-avd", "Pixel_9", "-no-boot-anim"]);
  });

  it("refuses a device it did not list", async () => {
    const f = setup();
    await expect(f.control.power("avd:--wipe-data", "on")).rejects.toThrow("NATIVE_TARGET_DENIED");
    expect(f.launch).not.toHaveBeenCalled();
  });
});

describe("simulator settings", () => {
  it("changes an iOS simulator's appearance, text size and permissions with fixed commands", async () => {
    const f = setup("Booted");
    await f.control.apply(`ios:${UDID}`, { kind: "appearance", value: "dark" });
    await f.control.apply(`ios:${UDID}`, { kind: "textSize", value: 6 });
    await f.control.apply(`ios:${UDID}`, {
      kind: "permission",
      app: "com.example.app",
      permission: "photos",
      grant: true,
    });
    expect(f.run).toHaveBeenCalledWith("xcrun", ["simctl", "ui", UDID, "appearance", "dark"]);
    expect(f.run).toHaveBeenCalledWith("xcrun", [
      "simctl",
      "ui",
      UDID,
      "content_size",
      "extra-extra-extra-large",
    ]);
    expect(f.run).toHaveBeenCalledWith("xcrun", [
      "simctl",
      "privacy",
      UDID,
      "grant",
      "photos",
      "com.example.app",
    ]);
  });

  it("refuses a device that is off or was not listed, and settings the platform lacks", async () => {
    const off = setup();
    await expect(
      off.control.apply(`ios:${UDID}`, { kind: "appearance", value: "dark" }),
    ).rejects.toThrow("NATIVE_TARGET_DENIED");
    const on = setup("Booted");
    await expect(
      on.control.apply("avd:--wipe-data", { kind: "appearance", value: "dark" }),
    ).rejects.toThrow("NATIVE_TARGET_DENIED");
    await expect(
      on.control.apply(`ios:${UDID}`, { kind: "airplane", value: true }),
    ).rejects.toThrow("Only Android");
    await expect(
      on.control.apply(`ios:${UDID}`, {
        kind: "permission",
        app: "com.example.app",
        permission: "camera",
        grant: true,
      }),
    ).rejects.toThrow("cannot set camera");
  });
});
