import { describe, expect, test, vi } from "vitest";
import { EventEmitter } from "node:events";
import { normalizeStreamText } from "@getpaseo/protocol/remote-desktop";
import {
  canonicalWindowsKey,
  createWindowsInputSink,
  INPUT_SHUTDOWN_GRACE_MS,
  toWindowsInputCommand,
  WINDOWS_INPUT_HELPER_SCRIPT,
  WINDOWS_PHYSICAL_KEYS,
  WINDOWS_TEXT_RETURN,
  windowsPhysicalKey,
  windowsTextPlan,
} from "./input-windows.js";
import type { WindowsInputHelper } from "./input-windows.js";

describe("windowsPhysicalKey", () => {
  test("places letters, digits, keypad and function keys", () => {
    expect(windowsPhysicalKey("KeyA")).toEqual({ vk: 65, extended: false });
    expect(windowsPhysicalKey("Digit7")).toEqual({ vk: 0x37, extended: false });
    expect(windowsPhysicalKey("Numpad5")).toEqual({ vk: 0x65, extended: false });
    expect(windowsPhysicalKey("F11")).toEqual({ vk: 0x7a, extended: false });
  });

  test("marks navigation and keypad-enter keys extended", () => {
    for (const code of ["Home", "End", "PageUp", "PageDown", "Insert", "Delete", "NumpadEnter"])
      expect(windowsPhysicalKey(code)?.extended).toBe(true);
    for (const code of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"])
      expect(windowsPhysicalKey(code)?.extended).toBe(true);
  });

  test("separates left and right modifiers, which Windows reports apart", () => {
    expect(windowsPhysicalKey("ShiftLeft")).toEqual({ vk: 0xa0, extended: false });
    expect(windowsPhysicalKey("ShiftRight")).toEqual({ vk: 0xa1, extended: false });
    expect(windowsPhysicalKey("ControlLeft")).toEqual({ vk: 0xa2, extended: false });
    expect(windowsPhysicalKey("ControlRight")).toEqual({ vk: 0xa3, extended: true });
    expect(windowsPhysicalKey("AltLeft")).toEqual({ vk: 0xa4, extended: false });
    expect(windowsPhysicalKey("AltRight")).toEqual({ vk: 0xa5, extended: true });
    expect(windowsPhysicalKey("MetaLeft")).toEqual({ vk: 0x5b, extended: false });
    expect(windowsPhysicalKey("MetaRight")).toEqual({ vk: 0x5c, extended: true });
  });

  test("an absent or unknown code is never guessed at", () => {
    expect(windowsPhysicalKey(undefined)).toBeNull();
    expect(windowsPhysicalKey("")).toBeNull();
    expect(windowsPhysicalKey("Unidentified")).toBeNull();
    expect(windowsPhysicalKey("KeyAlpha")).toBeNull();
  });
});

describe("committed text", () => {
  test("the shared normalizer accepts raw LF, CRLF and CR and folds them to LF", () => {
    expect(normalizeStreamText("a\nb")).toBe("a\nb");
    expect(normalizeStreamText("a\r\nb")).toBe("a\nb");
    expect(normalizeStreamText("a\rb")).toBe("a\nb");
    // Normalizing an already-normalized payload is a no-op, so a value that
    // passed the wire contract first still passes here.
    expect(normalizeStreamText(normalizeStreamText("a\r\nb"))).toBe("a\nb");
  });

  test("the shared normalizer refuses empty, control, tab and unpaired text", () => {
    expect(normalizeStreamText("")).toBeNull();
    expect(normalizeStreamText("a\tb")).toBeNull();
    expect(normalizeStreamText("a\u0000b")).toBeNull();
    expect(normalizeStreamText("ab")).toBeNull();
    expect(normalizeStreamText("\ud83d")).toBeNull();
    expect(normalizeStreamText("\ude00")).toBeNull();
    expect(normalizeStreamText("a".repeat(257))).toBeNull();
  });

  test("the sink maps text to one bounded command and keeps astral characters", () => {
    expect(
      toWindowsInputCommand({ kind: "text", text: "héllo 😀\r\n" }, { sessionId: "s" }),
    ).toEqual({
      kind: "text",
      text: "héllo 😀\n",
      // Both surrogate units survive, and the newline is exactly one Return.
      units: [0x68, 0xe9, 0x6c, 0x6c, 0x6f, 0x20, 0xd83d, 0xde00, WINDOWS_TEXT_RETURN],
      sessionId: "s",
    });
    expect(() => toWindowsInputCommand({ kind: "text", text: "" })).toThrow();
    expect(() => toWindowsInputCommand({ kind: "text", text: "a\tb" })).toThrow();
  });
});

describe("canonicalWindowsKey", () => {
  test("a legacy key name and its physical code are one OS key", () => {
    expect(canonicalWindowsKey({ key: "a" })).toBe(canonicalWindowsKey({ key: "a", code: "KeyA" }));
    expect(canonicalWindowsKey({ key: "A", code: "KeyA" })).toBe(canonicalWindowsKey({ key: "a" }));
    expect(canonicalWindowsKey({ key: "7" })).toBe(
      canonicalWindowsKey({ key: "7", code: "Digit7" }),
    );
    expect(canonicalWindowsKey({ key: " " })).toBe(canonicalWindowsKey({ key: "Space" }));
    // Enter and the keypad Enter are the same virtual key on Windows; the
    // remembered event keeps the code that supplies the extended flag.
    expect(canonicalWindowsKey({ key: "Enter" })).toBe(
      canonicalWindowsKey({ key: "Enter", code: "NumpadEnter" }),
    );
  });

  test("a legacy generic modifier stays distinct from its positioned codes", () => {
    // Windows reports VK_SHIFT (0x10), VK_LSHIFT (0xa0) and VK_RSHIFT (0xa1)
    // apart, so merging them would let one release leave another key down.
    expect(canonicalWindowsKey({ key: "Shift" })).not.toBe(
      canonicalWindowsKey({ key: "Shift", code: "ShiftLeft" }),
    );
    expect(canonicalWindowsKey({ key: "Shift", code: "ShiftLeft" })).not.toBe(
      canonicalWindowsKey({ key: "Shift", code: "ShiftRight" }),
    );
  });

  test("positions that differ on the target stay distinct", () => {
    expect(canonicalWindowsKey({ key: "Shift", code: "ShiftLeft" })).not.toBe(
      canonicalWindowsKey({ key: "Shift", code: "ShiftRight" }),
    );
    expect(canonicalWindowsKey({ key: "Control", code: "ControlLeft" })).not.toBe(
      canonicalWindowsKey({ key: "Control", code: "ControlRight" }),
    );
  });

  test("text-only keys and unknown names get their own identity", () => {
    expect(canonicalWindowsKey({ key: "é" })).toBe("unicode:é");
    expect(canonicalWindowsKey({ key: "CapsLock", code: "CapsLock" })).toBe("vk:20");
    expect(canonicalWindowsKey({ key: "Unidentified" })).toBe("name:Unidentified");
  });
});
describe("toWindowsInputCommand", () => {
  test("maps keys, pointer actions and scroll", () => {
    expect(toWindowsInputCommand({ kind: "key", key: "a", down: false })).toEqual({
      kind: "key",
      key: "a",
      down: false,
      vk: 65,
    });
    expect(toWindowsInputCommand({ kind: "key", key: "Enter" })).toEqual({
      kind: "key",
      key: "Enter",
      down: true,
    });
    expect(toWindowsInputCommand({ kind: "key", key: "W" })).toMatchObject({ vk: 87 });
    expect(toWindowsInputCommand({ kind: "key", key: "7" })).toMatchObject({ vk: 55 });
    expect(toWindowsInputCommand({ kind: "key", key: "é" })).not.toHaveProperty("vk");
    expect(toWindowsInputCommand({ kind: "pointer", x: 10, y: 20 })).toEqual({
      kind: "mouse",
      action: "move",
      x: 10,
      y: 20,
    });
    expect(
      toWindowsInputCommand({ kind: "pointer", x: 1, y: 2, down: true, button: "right" }),
    ).toEqual({ kind: "mouse", action: "down", x: 1, y: 2, button: "right" });
    expect(toWindowsInputCommand({ kind: "scroll", dx: 0, dy: -3 })).toEqual({
      kind: "wheel",
      dx: 0,
      dy: -3,
    });
  });

  test("maps normalized pointer input with its session binding", () => {
    expect(
      toWindowsInputCommand(
        { kind: "pointer", x: 8192, y: 4096, down: true, space: "normalized" },
        { sessionId: "session-1" },
      ),
    ).toEqual({
      kind: "mouse",
      action: "down",
      x: 8192,
      y: 4096,
      button: "left",
      normalized: true,
      sessionId: "session-1",
    });
    // Screen-space pointer input keeps the original shape.
    expect(
      toWindowsInputCommand({ kind: "pointer", x: 1, y: 2, space: "screen" }, { sessionId: "s" }),
    ).toEqual({ kind: "mouse", action: "move", x: 1, y: 2 });
  });

  test("a placed physical code outranks the key name, and unknown codes keep the name path", () => {
    expect(toWindowsInputCommand({ kind: "key", key: "Shift", code: "ShiftRight" })).toEqual({
      kind: "key",
      key: "Shift",
      code: "ShiftRight",
      down: true,
      vk: 0xa1,
    });
    expect(toWindowsInputCommand({ kind: "key", key: "a", code: "KeyA" })).toMatchObject({
      code: "KeyA",
      vk: 65,
    });
    expect(toWindowsInputCommand({ kind: "key", key: "z", code: "IntlYen" })).toMatchObject({
      code: "IntlYen",
      vk: 0x5d,
    });
    expect(toWindowsInputCommand({ kind: "key", key: "z", code: "NotAKey" })).toEqual({
      kind: "key",
      key: "z",
      code: "NotAKey",
      down: true,
      vk: 90,
    });
  });

  test("scroll carries both axes so horizontal travel is not dropped", () => {
    expect(toWindowsInputCommand({ kind: "scroll", dx: -2, dy: 3 }, { sessionId: "s" })).toEqual({
      kind: "wheel",
      dx: -2,
      dy: 3,
      sessionId: "s",
    });
  });
});

function fakeHelper(write: (line: string) => void): WindowsInputHelper {
  return { stdin: { write: vi.fn(write) } };
}

test("app-window input denies both Windows keys including misleading labels and legacy names", async () => {
  const writes: string[] = [];
  const sink = createWindowsInputSink({
    platform: "win32",
    spawnHelper: () => fakeHelper((line) => writes.push(line)),
  });
  await sink.startSession!("app", { rawSourceId: "window:123:0" });
  for (const event of [
    { key: "Meta" },
    { key: "r", code: "MetaLeft" },
    { key: "a", code: "MetaRight" },
    { key: "r", code: "OSLeft" },
    { key: "a", code: "OSRight" },
  ]) {
    expect(sink.applyInput("app", { kind: "key", ...event })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
  }
  expect(writes.map((line) => JSON.parse(line).kind)).toEqual(["bind"]);
  expect(sink.applyInput("app", { kind: "key", key: "Control", code: "ControlLeft" })).toEqual({
    status: "accepted",
  });
  expect(sink.applyInput("app", { kind: "key", key: "c", code: "KeyC" })).toEqual({
    status: "accepted",
  });
  await sink.startSession!("screen", {
    rawSourceId: "screen:1:0",
    screenBounds: { x: 0, y: 0, width: 1920, height: 1080 },
  });
  expect(sink.applyInput("screen", { kind: "key", key: "Meta", code: "MetaLeft" })).toEqual({
    status: "accepted",
  });
  sink.close();
});

test("rebinding a desktop session to an app drops its Windows-key authority", async () => {
  const writes: string[] = [];
  const sink = createWindowsInputSink({
    platform: "win32",
    spawnHelper: () => fakeHelper((line) => writes.push(line)),
  });
  await sink.startSession!("same", {
    rawSourceId: "screen:1:0",
    screenBounds: { x: 0, y: 0, width: 1920, height: 1080 },
  });
  expect(sink.applyInput("same", { kind: "key", key: "Meta" })).toEqual({ status: "accepted" });
  await sink.startSession!("same", { rawSourceId: "window:123:0" });
  expect(writes.map((line) => JSON.parse(line))).toEqual([
    expect.objectContaining({ kind: "bind-screen" }),
    expect.objectContaining({ kind: "key", key: "Meta", down: true }),
    expect.objectContaining({ kind: "key", key: "Meta", down: false }),
    expect.objectContaining({ kind: "unbind" }),
    expect.objectContaining({ kind: "bind" }),
  ]);
  expect(sink.applyInput("same", { kind: "key", key: "Meta" })).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
  sink.close();
});

describe("windowsTextPlan", () => {
  test("a plain run becomes its UTF-16 units with no extra entries", () => {
    expect(windowsTextPlan("abc")).toEqual([0x61, 0x62, 0x63]);
    expect(windowsTextPlan("héllo")).toEqual([0x68, 0xe9, 0x6c, 0x6c, 0x6f]);
  });

  test("an astral character keeps both surrogate units, so emoji are not truncated", () => {
    // U+1F600 is the pair D83D DE00. Sending only the high half types nothing.
    expect(windowsTextPlan("😀")).toEqual([0xd83d, 0xde00]);
    expect(windowsTextPlan("a😀b")).toEqual([0x61, 0xd83d, 0xde00, 0x62]);
    // Hangul is a single unit above 0x7fff, which a signed short could not carry.
    expect(windowsTextPlan("한")).toEqual([0xd55c]);
  });

  test("each newline is exactly one Return and nothing trails it", () => {
    expect(windowsTextPlan("a\nb")).toEqual([0x61, WINDOWS_TEXT_RETURN, 0x62]);
    expect(windowsTextPlan("a\n")).toEqual([0x61, WINDOWS_TEXT_RETURN]);
    expect(windowsTextPlan("\na")).toEqual([WINDOWS_TEXT_RETURN, 0x61]);
    expect(windowsTextPlan("a\n\nb")).toEqual([
      0x61,
      WINDOWS_TEXT_RETURN,
      WINDOWS_TEXT_RETURN,
      0x62,
    ]);
    expect(windowsTextPlan("abc")).not.toContain(WINDOWS_TEXT_RETURN);
  });

  test("an already-normalized payload plans identically", () => {
    const once = normalizeStreamText("a\r\nb");
    expect(once).toBe("a\nb");
    expect(windowsTextPlan(once as string)).toEqual(
      windowsTextPlan(normalizeStreamText(once) as string),
    );
  });

  test("the plan stays inside the helper's single-batch bound", () => {
    // Every unit becomes exactly one down/up pair, so the batch is bounded by
    // the wire bound rather than by the payload's byte length.
    expect(windowsTextPlan("a".repeat(256))).toHaveLength(256);
    expect(windowsTextPlan("a".repeat(256)).length * 2).toBeLessThanOrEqual(2048);
  });
});

describe("authored Windows helper script", () => {
  const script = WINDOWS_INPUT_HELPER_SCRIPT;

  test("holds keys per native key, never per session", () => {
    // A session-prefixed key would give each session its own OS key and one
    // session's unbind would send a key-up for a key another session holds.
    expect(script).not.toContain('$k = "$id|$vk|$extended"');
    expect(script).toContain('$k = "$vk|$extended"');
    expect(script).toContain("if ($script:keys[$k].Count -eq 0) {");
  });

  test("releases a key only for its last owner, after the ownership check", () => {
    const release = script.slice(script.indexOf("function Key-Released"));
    expect(release).toContain("if ($script:keys[$k] -notcontains [string]$id) { return }");
    // The key-up must come after the refcount drop, not before it.
    expect(release.indexOf("[AmbleInput]::Key($vk, $false, $extended)")).toBeGreaterThan(
      release.indexOf("$script:keys.Remove($k)"),
    );
  });

  test("a repeat never records a second owner", () => {
    expect(script).toContain(
      "if ($script:keys[$k] -notcontains [string]$id) { $script:keys[$k] += [string]$id }",
    );
    expect(script).toContain(
      "if ($script:buttons[$button] -notcontains $id) { $script:buttons[$button] += $id }",
    );
  });

  test("a button release is settled before anything is injected", () => {
    const mouseBranch = script.slice(script.indexOf("} elseif ($command.kind -eq 'mouse')"));
    const settle = mouseBranch.indexOf("elseif ($action -eq 'up')");
    const inject = mouseBranch.indexOf("[AmbleInput]::ScreenMouse");
    expect(settle).toBeGreaterThan(0);
    // Ownership is decided first, so a release this session does not own can
    // never reach the desktop.
    expect(settle).toBeLessThan(inject);
    expect(mouseBranch).toContain("if ($owners -notcontains $id) { continue }");
  });

  test("a refused injection reports a fixed marker instead of failing silently", () => {
    expect(script).toContain("[Console]::Out.WriteLine('failed')");
    expect(script).toContain("!= (uint)inputs.Length");
    expect(script).toContain("Marshal.GetLastWin32Error()");
  });

  test("the helper classifies a secure desktop and an elevated foreground window", () => {
    expect(script).toContain("public static int Probe()");
    expect(script).toContain(
      '[DllImport("user32.dll", SetLastError = true)] public static extern IntPtr OpenInputDesktop',
    );
    expect(script).toContain("DESKTOP_SWITCHDESKTOP");
    expect(script).toContain("TokenElevation");
    expect(script).toContain('[Console]::Out.WriteLine("state:$state")');
    // Commands are followed by a probe, so a silent UIPI drop is still noticed.
    expect(script).toContain("Probe-State");
    expect(script).toContain("$command.kind -eq 'probe'");
    // Capturing and injecting stay in the same helper; this only observes state.
    expect(script).not.toContain("SendSAS");
    expect(script).not.toContain("SetThreadDesktop");
  });

  test("releases never move the pointer to the origin", () => {
    expect(script).not.toContain("Mouse($flags, 0, 0)");
    expect(script).not.toContain("::Mouse($flags, 0, 0)");
    expect(script).toContain("MouseButton((Button-Flags $b 'up'))");
    // The only path that moves the cursor is an explicit pointer event.
    expect(script).toContain("[AmbleInput]::Mouse($flags, [int]$command.x, [int]$command.y)");
  });

  test("text is one bounded, count-checked batch built from the plan", () => {
    expect(script).toContain("public static void Text(int[] plan)");
    expect(script).toContain("SendAll(inputs.ToArray())");
    expect(script).toContain("[AmbleInput]::Text([int[]]$units)");
    // The surrogate and newline rules live in the plan, not in string handling
    // here, so the helper has no branch that can drop a unit.
    expect(script).not.toContain("IsHighSurrogate");
    expect(script).toContain("unchecked((ushort)unit)");
    expect(script).toContain("inputs.Length > 2048");
  });

  test("both code tables are populated before the script runs", () => {
    expect(script).toContain("$script:keys = @{}");
    expect(script).toContain("$script:codes.ContainsKey([string]$command.code)");
    expect(script).toContain("$script:named.ContainsKey([string]$command.key)");
    expect(WINDOWS_PHYSICAL_KEYS.KeyA).toEqual({ vk: 65, extended: false });
  });

  test("a blocked SendInput surfaces instead of being swallowed", () => {
    expect(script).toContain("SetLastError = true");
    expect(script).toContain("Marshal.GetLastWin32Error()");
    expect(script).toContain("!= (uint)inputs.Length");
  });

  test("EOF releases everything the host still holds", () => {
    expect(script).toContain("if ($null -eq $line) { try { Release-All } catch { }; break }");
  });

  test("both wheel axes are injected", () => {
    expect(script).toContain("0x0800");
    expect(script).toContain("0x01000");
    expect(script).toContain("public static void Wheel(int dx, int dy)");
  });
});

describe("createWindowsInputSink", () => {
  test("writes one JSON command per event on Windows", () => {
    const helper = fakeHelper(() => undefined);
    const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => helper });
    sink.startSession?.("session-1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    expect(sink.applyInput("session-1", { kind: "key", key: "a" })).toEqual({
      status: "accepted",
    });
    expect(helper.stdin.write).toHaveBeenCalledWith(
      '{"kind":"key","key":"a","down":true,"vk":65,"sessionId":"session-1"}\n',
    );
  });

  test("denies on non-Windows platforms without spawning", () => {
    const spawnHelper = vi.fn();
    const sink = createWindowsInputSink({ platform: "darwin", spawnHelper });
    expect(sink.applyInput("session-1", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(spawnHelper).not.toHaveBeenCalled();
  });

  test("a failed pipe write denies and drops the helper for a later retry", () => {
    const failing = fakeHelper(() => {
      throw new Error("closed");
    });
    const spawnHelper = vi.fn(() => failing);
    const sink = createWindowsInputSink({ platform: "win32", spawnHelper });
    expect(sink.startSession?.("session-1", { rawSourceId: "window:12:0" })).toBe(false);
    expect(sink.applyInput("session-1", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    const healthy = fakeHelper(() => undefined);
    spawnHelper.mockReturnValueOnce(healthy);
    expect(sink.startSession?.("session-1", { rawSourceId: "window:12:0" })).toBe(true);
    expect(sink.applyInput("session-1", { kind: "key", key: "b" })).toEqual({ status: "accepted" });
    expect(spawnHelper).toHaveBeenCalledTimes(2);
  });

  test("binds normalized pointer input to the capture target and denies it unbound", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    expect(
      sink.applyInput("session-1", { kind: "pointer", x: 1, y: 2, space: "normalized" }),
    ).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });

    sink.startSession?.("session-1", { rawSourceId: "window:12:0", label: "My Game" });
    expect(lines[0]).toBe('{"kind":"bind","sessionId":"session-1","windowId":"12"}\n');
    expect(
      sink.applyInput("session-1", { kind: "pointer", x: 1, y: 2, space: "normalized" }),
    ).toEqual({ status: "accepted" });
    expect(lines[1]).toContain('"normalized":true');
    expect(lines[1]).toContain('"sessionId":"session-1"');

    sink.endSession?.("session-1");
    // Nothing was held here, so only the unbind goes out.
    expect(lines[2]).toBe('{"kind":"unbind","sessionId":"session-1"}\n');
    expect(
      sink.applyInput("session-1", { kind: "pointer", x: 1, y: 2, space: "normalized" }),
    ).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
  });

  test("a target without an exact native window handle never binds input", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    expect(sink.startSession?.("session-1", { label: "My Game" })).toBe(false);
    expect(lines).toEqual([]);
    expect(
      sink.applyInput("session-1", { kind: "pointer", x: 1, y: 2, space: "normalized" }),
    ).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
  });
  test("an app session denies absolute pointer coordinates and binds keys to its session", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    expect(sink.startSession?.("app", { rawSourceId: "window:42:0" })).toBe(true);
    expect(sink.applyInput("app", { kind: "pointer", x: 99, y: 100, space: "screen" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(sink.applyInput("app", { kind: "key", key: "Enter" })).toEqual({ status: "accepted" });
    expect(lines).toEqual([
      '{"kind":"bind","sessionId":"app","windowId":"42"}\n',
      '{"kind":"key","key":"Enter","down":true,"sessionId":"app"}\n',
    ]);
  });
  test("binds a selected screen rectangle and releases the helper", () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
      const kill = vi.fn();
      child.stdin = { write: (line: string) => lines.push(line) };
      child.kill = kill;
      child.stdout = { on: () => undefined };
      const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
      sink.startSession?.("desktop", {
        screenBounds: { x: -1920, y: 0, width: 1920, height: 1080 },
      });
      expect(lines[0]).toContain('"kind":"bind-screen"');
      expect(lines[0]).toContain('"x":-1920');
      expect(
        sink.applyInput("desktop", { kind: "pointer", x: 16384, y: 8192, space: "normalized" }),
      ).toEqual({ status: "accepted" });
      sink.endSession?.("desktop");
      expect(lines.at(-1)).toContain('"kind":"unbind"');
      sink.close?.();
      // The helper is killed only after the drain grace window.
      vi.advanceTimersByTime(INPUT_SHUTDOWN_GRACE_MS);
      expect(kill).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
  test("retires selected-screen control when the Windows helper exits", () => {
    const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
    child.stdin = { write: vi.fn() };
    const onUnavailable = vi.fn();
    const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
    expect(
      sink.startSession?.("desktop", {
        screenBounds: { x: 0, y: 0, width: 1920, height: 1080 },
        onUnavailable,
      }),
    ).toBe(true);
    child.emit("exit");
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(sink.applyInput("desktop", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    sink.close?.();
  });

  test("one session's release never lifts a key another session holds", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    for (const session of ["s1", "s2"])
      expect(
        sink.startSession?.(session, { screenBounds: { x: 0, y: 0, width: 800, height: 600 } }),
      ).toBe(true);
    lines.length = 0;

    expect(sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft" })).toEqual({
      status: "accepted",
    });
    expect(sink.applyInput("s2", { kind: "key", key: "Shift", code: "ShiftLeft" })).toEqual({
      status: "accepted",
    });
    // s1 lets go first. The owner transition is forwarded so the helper drops
    // its own owner record, but nothing lifts the key while s2 still holds it.
    expect(
      sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft", down: false }),
    ).toEqual({ status: "accepted" });
    expect(lines.at(-1)).toBe(
      '{"kind":"key","key":"Shift","code":"ShiftLeft","down":false,"vk":160,"sessionId":"s1"}\n',
    );
    // s1 owns nothing now, so ending it releases no key at all.
    lines.length = 0;
    sink.endSession?.("s1");
    expect(lines).toEqual(['{"kind":"unbind","sessionId":"s1"}\n']);
    expect(
      sink.applyInput("s2", { kind: "key", key: "Shift", code: "ShiftLeft", down: false }),
    ).toEqual({ status: "accepted" });
    expect(lines.at(-1)).toBe(
      '{"kind":"key","key":"Shift","code":"ShiftLeft","down":false,"vk":160,"sessionId":"s2"}\n',
    );
    sink.endSession?.("s2");
  });

  test("a legacy name and its physical code share one held key across sessions", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    for (const session of ["s1", "s2"])
      sink.startSession?.(session, { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    lines.length = 0;

    // s1 is an older viewer and sends only the key name; s2 sends the code.
    expect(sink.applyInput("s1", { kind: "key", key: "a" })).toEqual({ status: "accepted" });
    expect(sink.applyInput("s2", { kind: "key", key: "a", code: "KeyA" })).toEqual({
      status: "accepted",
    });
    // s1 letting go is forwarded as an owner transition so the helper drops its
    // own record of s1, even though it must not lift the key s2 still holds.
    expect(sink.applyInput("s1", { kind: "key", key: "a", down: false })).toEqual({
      status: "accepted",
    });
    expect(lines.at(-1)).toBe('{"kind":"key","key":"a","down":false,"vk":65,"sessionId":"s1"}\n');
    lines.length = 0;
    sink.endSession?.("s1");
    expect(lines).toEqual(['{"kind":"unbind","sessionId":"s1"}\n']);
    expect(sink.applyInput("s2", { kind: "key", key: "a", code: "KeyA", down: false })).toEqual({
      status: "accepted",
    });
    // The release is sent with the identity the press was remembered under, so
    // it resolves to the same virtual key (65) the mixed clients were pressing.
    expect(lines.at(-1)).toBe('{"kind":"key","key":"a","down":false,"vk":65,"sessionId":"s2"}\n');
    sink.endSession?.("s2");
  });

  test("auto-repeat is forwarded once per repeat without a second held key", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    lines.length = 0;
    sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
    sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
    sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
    expect(lines.filter((line) => line.includes('"down":true'))).toHaveLength(3);
    lines.length = 0;
    sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA", down: false });
    expect(lines).toEqual([
      '{"kind":"key","key":"a","code":"KeyA","down":false,"vk":65,"sessionId":"s1"}\n',
    ]);
    sink.endSession?.("s1");
  });

  test("held buttons and keys are released before the unbind", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    lines.length = 0;
    sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
    sink.applyInput("s1", { kind: "pointer", x: 10, y: 10, down: true, space: "normalized" });
    lines.length = 0;
    sink.endSession?.("s1");
    // Buttons release first, then keys, then the unbind drops the binding.
    expect(lines).toEqual([
      '{"kind":"mouse","action":"up","x":10,"y":10,"button":"left","normalized":true,"sessionId":"s1"}\n',
      '{"kind":"key","key":"a","code":"KeyA","down":false,"vk":65,"sessionId":"s1"}\n',
      '{"kind":"unbind","sessionId":"s1"}\n',
    ]);
  });

  test("a rebind keeps the binding and never releases held input", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft" });
    lines.length = 0;

    // Same session, updated screen bounds: the binding is refreshed and the
    // held modifier survives, because the release for it already happened.
    expect(
      sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 1024, height: 768 } }),
    ).toBe(true);
    expect(lines).toEqual([
      '{"kind":"bind-screen","sessionId":"s1","x":0,"y":0,"width":1024,"height":768}\n',
    ]);
    expect(
      sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft", down: false }),
    ).toEqual({ status: "accepted" });
    expect(lines.at(-1)).toContain('"down":false');
    sink.endSession?.("s1");
  });

  test("an app-window rebind also preserves the binding", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    expect(sink.startSession?.("app", { rawSourceId: "window:42:0" })).toBe(true);
    sink.applyInput("app", { kind: "key", key: "F5", code: "F5" });
    lines.length = 0;
    expect(sink.startSession?.("app", { rawSourceId: "window:42:0" })).toBe(true);
    expect(lines).toEqual(['{"kind":"bind","sessionId":"app","windowId":"42"}\n']);
    sink.endSession?.("app");
  });

  test("close releases everything the host still holds", () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
      const kill = vi.fn();
      child.stdin = { write: (line: string) => lines.push(line) };
      child.kill = kill;
      child.stdout = { on: () => undefined };
      const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
      sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
      sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
      lines.length = 0;
      sink.close?.();
      expect(lines).toEqual(['{"kind":"release-all"}\n']);
      vi.advanceTimersByTime(INPUT_SHUTDOWN_GRACE_MS);
      expect(kill).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a per-session release never lifts another owner's held input", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    const screen = { x: 0, y: 0, width: 800, height: 600 };
    sink.startSession?.("s1", { screenBounds: screen });
    sink.startSession?.("s2", { screenBounds: screen });
    lines.length = 0;

    // s1 holds Shift and the left button; s2 holds Shift and the right button.
    sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft" });
    sink.applyInput("s1", { kind: "pointer", x: 100, y: 100, down: true, space: "normalized" });
    sink.applyInput("s2", { kind: "key", key: "Shift", code: "ShiftLeft" });
    sink.applyInput("s2", {
      kind: "pointer",
      x: 200,
      y: 200,
      down: true,
      button: "right",
      space: "normalized",
    });
    lines.length = 0;

    // Ending s1 releases only what s1 holds: its left button, at s1's own point.
    // Shift is absent because s2 still owns it.
    sink.endSession?.("s1");
    expect(lines).toEqual([
      '{"kind":"mouse","action":"up","x":100,"y":100,"button":"left","normalized":true,"sessionId":"s1"}\n',
      '{"kind":"unbind","sessionId":"s1"}\n',
    ]);

    // s2's Shift survives, so its release is still a real release.
    lines.length = 0;
    sink.applyInput("s2", { kind: "key", key: "Shift", code: "ShiftLeft", down: false });
    expect(lines).toEqual([
      '{"kind":"key","key":"Shift","code":"ShiftLeft","down":false,"vk":160,"sessionId":"s2"}\n',
    ]);

    // s2's button still releases at s2's own last point, not s1's.
    lines.length = 0;
    sink.applyInput("s2", {
      kind: "pointer",
      x: 220,
      y: 240,
      down: false,
      button: "right",
      space: "normalized",
    });
    expect(lines).toEqual([
      '{"kind":"mouse","action":"up","x":220,"y":240,"button":"right","normalized":true,"sessionId":"s2"}\n',
    ]);
    sink.endSession?.("s2");
  });

  test("an end during a pending start cannot be undone by that start", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    expect(
      sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } }),
    ).toBe(true);
    // A newer start supersedes the older one; the retired generation's write
    // must not leave a live binding behind.
    expect(
      sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 1024, height: 768 } }),
    ).toBe(true);
    sink.endSession?.("s1");
    lines.length = 0;
    expect(sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(lines).toEqual([]);
  });

  test("line count and surrogate pairs survive the text command intact", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    lines.length = 0;

    // One newline in, one newline out: the helper turns each into a Return, so
    // an extra Return here would type a phantom blank line.
    expect(sink.applyInput("s1", { kind: "text", text: "a\nb" })).toEqual({ status: "accepted" });
    expect(sink.applyInput("s1", { kind: "text", text: "abc" })).toEqual({ status: "accepted" });
    // A trailing newline is kept, not doubled, and a surrogate pair stays whole.
    expect(sink.applyInput("s1", { kind: "text", text: "a\n" })).toEqual({ status: "accepted" });
    expect(sink.applyInput("s1", { kind: "text", text: "😀" })).toEqual({ status: "accepted" });
    expect(lines.map((line) => JSON.parse(line).text)).toEqual(["a\nb", "abc", "a\n", "😀"]);
    // The emoji survives as both of its UTF-16 units on the helper wire.
    expect(JSON.parse(lines[3]).units).toEqual([0xd83d, 0xde00]);
  });

  test("teardown releases without depending on the caller's order, and only once", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
    lines.length = 0;

    // endSession owns the release itself: a caller that never released held
    // input first still gets it released, exactly once.
    sink.endSession?.("s1");
    expect(lines).toEqual([
      '{"kind":"key","key":"a","code":"KeyA","down":false,"vk":65,"sessionId":"s1"}\n',
      '{"kind":"unbind","sessionId":"s1"}\n',
    ]);
    // A repeated or reversed teardown must not release anything it never held.
    lines.length = 0;
    sink.endSession?.("s1");
    expect(lines).toEqual([]);
    sink.close?.();
    lines.length = 0;
    sink.endSession?.("s1");
    sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
    expect(lines).toEqual([]);
  });

  test("a closed sink refuses to bind again", () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
      child.stdin = { write: (line: string) => lines.push(line) };
      child.kill = vi.fn();
      child.stdout = { on: () => undefined };
      const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
      expect(
        sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } }),
      ).toBe(true);
      sink.close?.();
      lines.length = 0;
      // The sink is finished, so no bind is written for it, and no older pending
      // start can bring it back.
      expect(
        sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 1024, height: 768 } }),
      ).toBe(false);
      expect(lines).toEqual([]);
      vi.advanceTimersByTime(INPUT_SHUTDOWN_GRACE_MS);
    } finally {
      vi.useRealTimers();
    }
  });

  test("close drains the release before the helper is killed", () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
      const end = vi.fn();
      const kill = vi.fn();
      child.stdin = { write: (line: string) => lines.push(line), end };
      child.kill = kill;
      child.stdout = { on: () => undefined };
      const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
      sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
      sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" });
      lines.length = 0;

      sink.close?.();
      // The release is queued and the pipe is closed; the helper is not killed
      // yet, because a killed helper cannot lift the key it still holds.
      expect(lines).toEqual(['{"kind":"release-all"}\n']);
      expect(end).toHaveBeenCalledOnce();
      expect(kill).not.toHaveBeenCalled();

      // Only after the bounded grace window, if it has not exited on its own.
      vi.advanceTimersByTime(INPUT_SHUTDOWN_GRACE_MS);
      expect(kill).toHaveBeenCalledOnce();
      // A closed sink never spawns or writes again.
      lines.length = 0;
      expect(sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" })).toEqual({
        status: "denied",
        code: "STREAM_UNAVAILABLE",
      });
      sink.close?.();
      expect(lines).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a refused injection suspends control instead of retiring the session", () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
      let onData: ((chunk: unknown) => void) | undefined;
      child.stdin = { write: (line: string) => lines.push(line) };
      child.stdout = { on: (_event, listener) => (onData = listener) };
      const onUnavailable = vi.fn();
      const onNotice = vi.fn();
      const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
      sink.startSession?.("s1", {
        screenBounds: { x: 0, y: 0, width: 800, height: 600 },
        onUnavailable,
        onNotice,
      });
      lines.length = 0;

      // SendInput was refused, and the helper probed the input desktop.
      onData?.("failed\nstate:1\n");
      // A best-effort release is queued and control is suspended, but the
      // session, its binding and the helper all stay alive.
      expect(lines).toEqual(['{"kind":"release-all"}\n']);
      expect(onNotice).toHaveBeenCalledWith("secure-desktop");
      expect(onUnavailable).not.toHaveBeenCalled();
      expect(sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" })).toEqual({
        status: "denied",
        code: "STREAM_INPUT_DENIED",
      });
      sink.close?.();
    } finally {
      vi.useRealTimers();
    }
  });

  test("the helper's chunks are joined before a state is acted on", () => {
    const lines: string[] = [];
    const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
    let onData: ((chunk: unknown) => void) | undefined;
    child.stdin = { write: (line: string) => lines.push(line) };
    child.stdout = { on: (_event, listener) => (onData = listener) };
    const onNotice = vi.fn();
    const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
    sink.startSession?.("s1", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
      onNotice,
    });
    onData?.("sta");
    onData?.("te:2\r");
    onData?.("\n");
    expect(onNotice).toHaveBeenCalledOnce();
    expect(onNotice).toHaveBeenCalledWith("administrator-window");
    sink.close?.();
  });

  test("an elevated foreground window suspends before the next silent UIPI drop", () => {
    const lines: string[] = [];
    const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
    let onData: ((chunk: unknown) => void) | undefined;
    child.stdin = { write: (line: string) => lines.push(line) };
    child.stdout = { on: (_event, listener) => (onData = listener) };
    const onNotice = vi.fn();
    const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
    sink.startSession?.("s1", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
      onNotice,
    });
    onData?.("failed\nstate:2\n");
    expect(onNotice).toHaveBeenCalledWith("administrator-window");
    expect(sink.applyInput("s1", { kind: "pointer", x: 1, y: 2, space: "normalized" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    sink.close?.();
  });

  test("returning to the ordinary desktop resumes input without a rebind", () => {
    const lines: string[] = [];
    const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
    let onData: ((chunk: unknown) => void) | undefined;
    child.stdin = { write: (line: string) => lines.push(line) };
    child.stdout = { on: (_event, listener) => (onData = listener) };
    const onNotice = vi.fn();
    const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
    sink.startSession?.("s1", {
      screenBounds: { x: 0, y: 0, width: 800, height: 600 },
      onNotice,
    });
    onData?.("state:1\n");
    onData?.("state:0\n");
    expect(onNotice).toHaveBeenNthCalledWith(1, "secure-desktop");
    expect(onNotice).toHaveBeenNthCalledWith(2, null);
    lines.length = 0;
    expect(sink.applyInput("s1", { kind: "key", key: "a", code: "KeyA" })).toEqual({
      status: "accepted",
    });
    // The same binding is reused; no bind or unbind is written on resume.
    expect(lines).toEqual([
      '{"kind":"key","key":"a","code":"KeyA","down":true,"vk":65,"sessionId":"s1"}\n',
    ]);
    sink.close?.();
  });

  test("a transient refusal on the ordinary desktop does not hide the next real notice", () => {
    const lines: string[] = [];
    const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
    let onData: ((chunk: unknown) => void) | undefined;
    child.stdin = { write: (line: string) => lines.push(line) };
    child.stdout = { on: (_event, listener) => (onData = listener) };
    const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    sink.applyInput("s1", { kind: "key", key: "Shift", code: "ShiftLeft" });
    // One refused event, then a probe that says the desktop is normal again.
    onData?.("failed\nstate:0\n");
    lines.length = 0;
    // The key is still held; entering the secure desktop must release it once.
    onData?.("state:1\n");
    expect(lines).toEqual(['{"kind":"release-all"}\n']);
    sink.close?.();
  });

  test("a suspended session probes the desktop and does not write input", () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      const child = new EventEmitter() as EventEmitter & WindowsInputHelper;
      let onData: ((chunk: unknown) => void) | undefined;
      child.stdin = { write: (line: string) => lines.push(line) };
      child.stdout = { on: (_event, listener) => (onData = listener) };
      const sink = createWindowsInputSink({ platform: "win32", spawnHelper: () => child });
      sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
      onData?.("state:1\n");
      lines.length = 0;
      vi.advanceTimersByTime(500);
      expect(lines).toContain('{"kind":"probe"}\n');
      expect(lines.every((line) => line === '{"kind":"probe"}\n')).toBe(true);
      onData?.("state:0\n");
      lines.length = 0;
      expect(sink.applyInput("s1", { kind: "key", key: "b", code: "KeyB" })).toEqual({
        status: "accepted",
      });
      vi.advanceTimersByTime(500);
      expect(lines.some((line) => line.includes('"kind":"key"'))).toBe(true);
      sink.close?.();
    } finally {
      vi.useRealTimers();
    }
  });

  test("invalid text is denied without inserting anything", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    lines.length = 0;
    expect(sink.applyInput("s1", { kind: "text", text: "" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(sink.applyInput("s1", { kind: "text", text: "a\tb" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(sink.applyInput("s1", { kind: "text", text: "a".repeat(257) })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(sink.applyInput("s1", { kind: "text", text: "\ud83d" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(lines).toEqual([]);
  });
  test("valid text is sent as one bounded command with no modifier", () => {
    const lines: string[] = [];
    const sink = createWindowsInputSink({
      platform: "win32",
      spawnHelper: () => fakeHelper((line) => lines.push(line)),
    });
    sink.startSession?.("s1", { screenBounds: { x: 0, y: 0, width: 800, height: 600 } });
    lines.length = 0;
    expect(sink.applyInput("s1", { kind: "text", text: "héllo 😀\r\n" })).toEqual({
      status: "accepted",
    });
    expect(JSON.parse(lines[0])).toMatchObject({ kind: "text", sessionId: "s1" });
    expect(JSON.parse(lines[0]).units).toEqual([
      0x68, 0xe9, 0x6c, 0x6c, 0x6f, 0x20, 0xd83d, 0xde00, -1,
    ]);
    sink.endSession?.("s1");
  });
});
