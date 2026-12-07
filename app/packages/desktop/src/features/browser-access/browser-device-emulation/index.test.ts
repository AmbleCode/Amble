import { describe, expect, test, vi } from "vitest";
import {
  buildDeviceUserAgent,
  registerBrowserDeviceEmulationIpc,
  SET_DEVICE_EMULATION_CHANNEL,
  type DeviceEmulationContents,
} from "./index.js";
import { findBrowserDevicePreset } from "@getpaseo/protocol/browser-automation/device-presets";

const RUNNING_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Amble/0.2.5 Chrome/142.0.7444.52 Electron/39.0.0 Safari/537.36";

function setup(
  contents: DeviceEmulationContents | null = {
    id: 7,
    isDestroyed: () => false,
    getUserAgent: () => RUNNING_UA,
  },
) {
  let handler: (event: unknown, raw: unknown) => Promise<unknown> = async () => undefined;
  const send = vi.fn(async () => undefined);
  registerBrowserDeviceEmulationIpc({
    ipc: {
      handle: (channel, listener) => {
        expect(channel).toBe(SET_DEVICE_EMULATION_CHANNEL);
        handler = listener as typeof handler;
      },
    },
    resolveContents: () => contents,
    send,
  });
  return { call: (raw: unknown) => handler({ sender: { id: 3 } }, raw), send };
}

const iphone = { browserId: "b1", device: "iphone-14", width: 390, height: 797 };

describe("browser device emulation IPC", () => {
  test("applies size, pixel ratio, touch and a user agent derived from the running Chromium", async () => {
    const { call, send } = setup();
    expect(await call(iphone)).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith(expect.anything(), "Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 797,
      deviceScaleFactor: 3,
      mobile: true,
    });
    expect(send).toHaveBeenCalledWith(expect.anything(), "Emulation.setTouchEmulationEnabled", {
      enabled: true,
      maxTouchPoints: 5,
    });
    const ua = (send.mock.calls as unknown[][]).find(
      (c) => c[1] === "Emulation.setUserAgentOverride",
    )?.[2] as { userAgent: string };
    expect(ua.userAgent).toContain("CriOS/142.0.7444.52");
    expect(ua.userAgent).toContain("iPhone");
    expect(ua.userAgent).not.toContain("Electron");
  });

  test("leaves the user agent alone when the Chromium version cannot be read", async () => {
    const { call, send } = setup({ id: 7, isDestroyed: () => false, getUserAgent: () => "x" });
    await call(iphone);
    expect(send).not.toHaveBeenCalledWith(
      expect.anything(),
      "Emulation.setUserAgentOverride",
      expect.anything(),
    );
  });

  test("clears only emulation this module applied, and keeps metrics for a split display", async () => {
    const { call, send } = setup();
    await call({ ...iphone, device: null });
    expect(send).not.toHaveBeenCalled();
    await call(iphone);
    send.mockClear();
    await call({ ...iphone, device: null, keepMetrics: true });
    expect(send).not.toHaveBeenCalledWith(
      expect.anything(),
      "Emulation.clearDeviceMetricsOverride",
    );
    expect(send).toHaveBeenCalledWith(expect.anything(), "Emulation.setUserAgentOverride", {
      userAgent: "",
    });
    await call(iphone);
    send.mockClear();
    await call({ ...iphone, device: null });
    expect(send).toHaveBeenCalledWith(expect.anything(), "Emulation.clearDeviceMetricsOverride");
  });

  test("rejects unknown devices, bad sizes and extra keys", async () => {
    const { call, send } = setup();
    expect(await call({ ...iphone, device: "toaster" })).toEqual({
      ok: false,
      code: "unknown_device",
    });
    expect(await call({ ...iphone, width: 5 })).toEqual({ ok: false, code: "invalid_request" });
    expect(await call({ ...iphone, userAgent: "evil" })).toEqual({
      ok: false,
      code: "invalid_request",
    });
    expect(send).not.toHaveBeenCalled();
  });

  test("reports a missing browser", async () => {
    const { call } = setup(null);
    expect(await call(iphone)).toEqual({ ok: false, code: "browser_not_found" });
  });

  test("android phones report Mobile and tablets do not", () => {
    const pixel = findBrowserDevicePreset("pixel-7");
    expect(pixel && buildDeviceUserAgent(pixel, RUNNING_UA)).toContain("Mobile Safari");
    const ipad = findBrowserDevicePreset("ipad-air");
    expect(ipad && buildDeviceUserAgent(ipad, RUNNING_UA)).toContain("iPad");
  });
});
