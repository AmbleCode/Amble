import { afterEach, describe, expect, it, vi } from "vitest";

// This fixture is an isolation test with the store mocked. The real store, redaction and
// native delegation paths keep their actual consumer coverage in capture.test.ts.

afterEach(() => {
  vi.doUnmock("./store");
  vi.resetModules();
});

describe("startup error capture isolation", () => {
  it("does not load the store while installing global hooks", async () => {
    vi.resetModules();
    const capture = vi.fn();
    const storeLoaded = vi.fn();
    vi.doMock("./store", () => {
      storeLoaded();
      return { captureClientError: capture, resolveClientErrorMessage: () => "resolved" };
    });
    const { installGlobalClientErrorCapture } = await import("./capture");
    let onError: ((event: unknown) => void) | undefined;
    const teardown = installGlobalClientErrorCapture({
      addEventListener: (type, listener) => {
        if (type === "error") onError = listener;
      },
    });
    expect(storeLoaded).not.toHaveBeenCalled();

    onError?.({ message: "failed" });
    await vi.waitFor(() => {
      expect(capture).toHaveBeenCalledWith(
        expect.objectContaining({ code: "CLIENT_UNHANDLED_ERROR" }),
      );
    });
    teardown();
  });

  it("delegates to the native handler when lazy store loading fails", async () => {
    vi.resetModules();
    vi.doMock("./store", () => {
      throw new Error("store unavailable");
    });
    const { installGlobalClientErrorCapture } = await import("./capture");
    const previous = vi.fn();
    let installed: ((error: unknown, isFatal?: boolean) => void) | undefined;
    const teardown = installGlobalClientErrorCapture({
      ErrorUtils: {
        getGlobalHandler: () => previous,
        setGlobalHandler: (handler) => {
          installed = handler;
        },
      },
    });

    const fatal = new Error("original failure");
    expect(() => installed?.(fatal, true)).not.toThrow();
    expect(previous).toHaveBeenCalledWith(fatal, true);
    await Promise.resolve();
    teardown();
  });
});
