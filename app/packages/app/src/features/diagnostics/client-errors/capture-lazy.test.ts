import { afterEach, describe, expect, it, vi } from "vitest";

// This fixture is an isolation test: the two stores it cares about are already mocked, so
// it must not cold-load the react-native-web graph just to read Platform.OS. The narrow
// double below supplies exactly that public value. The real store, redaction and native
// delegation paths keep their actual consumer coverage in capture.test.ts.
const FIXTURE_OS = "ios";
vi.mock("react-native", () => ({ Platform: { OS: FIXTURE_OS } }));

afterEach(() => {
  vi.doUnmock("./store");
  vi.doUnmock("@/features/diagnostics/error-history/record");
  vi.resetModules();
});

describe("startup error capture isolation", () => {
  it("does not load the stores while installing global hooks", async () => {
    vi.resetModules();
    const capture = vi.fn();
    const record = vi.fn();
    const storeLoaded = vi.fn();
    const historyLoaded = vi.fn();
    vi.doMock("./store", () => {
      storeLoaded();
      return { captureClientError: capture, resolveClientErrorMessage: () => "resolved" };
    });
    vi.doMock("@/features/diagnostics/error-history/record", () => {
      historyLoaded();
      return { recordDeviceError: record };
    });

    const { installGlobalClientErrorCapture } = await import("./capture");
    let onError: ((event: unknown) => void) | undefined;
    const teardown = installGlobalClientErrorCapture({
      addEventListener: (type, listener) => {
        if (type === "error") onError = listener;
      },
    });
    expect(storeLoaded).not.toHaveBeenCalled();
    expect(historyLoaded).not.toHaveBeenCalled();

    onError?.({ message: "failed" });
    await vi.waitFor(() => {
      expect(capture).toHaveBeenCalledWith(
        expect.objectContaining({ code: "CLIENT_UNHANDLED_ERROR" }),
      );
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "CLIENT_UNHANDLED_ERROR",
          context: expect.objectContaining({ source: "global", platform: FIXTURE_OS }),
        }),
      );
    });
    teardown();
  });

  it("records bounded context so a persisted entry can be acted on", async () => {
    vi.resetModules();
    const record = vi.fn();
    vi.doMock("./store", () => ({
      captureClientError: vi.fn(),
      resolveClientErrorMessage: () => "Name: TypeError\n\nMessage: boom",
    }));
    vi.doMock("@/features/diagnostics/error-history/record", () => ({ recordDeviceError: record }));

    const { installGlobalClientErrorCapture } = await import("./capture");
    let onError: ((event: unknown) => void) | undefined;
    const teardown = installGlobalClientErrorCapture({
      addEventListener: (type, listener) => {
        if (type === "error") onError = listener;
      },
    });

    onError?.({ message: "failed" });
    await vi.waitFor(() => {
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "CLIENT_UNHANDLED_ERROR",
          context: expect.objectContaining({
            source: "global",
            platform: FIXTURE_OS,
            message: "Name: TypeError\n\nMessage: boom",
          }),
        }),
      );
    });
    const { context } = record.mock.calls[0][0] as { context: Record<string, string> };
    expect(context.platform).toBe(FIXTURE_OS);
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
