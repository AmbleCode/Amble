import { spawn } from "node:child_process";
import {
  normalizeStreamText,
  type StreamInputEvent,
  type StreamInputNotice,
  type StreamInputOutcome,
} from "@getpaseo/protocol/remote-desktop";
import type { CaptureInputSink } from "./capture-window.js";
import { applyHostInputPolicy, BindingGenerations, InputOwnership } from "./input-ownership.js";

/** Thrown when committed text fails the wire contract, so nothing is inserted. */
export class TextInputRejected extends Error {
  constructor() {
    super("STREAM_INPUT_DENIED");
    this.name = "TextInputRejected";
  }
}

/**
 * Windows-first input injection behind `CaptureInputSink` (owner-approved
 * 2026-09-20). A single long-lived PowerShell helper compiles the SendInput
 * P/Invoke once and reads one JSON command per line from stdin, so injection
 * costs a pipe write instead of a process start. It is deliberately isolated
 * behind the input sink so capture, transport and authority remain independent.
 *
 * Pointer events arrive in one of two spaces:
 * - absolute screen pixels (the original behavior), or
 * - normalized 0..16384 fractions of the captured surface, which the helper
 *   maps into the bound window's client rectangle.
 *
 * The normalized path is bound per session through `startSession`, which the
 * capture pipeline calls with the exact Electron window source HWND. Without a binding the
 * sink denies normalized pointer input instead of injecting at a guessed
 * location. Input is only reachable through a control-grant session; the
 * engine denies view sessions before this sink is consulted.
 */

export type WindowsInputCommand =
  | { kind: "key"; key: string; code?: string; down: boolean; vk?: number; sessionId?: string }
  | {
      kind: "mouse";
      action: "move" | "down" | "up";
      x: number;
      y: number;
      button?: string;
      normalized?: boolean;
      sessionId?: string;
    }
  | { kind: "wheel"; dx: number; dy: number; sessionId?: string }
  | { kind: "text"; text: string; units: number[]; sessionId?: string }
  | { kind: "bind"; sessionId: string; windowId: string }
  | { kind: "bind-screen"; sessionId: string; x: number; y: number; width: number; height: number }
  | { kind: "unbind"; sessionId: string }
  | { kind: "release"; sessionId: string }
  | { kind: "release-all" }
  /** Read-only: report the input desktop and foreground integrity again. */
  | { kind: "probe" };

/** A physical virtual key plus whether SendInput needs the extended-key flag. */
export interface WindowsPhysicalKey {
  vk: number;
  extended: boolean;
}

/**
 * `KeyboardEvent.code` -> Windows virtual key. COMPAT(keyCode): a host that
 * receives no code keeps the key-name path; a code it cannot place is ignored
 * rather than guessed at, so an unknown code can never send a wrong key.
 *
 * Left and right modifiers get their own virtual keys because Windows reports
 * them separately, which is what makes a two-handed Ctrl+Shift press work.
 */
export const WINDOWS_PHYSICAL_KEYS: Record<string, WindowsPhysicalKey> = {
  ...Object.fromEntries(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
      .split("")
      .map((letter) => [`Key${letter}`, { vk: letter.charCodeAt(0), extended: false }]),
  ),
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [
      `Digit${index}`,
      { vk: 0x30 + index, extended: false },
    ]),
  ),
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [
      `Numpad${index}`,
      { vk: 0x60 + index, extended: false },
    ]),
  ),
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, index) => [
      `F${index + 1}`,
      { vk: 0x70 + index, extended: false },
    ]),
  ),
  ...Object.fromEntries(
    [
      ["Space", 0x20],
      ["Enter", 0x0d],
      ["Tab", 0x09],
      ["Escape", 0x1b],
      ["Backspace", 0x08],
      ["CapsLock", 0x14],
      ["NumLock", 0x90],
      ["ScrollLock", 0x91],
      ["Pause", 0x13],
      ["PrintScreen", 0x2c],
      ["NumpadAdd", 0x6b],
      ["NumpadSubtract", 0x6d],
      ["NumpadMultiply", 0x6a],
      ["NumpadDecimal", 0x6e],
      ["IntlBackslash", 0xe2],
      ["IntlRo", 0x73],
      ["IntlYen", 0x5d],
      ["Convert", 0x1c],
      ["NonConvert", 0x1d],
    ].map(([name, vk]) => [name as string, { vk: vk as number, extended: false }]),
  ),
  ...Object.fromEntries(
    [
      ["ArrowUp", 0x26],
      ["ArrowDown", 0x28],
      ["ArrowLeft", 0x25],
      ["ArrowRight", 0x27],
      ["Home", 0x24],
      ["End", 0x23],
      ["PageUp", 0x21],
      ["PageDown", 0x22],
      ["Insert", 0x2d],
      ["Delete", 0x2e],
      ["NumpadDivide", 0x6f],
      ["NumpadEnter", 0x0d],
    ].map(([name, vk]) => [name as string, { vk: vk as number, extended: true }]),
  ),
  ShiftLeft: { vk: 0xa0, extended: false },
  ShiftRight: { vk: 0xa1, extended: false },
  ControlLeft: { vk: 0xa2, extended: false },
  ControlRight: { vk: 0xa3, extended: true },
  AltLeft: { vk: 0xa4, extended: false },
  AltRight: { vk: 0xa5, extended: true },
  MetaLeft: { vk: 0x5b, extended: false },
  MetaRight: { vk: 0x5c, extended: true },
  ContextMenu: { vk: 0x5d, extended: true },
  OSLeft: { vk: 0x5b, extended: false },
  OSRight: { vk: 0x5c, extended: true },
};

/** The named keys a key-name-only peer can still ask for. */
const NAMED_KEYS: Record<string, number> = {
  Enter: 0x0d,
  Tab: 0x09,
  Escape: 0x1b,
  Backspace: 0x08,
  Delete: 0x2e,
  Space: 0x20,
  ArrowUp: 0x26,
  ArrowDown: 0x28,
  ArrowLeft: 0x25,
  ArrowRight: 0x27,
  Shift: 0x10,
  Control: 0x11,
  Alt: 0x12,
  Meta: 0x5b,
  Home: 0x24,
  End: 0x23,
  PageUp: 0x21,
  PageDown: 0x22,
  Insert: 0x2d,
  CapsLock: 0x14,
  NumLock: 0x90,
  ScrollLock: 0x91,
  Pause: 0x13,
  PrintScreen: 0x2c,
  ContextMenu: 0x5d,
  NumpadAdd: 0x6b,
  NumpadSubtract: 0x6d,
  NumpadMultiply: 0x6a,
  NumpadDecimal: 0x6e,
  NumpadDivide: 0x6f,
  " ": 0x20,
  ...Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`F${index + 1}`, 0x70 + index])),
};

export function windowsPhysicalKey(code: string | undefined): WindowsPhysicalKey | null {
  if (!code) return null;
  return WINDOWS_PHYSICAL_KEYS[code] ?? null;
}

/**
 * The one OS key a wire event resolves to, for ownership refcounts. A legacy
 * `key: "a"` and a current `key: "a", code: "KeyA"` are the same key here, and
 * both must share one held entry: if they did not, one session's release would
 * leave the other's key down on the target.
 */
export function canonicalWindowsKey(event: { key: string; code?: string }): string {
  const physical = windowsPhysicalKey(event.code);
  if (physical) return `vk:${physical.vk}`;
  const named = NAMED_KEYS[event.key];
  if (named !== undefined) return `vk:${named}`;
  if (/^[a-z0-9]$/i.test(event.key)) return `vk:${event.key.toUpperCase().charCodeAt(0)}`;
  if (event.key.length === 1) return `unicode:${event.key.toLowerCase()}`;
  return `name:${event.key}`;
}

/**
 * How long a closing helper is given to drain its release and EOF handler before
 * it is killed. A killed helper cannot lift a held key, so the grace window is
 * what makes close release anything rather than abandoning it.
 */
export const INPUT_SHUTDOWN_GRACE_MS = 250;

/** How often a paused sink asks the helper whether the desktop is usable again. */
export const WINDOWS_INPUT_NOTICE_PROBE_MS = 500;

/** Plan entry that means "press and release Return" rather than a code unit. */
export const WINDOWS_TEXT_RETURN = -1;

/**
 * Splits validated text into the UTF-16 units the helper injects, with -1
 * marking each newline. The helper holds no string logic at all: it builds one
 * bounded INPUT array from this plan, so an astral character arrives as both of
 * its surrogate units and a newline is exactly one Return with nothing trailing
 * it. Planning here is what makes those two rules testable without an OS.
 */
export function windowsTextPlan(text: string): number[] {
  const plan: number[] = [];
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit === 0x0a) {
      plan.push(WINDOWS_TEXT_RETURN);
      continue;
    }
    plan.push(unit);
  }
  return plan;
}

/** Pure mapping from the wire event to the helper's line protocol. */
export function toWindowsInputCommand(
  event: StreamInputEvent,
  options?: { sessionId?: string },
): WindowsInputCommand {
  // Committed text bypasses the physical ASCII table entirely: it is characters,
  // not key state, so nothing here is held or released later.
  if (event.kind === "text") {
    const text = normalizeStreamText(event.text);
    if (text === null) throw new TextInputRejected();
    return {
      kind: "text",
      text,
      units: windowsTextPlan(text),
      ...(options?.sessionId ? { sessionId: options.sessionId } : {}),
    };
  }
  if (event.kind === "key") {
    // A placed physical code wins: it is layout- and modifier-independent and
    // distinguishes left from right. Otherwise the original name mapping runs.
    const physical = windowsPhysicalKey(event.code);
    let vk: number | undefined;
    if (physical) vk = physical.vk;
    else if (/^[a-z0-9]$/i.test(event.key)) vk = event.key.toUpperCase().charCodeAt(0);
    return {
      kind: "key",
      key: event.key,
      ...(event.code !== undefined ? { code: event.code } : {}),
      down: event.down !== false,
      ...(vk !== undefined ? { vk } : {}),
      ...(options?.sessionId ? { sessionId: options.sessionId } : {}),
    };
  }
  if (event.kind === "scroll") {
    return {
      kind: "wheel",
      dx: event.dx,
      dy: event.dy,
      ...(options?.sessionId ? { sessionId: options.sessionId } : {}),
    };
  }
  if (event.kind === "pointer") return toPointerCommand(event, options);
  throw new TextInputRejected();
}

function toPointerCommand(
  event: StreamInputEvent & { kind: "pointer" },
  options?: { sessionId?: string },
): WindowsInputCommand {
  const action = pointerAction(event);
  const button = event.down === undefined ? undefined : (event.button ?? "left");
  if (event.space === "normalized") {
    return {
      kind: "mouse",
      action,
      x: event.x,
      y: event.y,
      ...(button !== undefined ? { button } : {}),
      normalized: true,
      ...(options?.sessionId !== undefined ? { sessionId: options.sessionId } : {}),
    };
  }
  return {
    kind: "mouse",
    action,
    x: event.x,
    y: event.y,
    ...(button !== undefined ? { button } : {}),
  };
}

function pointerAction(event: StreamInputEvent & { kind: "pointer" }): "move" | "down" | "up" {
  if (event.down === true) return "down";
  if (event.down === false) return "up";
  return "move";
}

export const WINDOWS_INPUT_HELPER_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class AmbleInput {
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public int mouseData; public int dwFlags; public int time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort vk; public ushort scan; public int flags; public int time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public int type; public INPUTUNION u; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);
  [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll", SetLastError = true)] public static extern bool CloseDesktop(IntPtr desktop);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, uint processId);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr handle);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool GetTokenInformation(IntPtr token, int kind, out int value, int length, out int needed);
  /**
   * Zero when SendInput has accepted at least one event. The count is all
   * Windows reports: UIPI drops input into a higher-integrity window without an
   * error, so a successful count does not prove the event reached that window.
   */
  static void Send1(INPUT input) {
    if (SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT))) != 1) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
  }
  /** One batch, one call, no retry: a partial write is an error, never a silent gap. */
  static void SendAll(INPUT[] inputs) {
    if (inputs.Length == 0 || inputs.Length > 2048) throw new ArgumentException("input batch out of bounds");
    if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))) != (uint)inputs.Length) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
  }
  /**
   * The desktop the host is actually taking input on, and whether the
   * foreground window is elevated. Returns 0 for the ordinary desktop with a
   * normal-integrity foreground, 1 when the input desktop cannot be opened
   * (the UAC secure desktop), and 2 when the foreground process runs with an
   * elevated token. Read-only: it changes no desktop and sends no input.
   */
  public static int Probe() {
    const uint DESKTOP_READOBJECTS = 0x0001;
    const uint DESKTOP_SWITCHDESKTOP = 0x0100;
    const int TokenElevation = 20;
    var desktop = OpenInputDesktop(0, false, DESKTOP_READOBJECTS | DESKTOP_SWITCHDESKTOP);
    if (desktop == IntPtr.Zero) return 1;
    CloseDesktop(desktop);
    var hwnd = GetForegroundWindow();
    if (hwnd == IntPtr.Zero) return 0;
    uint processId;
    GetWindowThreadProcessId(hwnd, out processId);
    if (processId == 0) return 0;
    // PROCESS_QUERY_LIMITED_INFORMATION is the one access a medium process can
    // usually hold on a higher-integrity same-user process. A refusal is itself
    // the elevated case, so only "access denied" is classified.
    var process = OpenProcess(0x1000, false, processId);
    if (process == IntPtr.Zero) return Marshal.GetLastWin32Error() == 5 ? 2 : 0;
    try {
      IntPtr token;
      if (!OpenProcessToken(process, 0x0008, out token))
        return Marshal.GetLastWin32Error() == 5 ? 2 : 0;
      try {
        int elevated;
        int needed;
        if (GetTokenInformation(token, TokenElevation, out elevated, 4, out needed) && elevated != 0) return 2;
      } finally {
        CloseHandle(token);
      }
    } finally {
      CloseHandle(process);
    }
    return 0;
  }
  public static void Key(int vk, bool down, bool extended) {
    var input = new INPUT { type = 1 };
    input.u.ki = new KEYBDINPUT { vk = (ushort)vk, flags = (extended ? 1 : 0) | (down ? 0 : 2) };
    Send1(input);
  }
  /**
   * Types bounded text in one batch. Each plan entry is either a UTF-16 code
   * unit (0..0xffff, emitted as a matched key-down/key-up pair so the target
   * sees one whole character, including both halves of an astral one) or -1 for
   * a real Return. The scan field is a WORD, so a unit travels as unsigned
   * bits: a signed short throws for Hangul (U+D55C) and every surrogate. No
   * modifier is held, so text never composes with a chord the viewer holds.
   */
  public static void Text(int[] plan) {
    var inputs = new System.Collections.Generic.List<INPUT>(plan.Length * 2);
    foreach (int unit in plan) {
      var down = new INPUT { type = 1 };
      var up = new INPUT { type = 1 };
      if (unit < 0) {
        down.u.ki = new KEYBDINPUT { vk = 0x0d, flags = 0 };
        up.u.ki = new KEYBDINPUT { vk = 0x0d, flags = 2 };
      } else {
        down.u.ki = new KEYBDINPUT { vk = 0, scan = unchecked((ushort)unit), flags = 4 };
        up.u.ki = new KEYBDINPUT { vk = 0, scan = unchecked((ushort)unit), flags = 6 };
      }
      inputs.Add(down);
      inputs.Add(up);
    }
    SendAll(inputs.ToArray());
  }
  /** Moves the pointer. */
  public static void MouseMove(int x, int y) { SetCursorPos(x, y); }
  /** Sends one button event without moving the pointer. */
  public static void MouseButton(int flags) {
    var input = new INPUT { type = 0 };
    input.u.mi = new MOUSEINPUT { dx = 0, dy = 0, dwFlags = flags };
    Send1(input);
  }
  public static void Mouse(int flags, int x, int y) {
    SetCursorPos(x, y);
    if (flags == 0x0001) return;
    MouseButton(flags);
  }
  /** Horizontal and vertical wheel travel arrive as separate MOUSEINPUT events. */
  public static void Wheel(int dx, int dy) {
    if (dy != 0) {
      var vertical = new INPUT { type = 0 };
      vertical.u.mi = new MOUSEINPUT { mouseData = dy * 120, dwFlags = 0x0800 };
      Send1(vertical);
    }
    if (dx != 0) {
      var horizontal = new INPUT { type = 0 };
      horizontal.u.mi = new MOUSEINPUT { mouseData = -dx * 120, dwFlags = 0x01000 };
      Send1(horizontal);
    }
  }
  /** Maps 0..16384 fractions into the named window's client rectangle. */
  public static bool NormalizedMouse(int flags, string windowId, int x, int y) {
    long id;
    if (!Int64.TryParse(windowId, out id) || id == 0) return false;
    var hwnd = new IntPtr(id);
    if (!IsWindow(hwnd)) return false;
    SetForegroundWindow(hwnd);
    if (GetForegroundWindow() != hwnd) return false;
    RECT rect;
    if (!GetClientRect(hwnd, out rect)) return false;
    var origin = new POINT { X = 0, Y = 0 };
    if (!ClientToScreen(hwnd, ref origin)) return false;
    int width = rect.Right - rect.Left;
    int height = rect.Bottom - rect.Top;
    if (width <= 0 || height <= 0) return false;
    int px = origin.X + (int)Math.Round((double)x * (width - 1) / 16384.0);
    int py = origin.Y + (int)Math.Round((double)y * (height - 1) / 16384.0);
    Mouse(flags, px, py);
    return true;
  }
  public static bool AppFocused(string windowId) {
    long id;
    if (!Int64.TryParse(windowId, out id) || id == 0) return false;
    var hwnd = new IntPtr(id);
    return IsWindow(hwnd) && GetForegroundWindow() == hwnd;
  }
  public static bool ScreenMouse(int flags, int left, int top, int width, int height, int x, int y) {
    if (width <= 0 || height <= 0 || x < 0 || x > 16384 || y < 0 || y > 16384) return false;
    int px = left + (int)Math.Round((double)x * (width - 1) / 16384.0);
    int py = top + (int)Math.Round((double)y * (height - 1) / 16384.0);
    Mouse(flags, px, py);
    return true;
  }
}
"@
$script:targets = @{}
# Held keys and buttons per session, so an unbind or EOF releases only what that
# OS key state is global, so ownership is tracked per native key and every
# release is a refcount decision: a key goes up only when its last owner lets
# go. Keys are keyed by "vk|extended" and never by session, so two sessions
# pressing the same key share one entry and one of them letting go cannot lift
# the other's press.
$script:keys = @{}
$script:buttons = @{}
# Last point each session drove the pointer to, so a release lifts the remote
# button where the pointer actually is instead of jumping to the origin.
$script:points = @{}
# Only a change is written, so ordinary input produces no extra stdout.
$script:lastState = -1
$script:lastProbe = 0
function Emit-State([int]$state) {
  if ($state -eq $script:lastState) { return }
  $script:lastState = $state
  try { [Console]::Out.WriteLine("state:$state") } catch { }
}
function Probe-State {
  try { $state = [AmbleInput]::Probe(); Emit-State $state; return $state } catch { return -1 }
}
# A silent UIPI drop costs a probe on button/text input, not on every pointer
# move. Commands the user can feel (keys, clicks, wheel) are checked promptly.
function Probe-Throttled {
  $now = [Environment]::TickCount
  if (($now - $script:lastProbe) -lt 250) { return }
  $script:lastProbe = $now
  Probe-State | Out-Null
}
function Button-Flags($button, $action) {
  if ($action -eq 'move') { return 0x0001 }
  if ($button -eq 'right') { if ($action -eq 'down') { return 0x0008 } else { return 0x0010 } }
  if ($button -eq 'middle') { if ($action -eq 'down') { return 0x0020 } else { return 0x0040 } }
  if ($action -eq 'down') { return 0x0002 } else { return 0x0004 }
}
function Key-Held($id, $vk, $extended) {
  $k = "$vk|$extended"
  [AmbleInput]::Key($vk, $true, $extended)
  if (-not $script:keys.ContainsKey($k)) { $script:keys[$k] = @() }
  # A repeat from a session that already owns the key must not add a second
  # owner, or one release would be counted against two.
  if ($script:keys[$k] -notcontains [string]$id) { $script:keys[$k] += [string]$id }
}
function Key-Released($id, $vk, $extended) {
  $k = "$vk|$extended"
  if (-not $script:keys.ContainsKey($k)) { return }
  if ($script:keys[$k] -notcontains [string]$id) { return }
  $script:keys[$k] = @($script:keys[$k] | Where-Object { $_ -ne [string]$id })
  if ($script:keys[$k].Count -eq 0) {
    $script:keys.Remove($k)
    [AmbleInput]::Key($vk, $false, $extended)
  }
}
function Release-Owned($id) {
  foreach ($k in @($script:keys.Keys)) {
    if ($script:keys[$k] -notcontains [string]$id) { continue }
    # The departing owner is always removed, even when others remain; a stale
    # owner left behind would make a later release send no key-up at all.
    $script:keys[$k] = @($script:keys[$k] | Where-Object { $_ -ne [string]$id })
    if ($script:keys[$k].Count -gt 0) { continue }
    $script:keys.Remove($k)
    $parts = $k.Split('|')
    [AmbleInput]::Key([int]$parts[0], $false, $parts[1] -eq '1')
  }
  foreach ($b in @($script:buttons.Keys)) {
    if ($script:buttons[$b] -notcontains [string]$id) { continue }
    $script:buttons[$b] = @($script:buttons[$b] | Where-Object { $_ -ne [string]$id })
    if ($script:buttons[$b].Count -gt 0) { continue }
    $script:buttons.Remove($b)
    # No SetCursorPos here: releasing must not move the pointer.
    [AmbleInput]::MouseButton((Button-Flags $b 'up'))
  }
}
function Release-All {
  foreach ($k in @($script:keys.Keys)) {
    $parts = $k.Split('|')
    [AmbleInput]::Key([int]$parts[0], $false, $parts[1] -eq '1')
  }
  $script:keys.Clear()
  foreach ($b in $script:buttons.Keys) { [AmbleInput]::MouseButton((Button-Flags $b 'up')) }
  $script:buttons.Clear()
  $script:points.Clear()
}
while ($true) {
  $line = [Console]::In.ReadLine()
  # EOF is the host going away. Anything still held must be let go.
  if ($null -eq $line) { try { Release-All } catch { }; break }
  try {
    $command = $line | ConvertFrom-Json
    $injected = $false
    $target = if ($command.sessionId) { $script:targets[[string]$command.sessionId] } else { $null }
    # Input needs a live binding, and an app window needs to be the foreground
    # window. An unbound or retired session reaches nothing, which is the same
    # rule the macOS helper applies.
    $appInputAllowed = if ($null -eq $target) { $false }
      elseif ($target -is [string]) { [AmbleInput]::AppFocused([string]$target) }
      else { $true }
    if ($command.kind -eq 'key') {
      if (-not $appInputAllowed) { continue }
      $injected = $true
      if ($command.code -and $script:codes.ContainsKey([string]$command.code)) {
        $physical = $script:codes[[string]$command.code]
        if ($command.down -ne $false) { Key-Held $command.sessionId $physical[0] $physical[1] }
        else { Key-Released $command.sessionId $physical[0] $physical[1] }
      } elseif ($script:named.ContainsKey([string]$command.key)) {
        if ($command.down -ne $false) { Key-Held $command.sessionId $script:named[[string]$command.key] 0 }
        else { Key-Released $command.sessionId $script:named[[string]$command.key] 0 }
      } elseif ($command.vk -ge 48 -and $command.vk -le 90 -and
                (($command.vk -le 57) -or ($command.vk -ge 65))) {
        # Games poll virtual-key state; Unicode injection produces text but no held key.
        if ($command.down -ne $false) { Key-Held $command.sessionId $command.vk 0 }
        else { Key-Released $command.sessionId $command.vk 0 }
      } elseif ([string]$command.key -and ([string]$command.key).Length -eq 1) {
        [AmbleInput]::Text([int[]]@([int][char]([string]$command.key)))
      }
    } elseif ($command.kind -eq 'text') {
      if (-not $appInputAllowed) { continue }
      # One bounded batch for the whole payload; the plan arrives already split
      # into UTF-16 units, with -1 marking a Return.
      $units = @()
      foreach ($unit in @($command.units)) { $units += [int]$unit }
      if ($units.Count -gt 0) { $injected = $true; [AmbleInput]::Text([int[]]$units) }
    } elseif ($command.kind -eq 'wheel') {
      if (-not $appInputAllowed) { continue }
      $injected = $true
      [AmbleInput]::Wheel([int]$command.dx, [int]$command.dy)
    } elseif ($command.kind -eq 'probe') {
      Probe-State | Out-Null
    } elseif ($command.kind -eq 'bind') {
      $script:targets[[string]$command.sessionId] = [string]$command.windowId
    } elseif ($command.kind -eq 'bind-screen') {
      $script:targets[[string]$command.sessionId] = @([int]$command.x, [int]$command.y, [int]$command.width, [int]$command.height)
    } elseif ($command.kind -eq 'release') {
      Release-Owned ([string]$command.sessionId)
    } elseif ($command.kind -eq 'release-all') {
      Release-All
    } elseif ($command.kind -eq 'unbind') {
      Release-Owned ([string]$command.sessionId)
      $script:targets.Remove([string]$command.sessionId) | Out-Null
    } elseif ($command.kind -eq 'mouse') {
      $button = [string]$command.button
      $action = [string]$command.action
      $id = [string]$command.sessionId
      $flags = Button-Flags $button $action
      $script:points[$id] = @([int]$command.x, [int]$command.y)
      # Ownership is settled before anything is injected: a release this session
      # does not own must not lift a button another session still holds.
      if ($action -eq 'down') {
        if (-not $script:buttons.ContainsKey($button)) { $script:buttons[$button] = @() }
        if ($script:buttons[$button] -notcontains $id) { $script:buttons[$button] += $id }
      } elseif ($action -eq 'up') {
        $owners = if ($script:buttons.ContainsKey($button)) { $script:buttons[$button] } else { @() }
        if ($owners -notcontains $id) { continue }
        if ($owners.Count -gt 1) {
          $script:buttons[$button] = @($owners | Where-Object { $_ -ne $id })
          continue
        }
        $script:buttons.Remove($button)
      }
      if ($command.normalized) {
        if ($target -is [array]) {
          if ($action -ne 'move') { $injected = $true }
          [AmbleInput]::ScreenMouse($flags, $target[0], $target[1], $target[2], $target[3], [int]$command.x, [int]$command.y) | Out-Null
        } elseif ($null -ne $target) {
          if ($action -ne 'move') { $injected = $true }
          [AmbleInput]::NormalizedMouse($flags, [string]$target, [int]$command.x, [int]$command.y) | Out-Null
        }
      } else {
        if ($target -is [string]) { continue }
        if ($action -ne 'move') { $injected = $true }
        [AmbleInput]::Mouse($flags, [int]$command.x, [int]$command.y)
      }
    }
    # A successful SendInput does not prove UIPI delivered the event. Probe
    # after input the person can feel, so an elevated foreground is reported
    # instead of being silently inert.
    if ($injected) { Probe-Throttled }
  } catch {
    # A refused or partial SendInput is reported once, then the desktop is
    # probed so the host can explain the secure desktop instead of freezing.
    # Nothing is retried here and the helper stays alive.
    try { [Console]::Out.WriteLine('failed') } catch { }
    Probe-State | Out-Null
  }
}
`;

/** The only part of the helper process the sink uses. */
export interface WindowsInputHelper {
  stdin: { write(chunk: string): unknown; end?(): unknown };
  /** The helper reports a refused or partial injection on stdout. */
  stdout?: { on(event: "data", listener: (chunk: unknown) => void): unknown };
  on?(event: "error" | "exit", listener: () => void): unknown;
  kill?(): unknown;
}

export interface WindowsInputSinkOptions {
  platform?: NodeJS.Platform;
  spawnHelper?: () => WindowsInputHelper;
}

function spawnWindowsHelper(): WindowsInputHelper {
  const named = Object.entries(NAMED_KEYS)
    .map(([key, code]) => `'${key}'=${code}`)
    .join(";");
  // Physical codes travel as @{vk;extended} pairs; PowerShell hashtable literals
  // need every entry quoted, because a bare key would be read as an expression.
  const codes = Object.entries(WINDOWS_PHYSICAL_KEYS)
    .map(([code, { vk, extended }]) => `'${code}'=@(${vk},${extended ? "1" : "0"})`)
    .join(";");
  return spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$script:named=@{${named}}\n$script:codes=@{${codes}}\n${WINDOWS_INPUT_HELPER_SCRIPT}`,
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  );
}

/** Denies explicitly when the helper is unavailable; never silently accepts. */
export function createWindowsInputSink(options?: WindowsInputSinkOptions): CaptureInputSink {
  const platform = options?.platform ?? process.platform;
  const spawnHelper = options?.spawnHelper ?? spawnWindowsHelper;
  let helper: WindowsInputHelper | null = null;
  const bound = new Set<string>();
  const screenSessions = new Set<string>();
  const unavailable = new Map<string, () => void>();
  // Concurrent sessions share one global OS keyboard and mouse: this ledger is
  // what keeps one session's release from lifting another's held key or button.
  const ownership = new InputOwnership();
  // Binds are fenced by generation: an older pending start cannot overwrite a
  // newer target or recreate a session that already ended.
  const generations = new BindingGenerations();
  const noticeSinks = new Map<string, (notice: StreamInputNotice | null) => void>();
  /**
   * The current desktop-wide input notice, or null when input is being
   * accepted. It is shared by every bound session because the input desktop and
   * foreground window are global OS state.
   */
  let desktopNotice: StreamInputNotice | null = null;
  let probeTimer: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  const stopProbe = () => {
    if (probeTimer !== undefined) {
      clearInterval(probeTimer);
      probeTimer = undefined;
    }
  };
  const startProbe = () => {
    if (probeTimer !== undefined || closed) return;
    // While paused, ask the helper to re-check the desktop. A return to the
    // ordinary desktop resumes input without rebinding or reopening anything.
    probeTimer = setInterval(() => {
      if (closed || desktopNotice === null) {
        stopProbe();
        return;
      }
      teardown({ kind: "probe" });
    }, WINDOWS_INPUT_NOTICE_PROBE_MS);
    probeTimer.unref?.();
  };
  /** A partial or refused injection leaves held input unknown; release it once. */
  let releasedForNotice = false;
  const releaseForNotice = () => {
    if (releasedForNotice) return;
    releasedForNotice = true;
    teardown({ kind: "release-all" });
    ownership.reset();
  };
  /** Registers a session's pause/resume listener and replays the live state. */
  const bindNotice = (
    sessionId: string,
    notify: ((notice: StreamInputNotice | null) => void) | undefined,
  ) => {
    if (!notify) return;
    noticeSinks.set(sessionId, notify);
    if (desktopNotice !== null) notify(desktopNotice);
  };
  const setNotice = (next: StreamInputNotice | null) => {
    if (desktopNotice === next) {
      // A refused event on the ordinary desktop must not leave the next real
      // notice thinking it already released held input.
      if (next === null) releasedForNotice = false;
      return;
    }
    desktopNotice = next;
    if (next !== null) {
      // Pause, never retire: the binding and the helper stay for the return.
      releaseForNotice();
      startProbe();
    } else {
      releasedForNotice = false;
      stopProbe();
    }
    for (const notify of noticeSinks.values()) notify(next);
  };
  const helperEnded = () => {
    helper = null;
    bound.clear();
    screenSessions.clear();
    ownership.reset();
    desktopNotice = null;
    releasedForNotice = false;
    stopProbe();
    for (const notify of unavailable.values()) notify();
    unavailable.clear();
  };
  /** Queues a teardown command on the live helper, never spawning a new one. */
  const teardown = (command: WindowsInputCommand): boolean => {
    try {
      if (!helper) return false;
      helper.stdin.write(`${JSON.stringify(command)}\n`);
      return true;
    } catch {
      return false;
    }
  };
  const write = (command: WindowsInputCommand): boolean => {
    if (closed) return false;
    try {
      if (!helper) {
        const child = spawnHelper();
        helper = child;
        let pendingOutput = "";
        const childEnded = () => {
          if (helper === child) helperEnded();
        };
        child.stdout?.on("data", (chunk) => {
          if (helper !== child) return;
          pendingOutput += String(chunk);
          if (pendingOutput.length > 1024) {
            // The helper is not speaking its bounded line protocol; a stale or
            // corrupted helper is retired rather than trusted.
            pendingOutput = "";
            helperEnded();
            return;
          }
          let newline = pendingOutput.indexOf("\n");
          while (newline >= 0) {
            const line = pendingOutput.slice(0, newline).trim();
            pendingOutput = pendingOutput.slice(newline + 1);
            if (line === "failed") releaseForNotice();
            else if (line === "state:0") setNotice(null);
            else if (line === "state:1") setNotice("secure-desktop");
            else if (line === "state:2") setNotice("administrator-window");
            newline = pendingOutput.indexOf("\n");
          }
        });
        child.on?.("error", childEnded);
        child.on?.("exit", childEnded);
      }
      helper.stdin.write(`${JSON.stringify(command)}\n`);
      return true;
    } catch {
      helperEnded();
      return false;
    }
  };
  return {
    startSession: (sessionId, target) => {
      if (platform !== "win32") return false;
      // Fence this attempt before writing: a newer start or an endSession for
      // the same session retires the generation, and this bind is then dropped
      // rather than resurrecting a retired binding.
      const generation = generations.start(sessionId);
      const superseded = () => !generations.isCurrent(sessionId, generation);
      // A rebind for a session that is already bound keeps its input state:
      // the binding is refreshed and nothing still held is released.
      if (target.screenBounds) {
        screenSessions.add(sessionId);
        if (superseded()) return false;
        if (!write({ kind: "bind-screen", sessionId, ...target.screenBounds })) return false;
        if (superseded()) {
          // The session ended while the pipe was being written to: undo the
          // bind so no queued input can land on the retired geometry.
          write({ kind: "unbind", sessionId });
          screenSessions.delete(sessionId);
          return false;
        }
        bound.add(sessionId);
        if (target.onUnavailable) unavailable.set(sessionId, target.onUnavailable);
        bindNotice(sessionId, target.onNotice);
        return true;
      }
      // Electron's window source ID contains the native HWND on Windows.
      // Never bind input using a title: another window may have the same title.
      const windowId = /^window:([1-9][0-9]*):[0-9]+$/.exec(target.rawSourceId ?? "")?.[1];
      if (!windowId) return false;
      if (superseded()) return false;
      if (screenSessions.delete(sessionId)) {
        // A narrowed binding cannot retain a Windows key from the desktop.
        for (const event of ownership.releasesFor(sessionId))
          write(toWindowsInputCommand(event, { sessionId }));
        bound.delete(sessionId);
        if (!write({ kind: "unbind", sessionId })) return false;
      }
      if (!write({ kind: "bind", sessionId, windowId })) return false;
      if (superseded()) {
        write({ kind: "unbind", sessionId });
        return false;
      }
      screenSessions.delete(sessionId);
      bound.add(sessionId);
      if (target.onUnavailable) unavailable.set(sessionId, target.onUnavailable);
      bindNotice(sessionId, target.onNotice);
      return true;
    },
    endSession: (sessionId) => {
      screenSessions.delete(sessionId);
      unavailable.delete(sessionId);
      noticeSinks.delete(sessionId);
      generations.retire(sessionId);
      if (!bound.delete(sessionId)) return;
      // Release this session's own holds first, each one a concrete event at the
      // point it was pressed. Anything another session still owns is not in this
      // list, so its key and button stay down for it. The helper then unbinds,
      // which also drops anything it still attributed to this session.
      for (const event of ownership.releasesFor(sessionId))
        write(toWindowsInputCommand(event, { sessionId }));
      write({ kind: "unbind", sessionId });
    },
    applyInput: (sessionId: string, event: StreamInputEvent): StreamInputOutcome => {
      if (platform !== "win32") return { status: "denied", code: "STREAM_UNAVAILABLE" };
      if (!bound.has(sessionId)) return { status: "denied", code: "STREAM_UNAVAILABLE" };
      // A secure desktop or an elevated foreground window cannot receive this
      // input. Refuse it and let the probe interval report when input may
      // resume, instead of writing a click Windows will silently drop.
      if (desktopNotice !== null) return { status: "denied", code: "STREAM_INPUT_DENIED" };
      // Win/Meta is a desktop action even when the captured app has focus.
      // Resolve the physical code first, as the native helper does, so a
      // misleading key label cannot smuggle a Windows key into an app session.
      if (
        !screenSessions.has(sessionId) &&
        event.kind === "key" &&
        ["vk:91", "vk:92"].includes(canonicalWindowsKey(event))
      )
        return { status: "denied", code: "STREAM_INPUT_DENIED" };
      // Normalized pointer input needs a live window binding; without one the
      // host cannot know where the captured surface is on screen.
      if (event.kind === "pointer" && event.space === "normalized" && !bound.has(sessionId))
        return { status: "denied", code: "STREAM_UNAVAILABLE" };
      if (
        bound.has(sessionId) &&
        !screenSessions.has(sessionId) &&
        event.kind === "pointer" &&
        event.space !== "normalized"
      )
        return { status: "denied", code: "STREAM_INPUT_DENIED" };
      const policy = applyHostInputPolicy(ownership, sessionId, event, canonicalWindowsKey);
      if (policy.kind === "deny") return { status: "denied", code: policy.code };
      if (policy.kind === "drop") return { status: "accepted" };
      return write(toWindowsInputCommand(policy.event, { sessionId }))
        ? { status: "accepted" }
        : { status: "denied", code: "STREAM_UNAVAILABLE" };
    },
    close: () => {
      closed = true;
      unavailable.clear();
      noticeSinks.clear();
      screenSessions.clear();
      stopProbe();
      // Every pending start is stale once the sink is gone, so none can rebind.
      generations.clear();
      teardown({ kind: "release-all" });
      ownership.reset();
      const child = helper;
      helper = null;
      bound.clear();
      // The helper still has to read the release and run its EOF handler, so the
      // pipe is closed first and the process is killed only if it will not exit.
      try {
        child?.stdin.end?.();
      } catch {
        /* Already closed. */
      }
      const kill = setTimeout(() => child?.kill?.(), INPUT_SHUTDOWN_GRACE_MS);
      kill.unref?.();
    },
  };
}
