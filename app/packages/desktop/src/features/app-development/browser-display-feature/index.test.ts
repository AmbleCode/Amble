import { describe, expect, test, vi } from "vitest";
import {
  registerBrowserDisplayFeatureIpc,
  SET_DISPLAY_FEATURE_CHANNEL,
  type DisplayFeatureContents,
} from "./index.js";

function setup(contents: DisplayFeatureContents | null = { id: 7, isDestroyed: () => false }) {
  let handler: (event: unknown, raw: unknown) => Promise<unknown> = async () => undefined;
  const send = vi.fn(async () => undefined);
  const resolveContents = vi.fn(() => contents);
  registerBrowserDisplayFeatureIpc({
    ipc: {
      handle: (channel, listener) => {
        expect(channel).toBe(SET_DISPLAY_FEATURE_CHANNEL);
        handler = listener as typeof handler;
      },
    },
    resolveContents,
    send,
  });
  const call = (raw: unknown) => handler({ sender: { id: 3 } }, raw);
  return { call, send, resolveContents };
}

const feature = { width: 1114, height: 720, orientation: "vertical", offset: 540, maskLength: 34 };

describe("browser display feature IPC", () => {
  test("applies the fold to the caller's own browser", async () => {
    const { call, send, resolveContents } = setup();
    expect(await call({ browserId: "b1", feature })).toEqual({ ok: true });
    expect(resolveContents).toHaveBeenCalledWith("b1", 3);
    expect(send).toHaveBeenCalledWith(expect.anything(), "Emulation.setDeviceMetricsOverride", {
      width: 1114,
      height: 720,
      deviceScaleFactor: 0,
      mobile: false,
      displayFeature: { orientation: "vertical", offset: 540, maskLength: 34 },
    });
  });

  test("clears only an override this module applied", async () => {
    const { call, send } = setup();
    await call({ browserId: "b1", feature: null });
    expect(send).not.toHaveBeenCalled();
    await call({ browserId: "b1", feature });
    await call({ browserId: "b1", feature: null });
    expect(send).toHaveBeenLastCalledWith(
      expect.anything(),
      "Emulation.clearDeviceMetricsOverride",
    );
  });

  test.each([
    ["unknown fields", { browserId: "b1", feature: null, extra: 1 }],
    ["tiny viewport", { browserId: "b1", feature: { ...feature, width: 10 } }],
    ["fractional offset", { browserId: "b1", feature: { ...feature, offset: 1.5 } }],
    ["fold outside the viewport", { browserId: "b1", feature: { ...feature, offset: 1100 } }],
    ["missing browser id", { feature: null }],
  ])("rejects %s without touching the browser", async (_name, raw) => {
    const { call, send } = setup();
    expect(await call(raw)).toEqual({ ok: false, code: "invalid_request" });
    expect(send).not.toHaveBeenCalled();
  });

  test("reports a browser that does not belong to the calling window", async () => {
    const { call, send } = setup(null);
    expect(await call({ browserId: "other", feature })).toEqual({
      ok: false,
      code: "browser_not_found",
    });
    expect(send).not.toHaveBeenCalled();
  });

  test("reports a failed DevTools command instead of throwing", async () => {
    const { call, send } = setup();
    send.mockRejectedValueOnce(new Error("detached"));
    expect(await call({ browserId: "b1", feature })).toEqual({ ok: false, code: "failed" });
  });
});
