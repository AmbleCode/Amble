import { beforeEach, describe, expect, test } from "vitest";
import { findBrowserDevicePreset } from "@getpaseo/protocol/browser-automation/device-presets";
import {
  applyBrowserPatch,
  createBrowserRecord,
  createFixedBrowserViewport,
  type BrowserIndexState,
} from "./state";

const ID = "11111111-1111-4111-8111-111111111111";
let state: BrowserIndexState;

beforeEach(() => {
  state = {
    browsersById: { [ID]: createBrowserRecord({ browserId: ID, initialUrl: undefined, now: 1 }) },
  };
});

describe("browser record device emulation", () => {
  test("a device id is stored and survives an unrelated patch", () => {
    const device = findBrowserDevicePreset("iphone-14");
    if (!device) throw new Error("preset missing");
    state = applyBrowserPatch(state, ID, {
      viewport: createFixedBrowserViewport(device.width, device.height),
      deviceEmulationId: device.id,
    });
    expect(state.browsersById[ID]?.deviceEmulationId).toBe("iphone-14");
    state = applyBrowserPatch(state, ID, { title: "Page" });
    expect(state.browsersById[ID]?.deviceEmulationId).toBe("iphone-14");
  });

  test("a patch that clears the id is a change, not ignored as equal", () => {
    state = applyBrowserPatch(state, ID, { deviceEmulationId: "pixel-7" });
    const cleared = applyBrowserPatch(state, ID, { deviceEmulationId: undefined });
    expect(cleared).not.toBe(state);
    expect(cleared.browsersById[ID]?.deviceEmulationId).toBeUndefined();
  });
});
