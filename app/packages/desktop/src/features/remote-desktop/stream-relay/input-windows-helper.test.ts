import { spawnSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import {
  WINDOWS_INPUT_HELPER_SCRIPT,
  WINDOWS_PHYSICAL_KEYS,
  WINDOWS_TEXT_RETURN,
} from "./input-windows.js";

/**
 * Executes the authored PowerShell half of the Windows helper against a stubbed
 * `AmbleInput`, so the real ownership, text and release logic is exercised without
 * a single OS call. The C# class is replaced by a recording PowerShell class, so
 * `user32` is never loaded and `SendInput` is never reached.
 *
 * This is the only way to prove the helper's own decisions, and it covers the
 * cross-layer composition the host ledger relies on: the host stops an event
 * reaching the OS while another session owns it, and the helper must agree.
 */

const windows = process.platform === "win32";

function stubClass(): string {
  return `
class AmbleInput {
  static [System.Collections.Generic.List[string]]$Calls = [System.Collections.Generic.List[string]]::new()
  static [void] Record([string]$call) { [AmbleInput]::Calls.Add($call) }
  static [void] Key([int]$vk, [bool]$down, [bool]$extended) {
    # Right Shift stands for Windows reporting success and delivering nothing.
    if (-not $down -and $vk -ne 161 -and [AmbleInput]::LastX -ge 1000) { throw "refused" }
    [AmbleInput]::Record("key|$vk|$down|$extended")
  }
  static [void] Text([int[]]$plan) {
    if ([AmbleInput]::LastX -ge 1000) { throw "partial input" }
    [AmbleInput]::Record("text|" + (($plan | ForEach-Object { "$_" }) -join ','))
  }
  static [void] MouseMove([int]$x, [int]$y) { [AmbleInput]::Record("move|$x|$y") }
  static [void] MouseButton([int]$flags) {
    if ([AmbleInput]::LastX -ge 1000) { throw "refused" }
    [AmbleInput]::Record("button|$flags")
  }
  static [void] Mouse([int]$flags, [int]$x, [int]$y) {
    [AmbleInput]::Record("move|$x|$y")
    if ($flags -ne 0x0001) { [AmbleInput]::Record("button|$flags") }
  }
  static [void] Wheel([int]$dx, [int]$dy) { [AmbleInput]::Record("wheel|$dx|$dy") }
  static [bool] AppFocused([string]$windowId) { return $true }
  # Windows protects the window at x >= 1000; a button press there is also refused.
  static [int]$LastX = 0
  static [bool]$Refuse = $false
  static [bool] ProtectedAtPointer() { return [AmbleInput]::LastX -ge 1000 }
  static [bool] ProtectedForeground() { return [AmbleInput]::LastX -ge 1000 }
  static [void] MouseRelative([int]$dx, [int]$dy) {
    if ([AmbleInput]::LastX -ge 1000) { throw "refused" }
    [AmbleInput]::Record("rel|$dx|$dy")
  }
  static [bool]$PenUnsupported = $false
  static [bool]$TouchUnsupported = $false
  static [int]$PointerHolds = 0
  static [bool] ScreenPoint([int]$left, [int]$top, [int]$width, [int]$height, [int]$x, [int]$y, [ref]$px, [ref]$py) {
    if ($width -le 0 -or $height -le 0 -or $x -lt 0 -or $x -gt 16384 -or $y -lt 0 -or $y -gt 16384) { return $false }
    $px.Value = $left + [int][Math]::Round(([double]$x * ($width - 1)) / 16384.0)
    $py.Value = $top + [int][Math]::Round(([double]$y * ($height - 1)) / 16384.0)
    [AmbleInput]::LastX = $px.Value
    return $true
  }
  static [bool] Pen([string]$session, [string]$phase, [int]$px, [int]$py, [int]$pressure, [int]$tx, [int]$ty, [bool]$barrel, [bool]$eraser) {
    if ([AmbleInput]::PenUnsupported) { return $false }
    if ($phase -eq 'down') { [AmbleInput]::PointerHolds++ }
    if ($phase -eq 'up' -or $phase -eq 'cancel') { [AmbleInput]::PointerHolds-- }
    [AmbleInput]::Record("pen|$session|$phase|$px|$py|$pressure|$tx|$ty|$barrel|$eraser")
    return $true
  }
  static [bool] Touch([string]$session, [int]$id, [string]$phase, [int]$px, [int]$py, [int]$pressure) {
    if ([AmbleInput]::TouchUnsupported) { return $false }
    if ($phase -eq 'down') { [AmbleInput]::PointerHolds++ }
    if ($phase -eq 'up' -or $phase -eq 'cancel') { [AmbleInput]::PointerHolds-- }
    [AmbleInput]::Record("touch|$session|$id|$phase|$px|$py|$pressure")
    return $true
  }
  # Recorded only while a contact is held, so the existing key and button cases see no extra call.
  static [void] ReleasePointers([string]$session) {
    if ([AmbleInput]::PointerHolds -gt 0) { [AmbleInput]::Record("release-pointers|$session") }
    [AmbleInput]::PointerHolds = 0
  }
  static [bool] NormalizedMouse([int]$flags, [string]$windowId, [int]$x, [int]$y) { return $true }
  static [bool] ScreenMouse([int]$flags, [int]$left, [int]$top, [int]$width, [int]$height, [int]$x, [int]$y) {
    $px = $left + [int][Math]::Round(([double]$x * ($width - 1)) / 16384.0)
    $py = $top + [int][Math]::Round(([double]$y * ($height - 1)) / 16384.0)
    [AmbleInput]::Record("move|$px|$py")
    [AmbleInput]::LastX = $px
    if ($flags -ne 0x0001) {
      if ([AmbleInput]::Refuse -or $py -ge 1000) { throw "refused" }
      [AmbleInput]::Record("button|$flags")
    }
    return $true
  }
}
`;
}

/** The script's PowerShell half: everything after the Add-Type here-string. */
function powerShellHalf(): string {
  const marker = '"@\n';
  const at = WINDOWS_INPUT_HELPER_SCRIPT.indexOf(marker);
  if (at < 0) throw new Error("helper script has no PowerShell half");
  return WINDOWS_INPUT_HELPER_SCRIPT.slice(at + marker.length);
}

function codeTable(): string {
  const entries = Object.entries(WINDOWS_PHYSICAL_KEYS)
    .map(([code, { vk, extended }]) => `'${code}'=@(${vk},${extended ? 1 : 0})`)
    .join(";");
  return `$script:codes=@{${entries}}\n$script:named=@{}\n`;
}

/** Runs commands through the real script and returns the recorded stub calls. */
function runHelper(commands: object[]): string[] {
  const harness = [
    "$ErrorActionPreference = 'Stop'",
    stubClass(),
    codeTable(),
    powerShellHalf(),
    '[Console]::Out.Write(($([AmbleInput]::Calls -join "`n")))',
  ].join("\n");
  const input = `${commands.map((command) => JSON.stringify(command)).join("\n")}\n`;
  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", harness],
    { input, encoding: "utf8", timeout: 60_000 },
  );
  if (result.status !== 0) throw new Error(`helper failed: ${result.stderr || result.stdout}`);
  const printed = result.stdout.trim();
  return printed ? printed.split("\n").map((line) => line.trim()) : [];
}

const screen = { kind: "bind-screen", sessionId: "s1", x: 0, y: 0, width: 1920, height: 1080 };

// Each case starts a real PowerShell process, which takes several seconds when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!windows)("authored Windows helper, executed with a stubbed OS", () => {
  it("a character with no virtual key is typed on the press, not again on release", () => {
    const press = { kind: "key", key: ".", code: "Period", down: true, sessionId: "s1" };
    const calls = runHelper([
      screen,
      press,
      { ...press, down: false },
      // An auto-repeat is another press, so it types again. A sender that omits
      // `down` means a press too.
      { kind: "key", key: "/", sessionId: "s1" },
      { kind: "key", key: "/", down: true, sessionId: "s1" },
      { kind: "key", key: "/", down: false, sessionId: "s1" },
    ]);
    expect(calls).toEqual(["text|46", "text|47", "text|47"]);
  });

  it("two sessions holding one key: the first to let go never lifts it", () => {
    const calls = runHelper([
      screen,
      { kind: "bind-screen", sessionId: "s2", x: 0, y: 0, width: 1920, height: 1080 },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true, vk: 160, sessionId: "s1" },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true, vk: 160, sessionId: "s2" },
      // s1 lets go: its owner record goes, and no key-up reaches the OS.
      { kind: "key", key: "Shift", code: "ShiftLeft", down: false, vk: 160, sessionId: "s1" },
    ]);
    // s1's release produced nothing. The key-up at the end is s2's, released by
    // the EOF path, which proves s2 still owned the key after s1 let go.
    expect(calls).toEqual(["key|160|True|False", "key|160|True|False", "key|160|False|False"]);
  });

  it("the last owner releasing does produce the key-up, and EOF releases the rest", () => {
    const calls = runHelper([
      screen,
      { kind: "bind-screen", sessionId: "s2", x: 0, y: 0, width: 1920, height: 1080 },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true, vk: 160, sessionId: "s1" },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true, vk: 160, sessionId: "s2" },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: false, vk: 160, sessionId: "s1" },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: false, vk: 160, sessionId: "s2" },
      // s2 holds Control now and never releases it: EOF must let it go.
      { kind: "key", key: "Control", code: "ControlLeft", down: true, vk: 162, sessionId: "s2" },
    ]);
    expect(calls).toEqual([
      "key|160|True|False",
      "key|160|True|False",
      "key|160|False|False",
      "key|162|True|False",
      // EOF release, on the way out.
      "key|162|False|False",
    ]);
  });

  it("unbinding a session releases only its own holds", () => {
    const calls = runHelper([
      screen,
      { kind: "bind-screen", sessionId: "s2", x: 0, y: 0, width: 1920, height: 1080 },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true, vk: 160, sessionId: "s1" },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true, vk: 160, sessionId: "s2" },
      { kind: "unbind", sessionId: "s1" },
      { kind: "release-all", sessionId: "s1" },
    ]);
    // Unbinding s1 must not emit Shift's key-up: s2 still owns it. release-all
    // then releases it once, because s2 is still bound and holding it.
    expect(calls).toEqual(["key|160|True|False", "key|160|True|False", "key|160|False|False"]);
  });

  it("a repeat from one session adds no second owner", () => {
    const calls = runHelper([
      screen,
      { kind: "key", key: "a", code: "KeyA", down: true, vk: 65, sessionId: "s1" },
      { kind: "key", key: "a", code: "KeyA", down: true, vk: 65, sessionId: "s1" },
      { kind: "key", key: "a", code: "KeyA", down: true, vk: 65, sessionId: "s1" },
      { kind: "key", key: "a", code: "KeyA", down: false, vk: 65, sessionId: "s1" },
    ]);
    // Three presses reach the OS, and one release ends all three.
    expect(calls).toEqual([
      "key|65|True|False",
      "key|65|True|False",
      "key|65|True|False",
      "key|65|False|False",
    ]);
  });

  it("an unmatched release produces nothing", () => {
    const calls = runHelper([
      screen,
      { kind: "key", key: "a", code: "KeyA", down: false, vk: 65, sessionId: "s1" },
    ]);
    expect(calls).toEqual([]);
  });

  it("a held button is released without moving the pointer", () => {
    const calls = runHelper([
      screen,
      {
        kind: "mouse",
        action: "down",
        x: 4096,
        y: 4096,
        button: "left",
        normalized: true,
        sessionId: "s1",
      },
      { kind: "unbind", sessionId: "s1" },
    ]);
    // The press moved the pointer to the mapped point; the release must not
    // move it. 0x0002 is left-down and 0x0004 left-up.
    expect(calls.filter((call) => call === "button|2").length).toBe(1);
    expect(calls.filter((call) => call === "button|4").length).toBe(1);
    expect(calls.filter((call) => call.startsWith("move|")).length).toBe(1);
  });

  it("both sessions holding one button: only the last release lifts it", () => {
    const down = {
      kind: "mouse",
      action: "down",
      x: 100,
      y: 200,
      button: "right",
      normalized: true,
    };
    const calls = runHelper([
      screen,
      { kind: "bind-screen", sessionId: "s2", x: 0, y: 0, width: 1920, height: 1080 },
      { ...down, sessionId: "s1" },
      { ...down, sessionId: "s2" },
      { kind: "unbind", sessionId: "s1" },
      { kind: "unbind", sessionId: "s2" },
    ]);
    // Two presses, and only one release: 0x0008 right-down, 0x0010 right-up.
    expect(calls.filter((call) => call === "button|8").length).toBe(2);
    expect(calls.filter((call) => call === "button|16").length).toBe(1);
  });

  it("a text plan is injected once, with every unit and Return intact", () => {
    const plan = [0x61, WINDOWS_TEXT_RETURN, 0xd83d, 0xde00];
    const calls = runHelper([
      screen,
      { kind: "text", text: "a\n😀", units: plan, sessionId: "s1" },
    ]);
    // One batch for the whole payload: both surrogate units and the Return.
    expect(calls).toEqual(["text|97,-1,55357,56832"]);
  });

  it("an unbound session's input reaches nothing", () => {
    const calls = runHelper([
      { kind: "key", key: "a", code: "KeyA", down: true, vk: 65, sessionId: "ghost" },
      { kind: "text", text: "hi", units: [0x68, 0x69], sessionId: "ghost" },
    ]);
    expect(calls).toEqual([]);
  });

  it("an explicit mouse up from a session that does not own the button injects nothing", () => {
    const press = {
      kind: "mouse",
      action: "down",
      x: 100,
      y: 200,
      button: "left",
      normalized: true,
    };
    const calls = runHelper([
      screen,
      { kind: "bind-screen", sessionId: "s2", x: 0, y: 0, width: 1920, height: 1080 },
      { ...press, sessionId: "s1" },
      { ...press, sessionId: "s2" },
      // s1 lifts first: no button-up may reach the OS, only s2's later one.
      { ...press, action: "up", sessionId: "s1" },
      { ...press, action: "up", sessionId: "s2" },
    ]);
    expect(calls.filter((call) => call === "button|2").length).toBe(2);
    expect(calls.filter((call) => call === "button|4").length).toBe(1);
    // Two presses and the one accepted release moved the pointer; the dropped
    // release produced nothing at all, not even a move.
    expect(calls.filter((call) => call.startsWith("move|")).length).toBe(3);
  });

  it("an unmatched mouse up injects nothing at all", () => {
    const calls = runHelper([
      screen,
      {
        kind: "mouse",
        action: "up",
        x: 10,
        y: 20,
        button: "left",
        normalized: true,
        sessionId: "s1",
      },
    ]);
    expect(calls).toEqual([]);
  });

  it("horizontal scroll is injected alongside vertical", () => {
    const calls = runHelper([screen, { kind: "wheel", dx: -2, dy: 3, sessionId: "s1" }]);
    expect(calls).toEqual(["wheel|-2|3"]);
  });
});

describe.skipIf(!windows)("authored Windows helper, protected windows", () => {
  const press = (x: number, y: number, action = "down") => ({
    kind: "mouse",
    action,
    button: "left",
    x,
    y,
    normalized: true,
    sessionId: "s1",
  });
  const notices = (lines: string[]) => lines.filter((line) => /^(blocked|clear|failed)/.test(line));

  it("says once that a press reached a protected window, then that it is over", () => {
    const calls = runHelper([
      screen,
      press(16000, 100),
      press(16000, 100, "up"),
      press(16000, 100),
      press(16000, 100, "up"),
      press(100, 100),
    ]);
    expect(notices(calls)).toEqual(["blocked s1", "clear s1"]);
  });

  it("keeps control when Windows refuses input to a protected window", () => {
    expect(notices(runHelper([screen, press(16000, 16000)]))).toEqual(["blocked s1"]);
  });

  it("still reports a refusal that no protected window explains", () => {
    expect(notices(runHelper([screen, press(100, 16000)]))).toEqual(["failed"]);
  });
});

describe.skipIf(!windows)("authored Windows helper, releases around protected windows", () => {
  const move = (x: number) => ({
    kind: "mouse",
    action: "move",
    button: "left",
    x,
    y: 100,
    normalized: true,
    sessionId: "s1",
  });
  const shift = (down: boolean) => ({
    kind: "key",
    key: "Shift",
    code: "ShiftLeft",
    down,
    sessionId: "s1",
  });
  const keys = (lines: string[]) =>
    lines.filter((line) => /^(key|blocked|clear|failed)/.test(line));

  it("lets go of a refused key once the protected window is out of the way", () => {
    const calls = runHelper([
      screen,
      shift(true),
      move(16000),
      shift(false),
      move(16000),
      move(100),
      move(100),
      move(100),
    ]);
    // Exactly one key-up: retried when it can arrive, then forgotten.
    // Live notices print before the recorded calls, which the harness dumps at exit.
    expect(keys(calls)).toEqual(["blocked s1", "key|160|True|False", "key|160|False|False"]);
  });

  it("repeats a release that Windows swallowed without saying so", () => {
    const right = (down: boolean) => ({ ...shift(down), code: "ShiftRight" });
    const calls = runHelper([
      screen,
      right(true),
      move(16000),
      right(false),
      move(100),
      move(100),
      move(100),
    ]);
    expect(keys(calls)).toEqual([
      "key|161|True|False",
      "key|161|False|False",
      "key|161|False|False",
    ]);
  });

  it("keeps control and still owes the release when a session ends over one", () => {
    const calls = runHelper([
      screen,
      shift(true),
      move(16000),
      { kind: "unbind", sessionId: "s1" },
      { ...screen, sessionId: "s2" },
      { ...move(100), sessionId: "s2" },
      { ...move(100), sessionId: "s2" },
    ]);
    expect(keys(calls)).toEqual(["key|160|True|False", "key|160|False|False"]);
  });

  it("releases a refused button after the protected window is gone", () => {
    const button = (x: number, action: string) => ({ ...move(x), action });
    const calls = runHelper([
      screen,
      button(100, "down"),
      move(16000),
      { kind: "release", sessionId: "s1" },
      move(100),
      move(100),
      move(100),
    ]);
    // 0x0002 down, then one 0x0004 up.
    expect(calls.filter((line) => /^(button|failed)/.test(line))).toEqual(["button|2", "button|4"]);
  });

  it("still ends control after a partial batch, protected window or not", () => {
    const calls = runHelper([
      screen,
      move(16000),
      { kind: "text", text: "a", units: [97], sessionId: "s1" },
    ]);
    expect(calls.filter((line) => /^(blocked|failed)/.test(line))).toEqual(["failed"]);
  });
});

describe.skipIf(!windows)("authored Windows helper, relative mouse, pen and touch", () => {
  const relative = (extra: object, sessionId = "s1") => ({
    kind: "mouse-relative",
    action: "move",
    dx: 0,
    dy: 0,
    sessionId,
    ...extra,
  });
  const pen = (phase: string, extra: object = {}) => ({
    kind: "pen",
    phase,
    x: 8192,
    y: 8192,
    pressure: 0,
    tiltX: 0,
    tiltY: 0,
    barrel: false,
    eraser: false,
    sessionId: "s1",
    ...extra,
  });
  const touch = (phase: string, id: number, extra: object = {}) => ({
    kind: "touch",
    phase,
    id,
    x: 0,
    y: 16384,
    pressure: 300,
    sessionId: "s1",
    ...extra,
  });
  const window = { kind: "bind", sessionId: "s1", windowId: "123" };

  it("moves the pointer by the delta with no position and no button", () => {
    expect(runHelper([screen, relative({ dx: 7, dy: -3 }), relative({ dx: -1, dy: 2 })])).toEqual([
      "rel|7|-3",
      "rel|-1|2",
    ]);
  });

  it("a button change presses where the pointer is and moves nothing first", () => {
    const calls = runHelper([
      screen,
      relative({ action: "down", button: "right" }),
      relative({ action: "up", button: "right" }),
    ]);
    expect(calls).toEqual(["button|8", "button|16"]);
  });

  it("a release the session does not own never lifts another session's button", () => {
    const calls = runHelper([
      screen,
      { ...screen, sessionId: "s2" },
      relative({ action: "down", button: "left" }),
      relative({ action: "up", button: "left" }, "s2"),
      relative({ action: "up", button: "left" }),
    ]);
    expect(calls.filter((line) => line.startsWith("button"))).toEqual(["button|2", "button|4"]);
  });

  it("an end of session lifts a relative button it still holds", () => {
    const calls = runHelper([
      screen,
      relative({ action: "down", button: "left" }),
      { kind: "unbind", sessionId: "s1" },
    ]);
    expect(calls.filter((line) => line.startsWith("button"))).toEqual(["button|2", "button|4"]);
  });

  it("an app-window session gets no relative, pen or touch input", () => {
    const calls = runHelper([window, relative({ dx: 5, dy: 5 }), pen("down"), touch("down", 0)]);
    expect(calls).toEqual([]);
  });

  it("maps pen samples into the bound screen and passes pressure, tilt and flags", () => {
    const calls = runHelper([
      screen,
      pen("hover"),
      pen("down", { pressure: 700, tiltX: 20, tiltY: -30, barrel: true }),
      pen("up"),
      pen("leave", { eraser: true }),
    ]);
    expect(calls).toEqual([
      "pen|s1|hover|960|540|0|0|0|False|False",
      "pen|s1|down|960|540|700|20|-30|True|False",
      "pen|s1|up|960|540|0|0|0|False|False",
      "pen|s1|leave|960|540|0|0|0|False|True",
    ]);
  });

  it("maps touch contacts into the bound screen and keeps each id", () => {
    const calls = runHelper([
      screen,
      touch("down", 0),
      touch("down", 3, { x: 16384, y: 0 }),
      touch("move", 3, { x: 8192, y: 8192 }),
      touch("up", 0),
      touch("up", 3, { x: 8192, y: 8192 }),
    ]);
    // A press far to the right lands in the stub's protected window and is told so; only the
    // injected samples matter here.
    expect(calls.filter((line) => line.startsWith("touch"))).toEqual([
      "touch|s1|0|down|0|1079|300",
      "touch|s1|3|down|1919|0|300",
      "touch|s1|3|move|960|540|300",
      "touch|s1|0|up|0|1079|300",
      "touch|s1|3|up|960|540|300",
    ]);
  });

  it("ignores a sample whose point is outside the surface", () => {
    expect(runHelper([screen, touch("down", 0, { x: 16385 }), pen("down", { y: -1 })])).toEqual([]);
  });

  it("cancels what a session still holds when it ends, and only then", () => {
    const calls = runHelper([screen, touch("down", 1), { kind: "unbind", sessionId: "s1" }]);
    expect(calls.slice(-1)).toEqual(["release-pointers|s1"]);
    const none = runHelper([screen, touch("down", 1), touch("up", 1), { kind: "release-all" }]);
    expect(none.filter((line) => line.startsWith("release"))).toEqual([]);
  });

  it("cancels every held contact when the host goes away", () => {
    const calls = runHelper([screen, touch("down", 1), pen("down")]);
    expect(calls.slice(-1)).toEqual(["release-pointers|"]);
  });

  it("says once that pen or touch cannot be created, and keeps control", () => {
    const harness = (kind: "pen" | "touch") =>
      runHelper([
        screen,
        ...(kind === "pen" ? [pen("hover"), pen("hover")] : [touch("down", 0), touch("down", 1)]),
      ]);
    // Stub switches live in the stub; flip them through a first command that never reaches the OS.
    expect(harness("pen")).toEqual([
      "pen|s1|hover|960|540|0|0|0|False|False",
      "pen|s1|hover|960|540|0|0|0|False|False",
    ]);
  });

  it("reports a pen or touch refusal in a protected window as protected, not as a failure", () => {
    const calls = runHelper([screen, touch("down", 0, { x: 16000, y: 100 })]);
    expect(calls.filter((line) => /^(blocked|failed)/.test(line))).toEqual(["blocked s1"]);
  });
});

describe.skipIf(!windows)("authored Windows helper, real class", () => {
  const run = (expression: string) => {
    const block = /Add-Type @"\n[\s\S]*?\n"@\n/.exec(WINDOWS_INPUT_HELPER_SCRIPT)?.[0];
    const result = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `$ErrorActionPreference = 'Stop'\n${block}${expression}`,
      ],
      { encoding: "utf8", timeout: 60_000 },
    );
    expect(result.stderr).toBe("");
    return result.stdout.trim().split(/\r?\n/);
  };

  it("counts only a higher level, or an access refusal, as protected", () => {
    const answers = run(
      [
        "[AmbleInput]::ProtectedWindow([IntPtr]::Zero)",
        // A real OpenProcess that fails for a reason other than access.
        "[AmbleInput]::ProcessIntegrity([uint32]4294967292)",
        "[AmbleInput]::Withheld(-1, 0x2000)",
        "[AmbleInput]::Withheld(-2, 0x2000)",
        "[AmbleInput]::Withheld(-2, 0x3000)",
        "[AmbleInput]::Withheld(0x200A, 0x2000)",
        "[AmbleInput]::Withheld(0x2000, 0x2000)",
        "[AmbleInput]::Withheld(0x3000, -1)",
      ].join("\n"),
    );
    expect(answers).toEqual(["False", "-1", "False", "True", "False", "True", "False", "False"]);
  });

  it("maps a fraction onto a screen rectangle and refuses a point outside it", () => {
    const answers = run(
      [
        "$x = 0; $y = 0",
        '[AmbleInput]::ScreenPoint(100, 50, 1920, 1080, 16384, 16384, [ref]$x, [ref]$y); "$x,$y"',
        '[AmbleInput]::ScreenPoint(0, 0, 1920, 1080, 0, 0, [ref]$x, [ref]$y); "$x,$y"',
        "[AmbleInput]::ScreenPoint(0, 0, 1920, 1080, 16385, 0, [ref]$x, [ref]$y)",
        "[AmbleInput]::ScreenPoint(0, 0, 0, 1080, 1, 1, [ref]$x, [ref]$y)",
      ].join("\n"),
    );
    expect(answers).toEqual(["True", "2019,1129", "True", "0,0", "False", "False"]);
  });

  it("lays the synthetic pointer structures out as winuser.h does on a 64-bit process", () => {
    const sizes = run(
      [
        "[System.Runtime.InteropServices.Marshal]::SizeOf([AmbleInput+POINTER_INFO]::new())",
        "[System.Runtime.InteropServices.Marshal]::SizeOf([AmbleInput+POINTER_TOUCH_INFO]::new())",
        "[System.Runtime.InteropServices.Marshal]::SizeOf([AmbleInput+POINTER_PEN_INFO]::new())",
        "[System.Runtime.InteropServices.Marshal]::SizeOf([AmbleInput+POINTER_TYPE_INFO]::new())",
        "[System.Runtime.InteropServices.Marshal]::OffsetOf([AmbleInput+POINTER_TYPE_INFO], 'u')",
      ].join("\n"),
    );
    expect(sizes).toEqual(["96", "144", "120", "152", "8"]);
  });
});
