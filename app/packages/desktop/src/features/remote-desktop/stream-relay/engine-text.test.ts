import { describe, expect, test, vi } from "vitest";
import { DesktopStreamEngine } from "./engine.js";

function rig(textInput?: boolean, control = true) {
  let locked = false,
    time = 0;
  const applyInput = vi.fn(() => ({ status: "accepted" as const }));
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "display", kind: "command", title: "Display" }],
      has: (id) => id === "display",
    },
    capabilities: { encoders: ["software"], ...(textInput === undefined ? {} : { textInput }) },
    inputAllowed: () => !locked,
    nowMs: () => time,
    pipeline: { start: async () => ({ applyInput, signal: () => true, stop: async () => {} }) },
  });
  const opened = engine.openSession({
    paired: true,
    deviceId: "device",
    sourceId: "display",
    grant: control ? "control" : "view",
  });
  if (opened.status !== "opened") throw new Error("expected session");
  return {
    engine,
    opened,
    applyInput,
    lock: () => {
      locked = true;
    },
    advance: () => {
      time += 1000;
    },
  };
}

describe("host committed-text admission", () => {
  test("captures explicit support and normalizes all text before forwarding", async () => {
    const f = rig(true);
    await Promise.resolve();
    expect(f.opened.session.textInput).toBe(true);
    expect(
      f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text: "A中한😀e\u0301\r\nx" }),
    ).toEqual({ status: "accepted" });
    expect(f.applyInput).toHaveBeenCalledExactlyOnceWith({
      kind: "text",
      text: "A中한😀e\u0301\nx",
    });
    await f.engine.close();
  });
  test("old adapters, view grants, lock, revocation and malformed text fail before injection", async () => {
    for (const support of [undefined, false]) {
      const f = rig(support);
      await Promise.resolve();
      expect(
        f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text: "draft" }).status,
      ).toBe("denied");
      expect(f.applyInput).not.toHaveBeenCalled();
      await f.engine.close();
    }
    const view = rig(true, false);
    await Promise.resolve();
    expect(
      view.engine.sendInput(view.opened.session.sessionId, { kind: "text", text: "draft" }).status,
    ).toBe("denied");
    expect(view.applyInput).not.toHaveBeenCalled();
    await view.engine.close();
    const f = rig(true);
    await Promise.resolve();
    for (const text of ["x\0y", "\ud800", "\t", "x".repeat(257)])
      expect(f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text }).status).toBe(
        "denied",
      );
    f.lock();
    expect(
      f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text: "draft" }).status,
    ).toBe("denied");
    f.engine.revokeDevice("device");
    expect(
      f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text: "draft" }).status,
    ).toBe("denied");
    expect(f.applyInput).not.toHaveBeenCalled();
    await f.engine.close();
  });
  test("bounds text request rate at the host while retaining physical-key input", async () => {
    const f = rig(true);
    await Promise.resolve();
    for (let i = 0; i < 10; i++)
      expect(
        f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text: "draft" }).status,
      ).toBe("accepted");
    expect(
      f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text: "draft" }).status,
    ).toBe("denied");
    expect(
      f.engine.sendInput(f.opened.session.sessionId, { kind: "key", key: "Escape" }).status,
    ).toBe("accepted");
    f.advance();
    expect(
      f.engine.sendInput(f.opened.session.sessionId, { kind: "text", text: "draft" }).status,
    ).toBe("accepted");
    await f.engine.close();
  });
});
