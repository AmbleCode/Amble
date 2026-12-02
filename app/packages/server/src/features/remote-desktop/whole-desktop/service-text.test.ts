import { describe, expect, test, vi } from "vitest";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";

async function rig(
  support?: boolean,
  grant: "desktop-control" | "desktop-view" = "desktop-control",
) {
  let allowed = true,
    inputAllowed = true;
  const sendInput = vi.fn(() => ({ status: "accepted" as const }));
  const descriptor = {
    sessionId: "native-session",
    sourceId: "display",
    grant: "control" as const,
    encoder: "software" as const,
    ...(support === undefined ? {} : { textInput: support }),
  };
  const service = new WholeDesktopService({
    store: {
      read: () => ({ config: defaultDesktopConfig("win32"), password: "" }),
      write: vi.fn(),
    },
    native: {
      listDesktopScreens: () => [{ id: "display", label: "Display", width: 1280, height: 720 }],
      openDesktopSession: () => ({ status: "opened", session: descriptor }),
      bindViewer: () => () => {},
      signalSession: () => true,
      sendInput,
      getSession: () => descriptor,
      closeSession: vi.fn(),
    },
  });
  const caller: DesktopCaller = {
    source: {},
    kind: "owner",
    allowed: () => allowed,
    nativeInputAllowed: () => inputAllowed,
    signal: new AbortController().signal,
    data: vi.fn(),
    ended: vi.fn(),
  };
  const opened = await service.open(caller, { grant });
  if (opened.status !== "opened") throw new Error("expected native session");
  return {
    service,
    caller,
    opened,
    sendInput,
    revoke: () => {
      allowed = false;
    },
    lock: () => {
      inputAllowed = false;
    },
  };
}
describe("whole-desktop committed text", () => {
  test("captures explicit adapter support and requires the same attached control transport", async () => {
    const f = await rig(true);
    try {
      expect(f.opened.session.textInput).toBe(true);
      expect(
        f.service.nativeInput(f.caller.source, "native-session", { kind: "text", text: "draft" }),
      ).toBe(false);
      f.service.attach(f.caller.source, "native-session", f.opened.session.transport!);
      expect(f.service.nativeInput({}, "native-session", { kind: "text", text: "draft" })).toBe(
        false,
      );
      expect(
        f.service.nativeInput(f.caller.source, "native-session", {
          kind: "text",
          text: "中한😀\r\nx",
        }),
      ).toBe(true);
      expect(f.sendInput).toHaveBeenCalledExactlyOnceWith(
        "native-session",
        {
          kind: "text",
          text: "中한😀\nx",
        },
        false,
      );
      f.lock();
      expect(
        f.service.nativeInput(f.caller.source, "native-session", { kind: "text", text: "draft" }),
      ).toBe(false);
    } finally {
      f.service.close();
    }
  });
  test("legacy support, view grant, malformed Unicode and revoked access never queue text", async () => {
    for (const [support, grant] of [
      [undefined, "desktop-control"],
      [false, "desktop-control"],
      [true, "desktop-view"],
    ] as const) {
      const f = await rig(support, grant);
      try {
        f.service.attach(f.caller.source, "native-session", f.opened.session.transport!);
        expect(
          f.service.nativeInput(f.caller.source, "native-session", { kind: "text", text: "draft" }),
        ).toBe(false);
        expect(f.sendInput).not.toHaveBeenCalled();
      } finally {
        f.service.close();
      }
    }
    const f = await rig(true);
    try {
      f.service.attach(f.caller.source, "native-session", f.opened.session.transport!);
      for (const text of ["\ud800", "\0", "\t", "x".repeat(257)])
        expect(
          f.service.nativeInput(f.caller.source, "native-session", { kind: "text", text }),
        ).toBe(false);
      f.revoke();
      expect(
        f.service.nativeInput(f.caller.source, "native-session", { kind: "text", text: "draft" }),
      ).toBe(false);
      expect(f.sendInput).not.toHaveBeenCalled();
    } finally {
      f.service.close();
    }
  });
});
