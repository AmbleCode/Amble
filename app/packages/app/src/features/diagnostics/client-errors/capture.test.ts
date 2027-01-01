import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installGlobalClientErrorCapture } from "./capture";
import { getClientErrorEntries, useClientErrorStore } from "./store";

let teardown: (() => void) | null = null;

beforeEach(() => {
  useClientErrorStore.getState().clear();
});

afterEach(() => {
  teardown?.();
  teardown = null;
});

describe("global client error capture", () => {
  it("records web error and unhandled rejection events", async () => {
    const listeners = new Map<string, (event: unknown) => void>();
    teardown = installGlobalClientErrorCapture({
      addEventListener: (type, listener) => {
        listeners.set(type, listener);
      },
      removeEventListener: (type) => {
        listeners.delete(type);
      },
    });

    listeners.get("error")?.({ message: "broken", error: new Error("broken") });
    listeners.get("unhandledrejection")?.({ reason: "rejected" });

    await vi.waitFor(() => expect(getClientErrorEntries()).toHaveLength(2));
    const entries = getClientErrorEntries();
    expect(entries.map((entry) => entry.code)).toEqual([
      "CLIENT_UNHANDLED_ERROR",
      "CLIENT_UNHANDLED_REJECTION",
    ]);
    expect(entries[1]?.message).toBe("rejected");
  });

  it("wraps a native global handler and preserves the previous handler", async () => {
    const previous = vi.fn();
    let installed: ((error: unknown, isFatal?: boolean) => void) | undefined;
    teardown = installGlobalClientErrorCapture({
      ErrorUtils: {
        getGlobalHandler: () => previous,
        setGlobalHandler: (handler) => {
          installed = handler;
        },
      },
    });

    const fatal = new Error("fatal");
    installed?.(fatal, true);

    expect(previous).toHaveBeenCalledWith(fatal, true);
    await vi.waitFor(() => expect(getClientErrorEntries()[0]?.code).toBe("CLIENT_FATAL_ERROR"));
  });

  it("logs only fatal bundle locations before delegating to the native handler", () => {
    const calls: string[] = [];
    const logger = vi.spyOn(console, "error").mockImplementation((message) => calls.push(message));
    let installed: ((error: unknown, isFatal?: boolean) => void) | undefined;
    const previous = vi.fn(() => calls.push("previous"));
    teardown = installGlobalClientErrorCapture({
      ErrorUtils: {
        getGlobalHandler: () => previous,
        setGlobalHandler: (handler) => {
          installed = handler;
        },
      },
    });
    const error = { stack: "Error: secret\n    at private (address at main.jsbundle:1:4321)" };
    installed?.(error, true);
    expect(calls).toEqual(["[AmbleNativeFatal] 1:4321", "previous"]);
    expect(previous).toHaveBeenCalledWith(error, true);
    calls.length = 0;
    installed?.(error, false);
    expect(calls).toEqual(["previous"]);
    logger.mockRestore();
  });

  it("installs the web listeners once until disposed", () => {
    const addEventListener = vi.fn();
    const first = installGlobalClientErrorCapture({ addEventListener });
    const second = installGlobalClientErrorCapture({ addEventListener });
    teardown = first;

    expect(second).toBe(first);
    expect(addEventListener).toHaveBeenCalledTimes(2);
    expect(addEventListener).toHaveBeenCalledWith("error", expect.any(Function));
    expect(addEventListener).toHaveBeenCalledWith("unhandledrejection", expect.any(Function));
  });
});
