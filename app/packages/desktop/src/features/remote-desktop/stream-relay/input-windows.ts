import { spawn } from "node:child_process";
import {
  normalizeStreamText,
  type StreamInputEvent,
  type StreamInputOutcome,
} from "@getpaseo/protocol/remote-desktop";
import type { CaptureInputSink } from "./capture-window.js";
import { applyHostInputPolicy, BindingGenerations, InputOwnership } from "./input-ownership.js";
import { GuardedReplies } from "./guarded-replies.js";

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
  | {
      kind: "bind-screen";
      sessionId: string;
      x: number;
      y: number;
      width: number;
      height: number;
      /** Agent sessions only (ADR-0165): the process the helper keeps the agent out of. */
      guardPid?: number;
    }
  | { kind: "unbind"; sessionId: string }
  | { kind: "release"; sessionId: string }
  | { kind: "release-all" };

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
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT point);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT point);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(int access, bool inherit, uint processId);
  [DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr process, int access, out IntPtr token);
  [DllImport("advapi32.dll")] public static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr data, int length, out int needed);
  const int Unknown = -1;
  const int AccessDenied = -2;
  static int Failure() { return Marshal.GetLastWin32Error() == 5 ? AccessDenied : Unknown; }
  /** The process's mandatory integrity level, AccessDenied, or Unknown. */
  static int IntegrityLevel(IntPtr process) {
    IntPtr token;
    if (!OpenProcessToken(process, 0x0008, out token)) return Failure();
    var data = Marshal.AllocHGlobal(256);
    try {
      int needed;
      if (!GetTokenInformation(token, 25, data, 256, out needed)) return Unknown;
      var sid = Marshal.ReadIntPtr(data);
      int count = Marshal.ReadByte(sid, 1);
      return Marshal.ReadInt32(sid, 8 + 4 * (count - 1));
    } finally {
      Marshal.FreeHGlobal(data);
      CloseHandle(token);
    }
  }
  public static int ProcessIntegrity(uint processId) {
    var process = OpenProcess(0x1000, false, processId);
    if (process == IntPtr.Zero) return Failure();
    try { return IntegrityLevel(process); } finally { CloseHandle(process); }
  }
  /**
   * Protected means a level above ours, or Windows denying us the level while we
   * are below high. Any other failure is not evidence, so control ends as before.
   */
  public static bool Withheld(int theirs, int ours) {
    if (ours < 0) return false;
    if (theirs == AccessDenied) return ours < 0x3000;
    return theirs > ours;
  }
  /**
   * True when the window's program runs above this helper, which is when Windows
   * withholds injected input. Reads only; it changes nothing about either process.
   */
  public static bool ProtectedWindow(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    uint processId;
    GetWindowThreadProcessId(hWnd, out processId);
    if (processId == 0) return false;
    return Withheld(ProcessIntegrity(processId), IntegrityLevel(GetCurrentProcess()));
  }
  public static bool ProtectedAtPointer() {
    POINT point;
    return GetCursorPos(out point) && ProtectedWindow(WindowFromPoint(point));
  }
  public static bool ProtectedForeground() { return ProtectedWindow(GetForegroundWindow()); }
  /** An event is accepted only when SendInput filled every slot; zero means UIPI blocked it. */
  static void Send1(INPUT input) {
    if (SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT))) != 1) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
  }
  /** One batch, one call, no retry: a partial write is an error, never a silent gap. */
  static void SendAll(INPUT[] inputs) {
    if (inputs.Length == 0 || inputs.Length > 2048) throw new ArgumentException("input batch out of bounds");
    uint sent = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
    int error = Marshal.GetLastWin32Error();
    if (sent != (uint)inputs.Length) {
      // Only a batch Windows took none of is a clean refusal.
      if (sent != 0) throw new InvalidOperationException("partial input");
      throw new System.ComponentModel.Win32Exception(error);
    }
  }
  /** Tags everything this helper injects, so the local-input watcher can tell it from a person. */
  static readonly IntPtr Marker = new IntPtr(0x414D424C);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  static bool OwnedBy(IntPtr hWnd, uint pid) {
    if (hWnd == IntPtr.Zero) return false;
    var root = GetAncestor(hWnd, 2);
    uint owner;
    GetWindowThreadProcessId(root == IntPtr.Zero ? hWnd : root, out owner);
    return owner == pid;
  }
  static POINT OnScreen(int left, int top, int width, int height, int x, int y) {
    return new POINT {
      X = left + (int)Math.Round((double)x * (width - 1) / 16384.0),
      Y = top + (int)Math.Round((double)y * (height - 1) / 16384.0)
    };
  }
  public static bool OwnedAtScreenPoint(uint pid, int left, int top, int width, int height, int x, int y) {
    return OwnedBy(WindowFromPoint(OnScreen(left, top, width, height, x, y)), pid);
  }
  public static bool OwnedAtPointer(uint pid) {
    POINT point;
    return !GetCursorPos(out point) || OwnedBy(WindowFromPoint(point), pid);
  }
  public static bool OwnedForeground(uint pid) { return OwnedBy(GetForegroundWindow(), pid); }
  /** The keyboard's window has its middle on the bound screen. */
  public static bool ForegroundOn(int left, int top, int width, int height) {
    RECT rect;
    var hwnd = GetForegroundWindow();
    if (hwnd == IntPtr.Zero || !GetWindowRect(hwnd, out rect)) return false;
    int x = rect.Left + (rect.Right - rect.Left) / 2;
    int y = rect.Top + (rect.Bottom - rect.Top) / 2;
    return x >= left && x < left + width && y >= top && y < top + height;
  }
  /**
   * An agent's pointer event: position and button in one tagged SendInput over the whole virtual
   * desktop, because SetCursorPos cannot be tagged.
   */
  public static bool AgentMouse(int flags, int left, int top, int width, int height, int x, int y) {
    if (width <= 0 || height <= 0 || x < 0 || x > 16384 || y < 0 || y > 16384) return false;
    var point = OnScreen(left, top, width, height, x, y);
    int originX = GetSystemMetrics(76), originY = GetSystemMetrics(77);
    int allWidth = GetSystemMetrics(78), allHeight = GetSystemMetrics(79);
    if (allWidth <= 1 || allHeight <= 1) return false;
    var input = new INPUT { type = 0 };
    input.u.mi = new MOUSEINPUT {
      dx = (int)Math.Ceiling((point.X - originX) * 65535.0 / (allWidth - 1)),
      dy = (int)Math.Ceiling((point.Y - originY) * 65535.0 / (allHeight - 1)),
      dwFlags = 0x8000 | 0x4000 | 0x0001 | flags,
      extra = Marker
    };
    Send1(input);
    return true;
  }
  public static void Key(int vk, bool down, bool extended) {
    var input = new INPUT { type = 1 };
    input.u.ki = new KEYBDINPUT { vk = (ushort)vk, flags = (extended ? 1 : 0) | (down ? 0 : 2), extra = Marker };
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
        down.u.ki = new KEYBDINPUT { vk = 0x0d, flags = 0, extra = Marker };
        up.u.ki = new KEYBDINPUT { vk = 0x0d, flags = 2, extra = Marker };
      } else {
        down.u.ki = new KEYBDINPUT { vk = 0, scan = unchecked((ushort)unit), flags = 4, extra = Marker };
        up.u.ki = new KEYBDINPUT { vk = 0, scan = unchecked((ushort)unit), flags = 6, extra = Marker };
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
    input.u.mi = new MOUSEINPUT { dx = 0, dy = 0, dwFlags = flags, extra = Marker };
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
      vertical.u.mi = new MOUSEINPUT { mouseData = dy * 120, dwFlags = 0x0800, extra = Marker };
      Send1(vertical);
    }
    if (dx != 0) {
      var horizontal = new INPUT { type = 0 };
      horizontal.u.mi = new MOUSEINPUT { mouseData = -dx * 120, dwFlags = 0x01000, extra = Marker };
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
# Agent sessions only (ADR-0165): the process each one must not operate.
$script:guards = @{}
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
# Releases already due that may not have arrived, because a protected window
# refused or swallowed them.
$script:owedKeys = @{}
$script:owedButtons = @{}
# Sessions last told that their input met a protected window.
$script:blocked = @{}
function Report-Protected($id, $value) {
  if (-not $id) { return }
  if ($value -and -not $script:blocked.ContainsKey($id)) {
    $script:blocked[$id] = $true
    [Console]::Out.WriteLine("blocked $id")
  } elseif (-not $value -and $script:blocked.ContainsKey($id)) {
    $script:blocked.Remove($id)
    [Console]::Out.WriteLine("clear $id")
  }
}
# Why an agent event must not go through, or nothing. Releases always go through.
function Guard-Refusal($command, $guard, $screen) {
  if ($screen -isnot [array]) { return 'focus' }
  if ($command.kind -eq 'mouse') {
    if ($command.action -ne 'down') { return $null }
    if ([AmbleInput]::OwnedAtScreenPoint($guard, $screen[0], $screen[1], $screen[2], $screen[3], [int]$command.x, [int]$command.y)) { return 'amble' }
    return $null
  }
  if ($command.kind -eq 'wheel') {
    if ([AmbleInput]::OwnedAtPointer($guard)) { return 'amble' }
    return $null
  }
  if ($command.kind -eq 'key' -and $command.down -eq $false) { return $null }
  if ([AmbleInput]::OwnedForeground($guard)) { return 'amble' }
  if (-not [AmbleInput]::ForegroundOn($screen[0], $screen[1], $screen[2], $screen[3])) { return 'focus' }
  return $null
}
# Pointer input lands on the window under the pointer; keys go to the foreground.
function Protected-Target($kind) {
  if ($kind -eq 'mouse' -or $kind -eq 'wheel') { return [AmbleInput]::ProtectedAtPointer() }
  return [AmbleInput]::ProtectedForeground()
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
  $script:owedKeys.Remove($k)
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
    Lift-Key $vk $extended
  }
}
function Lift-Key($vk, $extended) {
  $k = "$vk|$([int]$extended)"
  $script:owedKeys[$k] = $true
  [AmbleInput]::Key($vk, $false, $extended)
  # Windows can report success and deliver nothing to a protected window.
  if (-not [AmbleInput]::ProtectedForeground()) { $script:owedKeys.Remove($k) }
}
function Lift-Button($b) {
  $script:owedButtons[$b] = $true
  # No SetCursorPos here: releasing must not move the pointer.
  [AmbleInput]::MouseButton((Button-Flags $b 'up'))
  if (-not [AmbleInput]::ProtectedAtPointer()) { $script:owedButtons.Remove($b) }
}
function Lift-Named($k) {
  $parts = $k.Split('|')
  Lift-Key ([int]$parts[0]) ($parts[1] -eq '1')
}
# Retries owed releases once the protected window is out of the way.
function Settle-Releases {
  foreach ($k in @($script:owedKeys.Keys)) {
    try { if (-not [AmbleInput]::ProtectedForeground()) { Lift-Named $k } } catch { }
  }
  foreach ($b in @($script:owedButtons.Keys)) {
    try { if (-not [AmbleInput]::ProtectedAtPointer()) { Lift-Button $b } } catch { }
  }
}
function Release-Owned($id) {
  # Every hold is attempted; the first refusal is still reported afterwards.
  $refusal = $null
  foreach ($k in @($script:keys.Keys)) {
    if ($script:keys[$k] -notcontains [string]$id) { continue }
    # The departing owner is always removed, even when others remain; a stale
    # owner left behind would make a later release send no key-up at all.
    $script:keys[$k] = @($script:keys[$k] | Where-Object { $_ -ne [string]$id })
    if ($script:keys[$k].Count -gt 0) { continue }
    $script:keys.Remove($k)
    try { Lift-Named $k } catch { if (-not $refusal) { $refusal = $_ } }
  }
  foreach ($b in @($script:buttons.Keys)) {
    if ($script:buttons[$b] -notcontains [string]$id) { continue }
    $script:buttons[$b] = @($script:buttons[$b] | Where-Object { $_ -ne [string]$id })
    if ($script:buttons[$b].Count -gt 0) { continue }
    $script:buttons.Remove($b)
    try { Lift-Button $b } catch { if (-not $refusal) { $refusal = $_ } }
  }
  if ($refusal) { throw $refusal }
}
function Release-All {
  $refusal = $null
  $keys = @(@($script:keys.Keys) + @($script:owedKeys.Keys) | Select-Object -Unique)
  $buttons = @(@($script:buttons.Keys) + @($script:owedButtons.Keys) | Select-Object -Unique)
  $script:keys.Clear()
  $script:buttons.Clear()
  $script:points.Clear()
  foreach ($k in $keys) {
    try { Lift-Named $k } catch { if (-not $refusal) { $refusal = $_ } }
  }
  foreach ($b in $buttons) {
    try { Lift-Button $b } catch { if (-not $refusal) { $refusal = $_ } }
  }
  if ($refusal) { throw $refusal }
}
while ($true) {
  # Agent commands run per-monitor DPI aware so points are physical on every screen; restored after.
  if ($script:awareness) {
    [AmbleInput]::SetThreadDpiAwarenessContext($script:awareness) | Out-Null
    $script:awareness = $null
  }
  $line = [Console]::In.ReadLine()
  # EOF is the host going away. Anything still held must be let go.
  if ($null -eq $line) { try { Release-All } catch { }; break }
  try {
    $command = $line | ConvertFrom-Json
    Settle-Releases
    $target = if ($command.sessionId) { $script:targets[[string]$command.sessionId] } else { $null }
    # Input needs a live binding, and an app window needs to be the foreground
    # window. An unbound or retired session reaches nothing, which is the same
    # rule the macOS helper applies.
    $appInputAllowed = if ($null -eq $target) { $false }
      elseif ($target -is [string]) { [AmbleInput]::AppFocused([string]$target) }
      else { $true }
    $guard = if ($command.sessionId) { $script:guards[[string]$command.sessionId] } else { $null }
    if ($guard -and @('mouse', 'key', 'text', 'wheel') -contains $command.kind) {
      $script:awareness = [AmbleInput]::SetThreadDpiAwarenessContext([IntPtr](-4))
      $refused = Guard-Refusal $command $guard $target
      if ($refused) {
        [Console]::Out.WriteLine("refused $refused $($command.sessionId)")
        continue
      }
      [Console]::Out.WriteLine("passed $($command.sessionId)")
    }
    if ($command.kind -eq 'key') {
      if (-not $appInputAllowed) { continue }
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
      } elseif ($command.down -ne $false -and ([string]$command.key).Length -eq 1) {
        # Text injects its own down and up, so the key's release has nothing to add.
        [AmbleInput]::Text([int[]]@([int][char]([string]$command.key)))
      }
      if ($command.down -ne $false) { Report-Protected ([string]$command.sessionId) (Protected-Target 'key') }
    } elseif ($command.kind -eq 'text') {
      if (-not $appInputAllowed) { continue }
      # One bounded batch for the whole payload; the plan arrives already split
      # into UTF-16 units, with -1 marking a Return.
      $units = @()
      foreach ($unit in @($command.units)) { $units += [int]$unit }
      if ($units.Count -gt 0) { [AmbleInput]::Text([int[]]$units) }
      Report-Protected ([string]$command.sessionId) (Protected-Target 'text')
    } elseif ($command.kind -eq 'wheel') {
      if (-not $appInputAllowed) { continue }
      [AmbleInput]::Wheel([int]$command.dx, [int]$command.dy)
      Report-Protected ([string]$command.sessionId) (Protected-Target 'wheel')
    } elseif ($command.kind -eq 'bind') {
      $script:targets[[string]$command.sessionId] = [string]$command.windowId
    } elseif ($command.kind -eq 'bind-screen') {
      $script:targets[[string]$command.sessionId] = @([int]$command.x, [int]$command.y, [int]$command.width, [int]$command.height)
      if ($command.guardPid) { $script:guards[[string]$command.sessionId] = [uint32]$command.guardPid }
    } elseif ($command.kind -eq 'release') {
      Release-Owned ([string]$command.sessionId)
    } elseif ($command.kind -eq 'release-all') {
      Release-All
    } elseif ($command.kind -eq 'unbind') {
      # Unbound first, so a refused release cannot leave the session able to inject.
      $script:targets.Remove([string]$command.sessionId) | Out-Null
      $script:guards.Remove([string]$command.sessionId)
      Release-Owned ([string]$command.sessionId)
      $script:blocked.Remove([string]$command.sessionId)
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
        $script:owedButtons.Remove($button)
      } elseif ($action -eq 'up') {
        $owners = if ($script:buttons.ContainsKey($button)) { $script:buttons[$button] } else { @() }
        if ($owners -notcontains $id) { continue }
        if ($owners.Count -gt 1) {
          $script:buttons[$button] = @($owners | Where-Object { $_ -ne $id })
          continue
        }
        $script:buttons.Remove($button)
        # Owed until the release below goes through.
        $script:owedButtons[$button] = $true
      }
      if ($command.normalized) {
        if ($guard -and $target -is [array]) {
          [AmbleInput]::AgentMouse($flags, $target[0], $target[1], $target[2], $target[3], [int]$command.x, [int]$command.y) | Out-Null
        } elseif ($target -is [array]) {
          [AmbleInput]::ScreenMouse($flags, $target[0], $target[1], $target[2], $target[3], [int]$command.x, [int]$command.y) | Out-Null
        } elseif ($null -ne $target) {
          [AmbleInput]::NormalizedMouse($flags, [string]$target, [int]$command.x, [int]$command.y) | Out-Null
        }
      } else {
        if ($target -is [string]) { continue }
        [AmbleInput]::Mouse($flags, [int]$command.x, [int]$command.y)
      }
      if ($action -eq 'up' -and -not (Protected-Target 'mouse')) { $script:owedButtons.Remove($button) }
      if ($action -eq 'down') { Report-Protected $id (Protected-Target 'mouse') }
    }
  } catch {
    # Windows refusing a protected window is expected and leaves the desktop as it
    # was, so the viewer is told and control stays.
    $expected = $false
    try {
      $clean = $_.Exception.Message -notlike '*partial input*'
      $kinds = @('mouse', 'key', 'text', 'wheel', 'release', 'release-all', 'unbind')
      if ($clean -and $kinds -contains $command.kind -and (Protected-Target $command.kind)) {
        if (@('mouse', 'key', 'text', 'wheel') -contains $command.kind) {
          Report-Protected ([string]$command.sessionId) $true
        }
        $expected = $true
      }
    } catch { }
    if ($expected) { continue }
    # A refused or partial SendInput is reported once with a fixed marker. The
    # host retires control instead of pretending the input reached the desktop,
    # and nothing is retried here.
    try { [Console]::Out.WriteLine('failed') } catch { }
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
  const protectedNotices = new Map<string, (value: boolean) => void>();
  const replies = new GuardedReplies();
  // Counts commands that reached the helper, so a suppressed event is not waited for.
  let writes = 0;
  const forgetHandlers = () => {
    replies.failAll();
    unavailable.clear();
    protectedNotices.clear();
  };
  const watch = (
    sessionId: string,
    target: { onUnavailable?: () => void; onProtected?: (value: boolean) => void },
  ) => {
    if (target.onUnavailable) unavailable.set(sessionId, target.onUnavailable);
    if (target.onProtected) protectedNotices.set(sessionId, target.onProtected);
  };
  // Concurrent sessions share one global OS keyboard and mouse: this ledger is
  // what keeps one session's release from lifting another's held key or button.
  const ownership = new InputOwnership();
  // Binds are fenced by generation: an older pending start cannot overwrite a
  // newer target or recreate a session that already ended.
  const generations = new BindingGenerations();
  const helperEnded = () => {
    helper = null;
    bound.clear();
    screenSessions.clear();
    ownership.reset();
    for (const notify of unavailable.values()) notify();
    forgetHandlers();
  };
  /**
   * Set when the helper reports that an injection was refused or only partly
   * accepted. Input is then denied outright and every bound session is told the
   * control is unavailable. Nothing is retried: a partial SendInput means the
   * desktop state is unknown, and guessing would be worse than stopping.
   */
  let injectionFailed = false;
  let closed = false;
  /**
   * Queues a teardown command on the live helper. A closing or failed sink must
   * never spawn a new helper, and must not retry text that the OS may already
   * have accepted in part.
   */
  const teardown = (command: WindowsInputCommand): boolean => {
    try {
      if (!helper) return false;
      helper.stdin.write(`${JSON.stringify(command)}\n`);
      return true;
    } catch {
      return false;
    }
  };
  const injectionRefused = (child: WindowsInputHelper) => {
    if (helper !== child || injectionFailed) return;
    injectionFailed = true;
    // A partial SendInput leaves the desktop state unknown, so anything the
    // helper still holds is released on a best-effort basis and input stops.
    teardown({ kind: "release-all" });
    bound.clear();
    screenSessions.clear();
    ownership.reset();
    for (const notify of unavailable.values()) notify();
    forgetHandlers();
  };
  const write = (command: WindowsInputCommand): boolean => {
    if (injectionFailed || closed) return false;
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
            pendingOutput = "";
            injectionRefused(child);
            return;
          }
          let newline = pendingOutput.indexOf("\n");
          while (newline >= 0) {
            const line = pendingOutput.slice(0, newline).trim();
            pendingOutput = pendingOutput.slice(newline + 1);
            if (line === "failed") injectionRefused(child);
            replies.read(line);
            const notice = /^(blocked|clear) (.+)$/.exec(line);
            if (notice) protectedNotices.get(notice[2]!)?.(notice[1] === "blocked");
            newline = pendingOutput.indexOf("\n");
          }
        });
        child.on?.("error", childEnded);
        child.on?.("exit", childEnded);
      }
      helper.stdin.write(`${JSON.stringify(command)}\n`);
      writes += 1;
      return true;
    } catch {
      helperEnded();
      return false;
    }
  };
  const sink: CaptureInputSink = {
    applyGuarded: (sessionId, event) =>
      replies.run(sessionId, () => {
        const before = writes;
        const outcome = sink.applyInput(sessionId, event);
        return { outcome, written: writes > before };
      }),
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
        const guard = target.guardPid ? { guardPid: target.guardPid } : {};
        if (!write({ kind: "bind-screen", sessionId, ...target.screenBounds, ...guard }))
          return false;
        if (superseded()) {
          // The session ended while the pipe was being written to: undo the
          // bind so no queued input can land on the retired geometry.
          write({ kind: "unbind", sessionId });
          screenSessions.delete(sessionId);
          return false;
        }
        bound.add(sessionId);
        watch(sessionId, target);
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
      watch(sessionId, target);
      return true;
    },
    endSession: (sessionId) => {
      screenSessions.delete(sessionId);
      unavailable.delete(sessionId);
      protectedNotices.delete(sessionId);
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
      forgetHandlers();
      screenSessions.clear();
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
  return sink;
}
