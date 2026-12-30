import { describe, expect, test, vi } from "vitest";
import { wakeForLockedSessions } from "./display-wake.js";
import type { StreamCapturePipeline } from "./engine.js";

function rig(start?: StreamCapturePipeline["start"]) {
  const release = vi.fn();
  const wake = vi.fn(() => release);
  const stop = vi.fn(async () => undefined);
  const inner: StreamCapturePipeline = {
    start:
      start ??
      (async () => ({
        applyInput: () => ({ status: "accepted" as const }),
        signal: () => true,
        stop,
      })),
  };
  const pipeline = wakeForLockedSessions(inner, (id) => id === "screen", wake);
  const open = (sourceId: string, allowLockedDesktop: boolean, onEnded = vi.fn()) =>
    pipeline.start({
      sessionId: "s",
      sourceId,
      encoder: "software",
      grant: "view",
      allowLockedDesktop,
      onEnded,
      onSignal: () => undefined,
    });
  return { wake, release, stop, open };
}

describe("locked session display wake", () => {
  test("stays out of sessions without consent and of app windows", async () => {
    const { wake, open } = rig();
    await open("screen", false);
    await open("window", true);
    expect(wake).not.toHaveBeenCalled();
  });

  test("holds the display until the session stops", async () => {
    const { wake, release, stop, open } = rig();
    const handle = await open("screen", true);
    expect(wake).toHaveBeenCalledOnce();
    expect(release).not.toHaveBeenCalled();
    await handle.stop();
    expect(release).toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
  });

  test("releases when capture ends on its own and still reports the reason", async () => {
    let end: ((reason: "capture-error") => void) | undefined;
    const { release, open } = rig(async (request) => {
      end = request.onEnded;
      return {
        applyInput: () => ({ status: "accepted" as const }),
        signal: () => true,
        stop: async () => undefined,
      };
    });
    const onEnded = vi.fn();
    await open("screen", true, onEnded);
    end?.("capture-error");
    expect(release).toHaveBeenCalledOnce();
    expect(onEnded).toHaveBeenCalledWith("capture-error");
  });

  test("releases when capture cannot start", async () => {
    const { release, open } = rig(async () => {
      throw new Error("STREAM_UNAVAILABLE");
    });
    await expect(open("screen", true)).rejects.toThrow("STREAM_UNAVAILABLE");
    expect(release).toHaveBeenCalledOnce();
  });
});
