import { expect, test, vi } from "vitest";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";
import type { NativeClipboardResult } from "@getpaseo/protocol/whole-desktop";

async function rig(
  kind: DesktopCaller["kind"] = "owner",
  control = true,
  capable = true,
  permission = true,
) {
  let clipboardAllowed = permission;
  let allowed = true,
    nativeAllowed = true,
    inputAllowed = true,
    alive = true;
  const clipboard = vi.fn<
    (id: string, operation: "read" | "write", text?: string) => Promise<NativeClipboardResult>
  >(async (_id, operation) =>
    operation === "read"
      ? { status: "read", text: "\u4e2d\r\n\t\ud83d\ude00" }
      : { status: "written" },
  );
  const descriptor = {
    sessionId: "native-session",
    sourceId: "display",
    grant: "control" as const,
    encoder: "software" as const,
  };
  const service = new WholeDesktopService({
    store: {
      read: () => ({ config: defaultDesktopConfig("win32"), password: "" }),
      write: vi.fn(),
    },
    native: {
      getCapabilities: () => ({ encoders: ["software"], nativeClipboard: capable }),
      listDesktopScreens: () => [{ id: "display", label: "Display", width: 1280, height: 720 }],
      openDesktopSession: () => ({ status: "opened", session: descriptor }),
      bindViewer: () => () => {},
      signalSession: () => true,
      sendInput: () => ({ status: "accepted" }),
      getSession: () => (alive ? descriptor : null),
      closeSession: vi.fn(),
      clipboard,
    },
  });
  const controller = new AbortController();
  const caller: DesktopCaller = {
    source: {},
    kind,
    allowed: () => allowed,
    nativeAllowed: () => nativeAllowed,
    nativeInputAllowed: () => inputAllowed,
    nativeClipboardAllowed: () => clipboardAllowed,
    signal: controller.signal,
    data: vi.fn(),
    ended: vi.fn(),
  };
  const opened = await service.open(caller, {
    grant: control ? "desktop-control" : "desktop-view",
  });
  if (opened.status !== "opened") throw new Error("expected native session");
  const attach = () => service.attach(caller.source, "native-session", opened.session.transport!);
  return {
    service,
    caller,
    opened,
    clipboard,
    attach,
    revoke: () => {
      allowed = false;
    },
    lock: () => {
      inputAllowed = false;
    },
    denyNative: () => {
      nativeAllowed = false;
    },
    denyClipboard: () => {
      clipboardAllowed = false;
    },
    loseEngine: () => {
      alive = false;
    },
    abort: () => controller.abort(),
  };
}

test("owner desktop access without explicit clipboard permission never advertises or dispatches clipboard", async () => {
  const f = await rig("owner", true, true, false);
  try {
    expect(f.opened.session.nativeClipboard).toBeUndefined();
    f.attach();
    expect(
      (await f.service.nativeClipboard(f.caller.source, "native-session", "read", true)).status,
    ).toBe("denied");
    expect(f.clipboard).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("owner-only session capability preserves gateway boolean and explicit native actions", async () => {
  const f = await rig();
  try {
    expect(f.opened.session).toMatchObject({ nativeClipboard: true, clipboard: false });
    expect(
      (await f.service.nativeClipboard(f.caller.source, "native-session", "read", true)).status,
    ).toBe("denied");
    f.attach();
    expect(
      await f.service.nativeClipboard(f.caller.source, "native-session", "read", true),
    ).toEqual({ status: "read", text: "\u4e2d\r\n\t\ud83d\ude00" });
    expect(
      await f.service.nativeClipboard(f.caller.source, "native-session", "write", true, "\r\n\t"),
    ).toEqual({ status: "written" });
    expect(f.clipboard).toHaveBeenLastCalledWith("native-session", "write", "\r\n\t");
  } finally {
    f.service.close();
  }
});
test("unsupported adapters cannot read or write", async () => {
  for (const [kind, capable] of [
    ["owner", false],
  ] as const) {
    const f = await rig(kind, true, capable);
    try {
      expect(f.opened.session.nativeClipboard).toBeUndefined();
      f.attach();
      for (const op of ["read", "write"] as const)
        expect(
          (
            await f.service.nativeClipboard(
              f.caller.source,
              "native-session",
              op,
              true,
              op === "write" ? "x" : undefined,
            )
          ).status,
        ).toBe("denied");
      expect(f.clipboard).not.toHaveBeenCalled();
    } finally {
      f.service.close();
    }
  }
});
test("view reads explicitly; write, source mismatch, no authorization and invalid text never dispatch", async () => {
  const f = await rig("owner", false);
  try {
    f.attach();
    expect(
      (await f.service.nativeClipboard(f.caller.source, "native-session", "read", true)).status,
    ).toBe("read");
    f.clipboard.mockClear();
    expect(
      (await f.service.nativeClipboard(f.caller.source, "native-session", "write", true, "x"))
        .status,
    ).toBe("denied");
    expect((await f.service.nativeClipboard({}, "native-session", "read", true)).status).toBe(
      "denied",
    );
    expect(
      (await f.service.nativeClipboard(f.caller.source, "native-session", "read", false)).status,
    ).toBe("denied");
    expect(f.clipboard).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
  const g = await rig();
  try {
    g.attach();
    for (const text of ["\0", "\ud800", "\ud83d\ude00".repeat(16385)])
      expect(
        (await g.service.nativeClipboard(g.caller.source, "native-session", "write", true, text))
          .status,
      ).toBe("denied");
    expect(g.clipboard).not.toHaveBeenCalled();
  } finally {
    g.service.close();
  }
});
test("fresh permission, lock, engine loss, abort and revocation deny before dispatch", async () => {
  for (const action of [
    "revoke",
    "lock",
    "denyNative",
    "loseEngine",
    "abort",
    "denyClipboard",
  ] as const) {
    const f = await rig();
    try {
      f.attach();
      f[action]();
      expect(
        (await f.service.nativeClipboard(f.caller.source, "native-session", "read", true)).status,
      ).toBe("denied");
      expect(f.clipboard).not.toHaveBeenCalled();
    } finally {
      f.service.close();
    }
  }
});
test("late read after stop, lock or revocation discloses no content and is never retried", async () => {
  for (const action of ["stop", "lock", "revoke", "denyClipboard"] as const) {
    const f = await rig();
    try {
      f.attach();
      let finish!: (result: NativeClipboardResult) => void;
      f.clipboard.mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const pending = f.service.nativeClipboard(f.caller.source, "native-session", "read", true);
      expect(
        (await f.service.nativeClipboard(f.caller.source, "native-session", "read", true)).status,
      ).toBe("denied");
      if (action === "stop") f.service.stop(f.caller.source, "native-session");
      else f[action]();
      finish({ status: "read", text: "secret" });
      expect(await pending).toEqual({ status: "denied", code: "STREAM_REVOKED" });
      expect(f.clipboard).toHaveBeenCalledTimes(1);
    } finally {
      f.service.close();
    }
  }
});
