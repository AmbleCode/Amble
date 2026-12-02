import { expect, test, vi } from "vitest";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";

test.each(["owner", "viewer"] as const)(
  "%s receives secure desktop authority only at owner level; client fields cannot grant it",
  async (kind) => {
    const descriptor = {
      sessionId: "screen-1",
      sourceId: "screen",
      grant: "view" as const,
      encoder: "software" as const,
    };
    const native = {
      listDesktopScreens: vi.fn(() => [
        { id: "screen", label: "Display", width: 1280, height: 720 },
      ]),
      openDesktopSession: vi.fn(() => ({ status: "opened" as const, session: descriptor })),
      bindViewer: vi.fn(() => vi.fn()),
      getSession: () => descriptor,
      signalSession: vi.fn(() => true),
      sendInput: vi.fn(() => ({ status: "accepted" as const })),
      closeSession: vi.fn(),
    };
    const abort = new AbortController();
    const caller: DesktopCaller = {
      source: {},
      kind,
      allowed: () => true,
      signal: abort.signal,
      data: vi.fn(),
      ended: vi.fn(),
    };
    const service = new WholeDesktopService({
      native,
      store: {
        read: () => ({ config: defaultDesktopConfig("win32"), password: "" }),
        write: vi.fn(),
      },
    });
    try {
      // A forged extension to the public request does not influence admission.
      const request = { grant: "desktop-view" as const, allowSecureDesktop: true };
      const result = await service.open(caller, request);
      if (kind === "viewer") {
        expect(result).toEqual({ status: "denied", code: "STREAM_ACCESS_DENIED" });
        expect(await service.status(kind, () => true)).toEqual({
          available: false,
          protocol: null,
          reason: "access-denied",
        });
        expect(native.listDesktopScreens).not.toHaveBeenCalled();
        expect(native.openDesktopSession).not.toHaveBeenCalled();
        return;
      }
      if (result.status !== "opened") throw new Error("expected opened desktop");
      expect(
        service.attach(caller.source, result.session.sessionId, result.session.transport!),
      ).toBe(true);
      const opened = native.openDesktopSession.mock.calls[0]?.[0] as unknown as Record<
        string,
        unknown
      >;
      expect(opened.allowSecureDesktop).toBe(kind === "owner" ? true : undefined);
      expect(
        service.nativeInput(caller.source, "screen-1", { kind: "key", key: "Enter", down: true }),
      ).toBe(false);
      expect(native.sendInput).not.toHaveBeenCalled();
      abort.abort();
      expect(native.closeSession).toHaveBeenCalledWith("screen-1");
    } finally {
      service.close();
    }
  },
);
