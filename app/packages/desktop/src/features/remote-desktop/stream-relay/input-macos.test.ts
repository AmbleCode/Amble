import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { canonicalMacKey, createMacInputSink, MAC_POINTER_MODES } from "./input-macos.js";
import { INPUT_SHUTDOWN_GRACE_MS } from "./input-windows.js";

function helper() {
  const child = new EventEmitter() as EventEmitter & {
    stdin: PassThrough;
    stdout: PassThrough;
    stderr: null;
    kill: ReturnType<typeof vi.fn>;
  };
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = null;
  child.kill = vi.fn();
  return child;
}

/** A helper whose stdin is captured, so the sink's line protocol is asserted. */
function captured() {
  const child = helper();
  const lines: string[] = [];
  child.stdin.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString().split("\n")) if (line) lines.push(`${line}\n`);
  });
  return { child, lines };
}

describe("macOS desktop input", () => {
  it("requires a selected screen and genuine helper readiness before accepting input", async () => {
    vi.useFakeTimers();
    const child = helper();
    const spawnHelper = vi.fn(() => child as never);
    const sink = createMacInputSink({ spawnHelper });
    expect(await sink.startSession?.("desktop", {})).toBe(false);
    expect(spawnHelper).not.toHaveBeenCalled();
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 100, y: 0, width: 800, height: 600 },
    });
    expect(sink.applyInput("desktop", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await pending).toBe(true);
    expect(
      sink.applyInput("desktop", { kind: "pointer", x: 8192, y: 8192, space: "normalized" }),
    ).toEqual({ status: "accepted" });
    sink.endSession?.("desktop");
    expect(sink.applyInput("desktop", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    sink.close?.();
    // The helper is killed only after the drain grace window, so it still had the
    // chance to read the release and run its EOF handler.
    vi.advanceTimersByTime(INPUT_SHUTDOWN_GRACE_MS);
    expect(child.kill).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("fails closed when macOS denies the helper", async () => {
    const child = helper();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
    });
    child.stdout.emit("data", Buffer.from("denied\n"));
    expect(await pending).toBe(false);
    expect(sink.applyInput("desktop", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    sink.close?.();
  });

  it("retires active control when the helper exits", async () => {
    const child = helper();
    const onUnavailable = vi.fn();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
      onUnavailable,
    });
    child.stdout.emit("data", Buffer.from("rea"));
    child.stdout.emit("data", Buffer.from("dy\n"));
    expect(await pending).toBe(true);
    child.emit("exit", 1);
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(sink.applyInput("desktop", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    sink.close?.();
  });

  it("keeps one session's release from lifting another session's held key", async () => {
    const { child, lines } = captured();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const screen = { x: 0, y: 0, width: 800, height: 600 };
    const first = sink.startSession?.("s1", { screenBounds: screen });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await first).toBe(true);
    expect(await sink.startSession?.("s2", { screenBounds: screen })).toBe(true);
    lines.length = 0;

    sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft" });
    sink.applyInput("s2", { kind: "key", key: "Shift", code: "ShiftLeft" });
    // s1 letting go is forwarded so the helper drops its owner, even though the
    // helper must not lift the key while s2 still holds it.
    sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft", down: false });
    expect(lines.at(-1)).toContain('"down":false');
    expect(lines.at(-1)).toContain('"sessionId":"s1"');
    // s1 owns nothing now, so ending it releases no key.
    lines.length = 0;
    sink.endSession?.("s1");
    expect(lines).toEqual(['{"kind":"unbind","sessionId":"s1"}\n']);
    // s2 is still the owner, so its release is the one that lifts the key.
    sink.applyInput("s2", { kind: "key", key: "Shift", code: "ShiftLeft", down: false });
    expect(lines.at(-1)).toContain('"down":false');
    expect(lines.at(-1)).toContain('"sessionId":"s2"');
    sink.close?.();
  });

  it("a legacy key name and its physical code are one Quartz key", async () => {
    expect(canonicalMacKey({ key: "a" })).toBe(canonicalMacKey({ key: "a", code: "KeyA" }));
    expect(canonicalMacKey({ key: "A", code: "KeyA" })).toBe(canonicalMacKey({ key: "a" }));
    expect(canonicalMacKey({ key: " " })).toBe(canonicalMacKey({ key: "Space" }));
    expect(canonicalMacKey({ key: "Shift", code: "ShiftLeft" })).not.toBe(
      canonicalMacKey({ key: "Shift", code: "ShiftRight" }),
    );
    expect(canonicalMacKey({ key: "é" })).toBe("unicode:é");
  });

  it("a rebind refreshes the screen without releasing held input", async () => {
    const { child, lines } = captured();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
    });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await pending).toBe(true);
    sink.applyInput("desktop", { kind: "key", key: "Shift", code: "ShiftLeft" });
    lines.length = 0;

    expect(
      await sink.startSession?.("desktop", {
        screenBounds: { x: 0, y: 0, width: 1024, height: 768 },
      }),
    ).toBe(true);
    expect(lines).toEqual([
      '{"kind":"bind-screen","sessionId":"desktop","x":0,"y":0,"width":1024,"height":768}\n',
    ]);
    sink.applyInput("desktop", { kind: "key", key: "Shift", code: "ShiftLeft", down: false });
    expect(lines.at(-1)).toContain('"down":false');
    sink.close?.();
  });

  it("releases held input before unbinding and everything on close", async () => {
    vi.useFakeTimers();
    const { child, lines } = captured();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
    });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await pending).toBe(true);
    sink.applyInput("desktop", { kind: "key", key: "a", code: "KeyA" });
    lines.length = 0;
    sink.endSession?.("desktop");
    expect(lines).toEqual([
      '{"kind":"key","key":"a","code":"KeyA","down":false,"sessionId":"desktop"}\n',
      '{"kind":"unbind","sessionId":"desktop"}\n',
    ]);

    lines.length = 0;
    sink.applyInput("other", { kind: "key", key: "a" });
    sink.close?.();
    expect(lines).toEqual(['{"kind":"release-all"}\n']);
    // The kill waits for the drain grace window, so the helper can read the
    // release and run its EOF handler first.
    expect(child.kill).not.toHaveBeenCalled();
    vi.advanceTimersByTime(INPUT_SHUTDOWN_GRACE_MS);
    expect(child.kill).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("refuses invalid committed text without inserting anything", async () => {
    const { child, lines } = captured();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
    });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await pending).toBe(true);
    lines.length = 0;
    for (const text of ["", "a\tb", "a".repeat(257), "\ud83d"])
      expect(sink.applyInput("desktop", { kind: "text", text })).toEqual({
        status: "denied",
        code: "STREAM_INPUT_DENIED",
      });
    expect(lines).toEqual([]);
    expect(sink.applyInput("desktop", { kind: "text", text: "héllo 😀\r\n" })).toEqual({
      status: "accepted",
    });
    expect(JSON.parse(lines[0])).toMatchObject({ kind: "text", sessionId: "desktop" });
    expect(JSON.parse(lines[0]).text).toBe("héllo 😀\n");
    sink.close?.();
  });

  it("teardown releases without depending on the caller's order, and only once", async () => {
    const { child, lines } = captured();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
    });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await pending).toBe(true);
    sink.applyInput("desktop", { kind: "key", key: "a", code: "KeyA" });
    lines.length = 0;

    sink.endSession?.("desktop");
    expect(lines).toEqual([
      '{"kind":"key","key":"a","code":"KeyA","down":false,"sessionId":"desktop"}\n',
      '{"kind":"unbind","sessionId":"desktop"}\n',
    ]);
    // A repeated or reversed teardown releases nothing it never held.
    lines.length = 0;
    sink.endSession?.("desktop");
    expect(lines).toEqual([]);
    sink.close?.();
    lines.length = 0;
    sink.endSession?.("desktop");
    expect(lines).toEqual([]);
    expect(sink.applyInput("desktop", { kind: "key", key: "a", code: "KeyA" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  it("a close drains the release, kills only after the grace window, and refuses rebinding", async () => {
    vi.useFakeTimers();
    try {
      const { child, lines } = captured();
      const sink = createMacInputSink({ spawnHelper: () => child as never });
      const pending = sink.startSession?.("desktop", {
        screenBounds: { x: 0, y: 0, width: 800, height: 600 },
      });
      child.stdout.emit("data", Buffer.from("ready\n"));
      expect(await pending).toBe(true);
      lines.length = 0;

      sink.close?.();
      // The release is queued and the pipe is closed; the helper is not killed
      // yet, because a killed helper cannot lift what it still holds.
      expect(lines).toEqual(['{"kind":"release-all"}\n']);
      expect(child.stdin.writableEnded).toBe(true);
      expect(child.kill).not.toHaveBeenCalled();
      vi.advanceTimersByTime(INPUT_SHUTDOWN_GRACE_MS);
      expect(child.kill).toHaveBeenCalledOnce();

      // A closed sink is finished: it neither binds again nor accepts input.
      lines.length = 0;
      expect(
        await sink.startSession?.("desktop", {
          screenBounds: { x: 0, y: 0, width: 1024, height: 768 },
        }),
      ).toBe(false);
      expect(sink.applyInput("desktop", { kind: "key", key: "a" })).toEqual({
        status: "denied",
        code: "STREAM_UNAVAILABLE",
      });
      expect(lines).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("horizontal scroll reaches the helper on both axes", async () => {
    const { child, lines } = captured();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
    });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await pending).toBe(true);
    lines.length = 0;
    expect(sink.applyInput("desktop", { kind: "scroll", dx: -2, dy: 3 })).toEqual({
      status: "accepted",
    });
    expect(lines).toEqual(['{"kind":"wheel","dx":-2,"dy":3,"sessionId":"desktop"}\n']);
    sink.close?.();
  });
});

describe("macOS relative mouse, pen and touch", () => {
  it("offers relative mouse only", () => {
    expect([...MAC_POINTER_MODES]).toEqual(["relative"]);
  });

  it("sends relative motion to the bound screen and refuses pen and touch", async () => {
    const { child, lines } = captured();
    const sink = createMacInputSink({ spawnHelper: () => child as never });
    const pending = sink.startSession?.("desktop", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
    });
    child.stdout.emit("data", Buffer.from("ready\n"));
    expect(await pending).toBe(true);
    expect(sink.applyInput("desktop", { kind: "pointer-relative", dx: 6, dy: -2 })).toEqual({
      status: "accepted",
    });
    expect(
      sink.applyInput("desktop", {
        kind: "pointer-relative",
        dx: 0,
        dy: 0,
        button: "left",
        down: true,
      }),
    ).toEqual({ status: "accepted" });
    for (const event of [
      { kind: "pen", phase: "hover", x: 1, y: 1, space: "normalized" } as const,
      { kind: "touch", phase: "down", id: 0, x: 1, y: 1, space: "normalized" } as const,
    ])
      expect(sink.applyInput("desktop", event)).toEqual({
        status: "denied",
        code: "STREAM_INPUT_DENIED",
      });
    await new Promise((resolve) => setImmediate(resolve));
    const sent = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(sent.filter((command) => command.kind === "mouse-relative")).toEqual([
      { kind: "mouse-relative", action: "move", dx: 6, dy: -2, sessionId: "desktop" },
      {
        kind: "mouse-relative",
        action: "down",
        dx: 0,
        dy: 0,
        button: "left",
        sessionId: "desktop",
      },
    ]);
    // Nothing for pen or touch ever reached the helper.
    expect(sent.some((command) => command.kind === "pen" || command.kind === "touch")).toBe(false);
    sink.close?.();
  });
});
