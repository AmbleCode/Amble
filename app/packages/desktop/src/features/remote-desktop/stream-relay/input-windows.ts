import { spawn } from "node:child_process";
import {
  normalizeStreamText,
  type StreamInputEvent,
  type StreamInputOutcome,
  type StreamPointerMode,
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
  | {
      kind: "mouse-relative";
      action: "move" | "down" | "up";
      dx: number;
      dy: number;
      button?: string;
      sessionId?: string;
    }
  | {
      kind: "pen";
      phase: "hover" | "down" | "move" | "up" | "leave" | "cancel";
      x: number;
      y: number;
      pressure: number;
      tiltX: number;
      tiltY: number;
      barrel: boolean;
      eraser: boolean;
      sessionId?: string;
    }
  | {
      kind: "touch";
      phase: "down" | "move" | "up" | "cancel";
      id: number;
      x: number;
      y: number;
      pressure: number;
      sessionId?: string;
    }
  | { kind: "text"; text: string; units: number[]; sessionId?: string }
  | { kind: "bind"; sessionId: string; windowId: string }
  | { kind: "bind-screen"; sessionId: string; x: number; y: number; width: number; height: number }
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

/**
 * Relative motion, pen and touch are whole-desktop input. A window-bound session has no screen
 * rectangle to move across, so the host refuses them instead of guessing one; pen and touch are
 * also refused once the helper reported that this Windows build cannot inject them.
 */
function pointerModeUsable(
  event: StreamInputEvent,
  screenSession: boolean,
  unsupportedKinds: ReadonlySet<string>,
): boolean {
  if (event.kind !== "pointer-relative" && event.kind !== "pen" && event.kind !== "touch")
    return true;
  if (!screenSession) return false;
  return !((event.kind === "pen" || event.kind === "touch") && unsupportedKinds.has(event.kind));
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
  return toPointerModeCommand(event, options);
}

function toPointerModeCommand(
  event: StreamInputEvent,
  options?: { sessionId?: string },
): WindowsInputCommand {
  const sessionField = options?.sessionId ? { sessionId: options.sessionId } : {};
  if (event.kind === "pointer-relative") {
    return {
      kind: "mouse-relative",
      action: event.down === true ? "down" : event.down === false ? "up" : "move",
      dx: event.dx,
      dy: event.dy,
      ...(event.down === undefined ? {} : { button: event.button ?? "left" }),
      ...sessionField,
    };
  }
  if (event.kind === "pen") {
    return {
      kind: "pen",
      phase: event.phase,
      x: event.x,
      y: event.y,
      pressure: event.pressure ?? 0,
      tiltX: event.tiltX ?? 0,
      tiltY: event.tiltY ?? 0,
      barrel: event.barrel === true,
      eraser: event.eraser === true,
      ...sessionField,
    };
  }
  if (event.kind === "touch") {
    return {
      kind: "touch",
      phase: event.phase,
      id: event.id,
      x: event.x,
      y: event.y,
      pressure: event.pressure ?? 0,
      ...sessionField,
    };
  }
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
  // Microsoft's documented synthetic pointer API (user32, Windows 10 1809 and later). Only the
  // fields the injection needs are filled in; the structures follow winuser.h field for field.
  [StructLayout(LayoutKind.Sequential)] public struct POINTER_INFO { public int pointerType; public uint pointerId; public uint frameId; public int pointerFlags; public IntPtr sourceDevice; public IntPtr hwndTarget; public POINT ptPixelLocation; public POINT ptHimetricLocation; public POINT ptPixelLocationRaw; public POINT ptHimetricLocationRaw; public uint dwTime; public uint historyCount; public int InputData; public uint dwKeyStates; public ulong PerformanceCount; public int ButtonChangeType; }
  [StructLayout(LayoutKind.Sequential)] public struct POINTER_TOUCH_INFO { public POINTER_INFO pointerInfo; public int touchFlags; public int touchMask; public RECT rcContact; public RECT rcContactRaw; public uint orientation; public uint pressure; }
  [StructLayout(LayoutKind.Sequential)] public struct POINTER_PEN_INFO { public POINTER_INFO pointerInfo; public int penFlags; public int penMask; public uint pressure; public uint rotation; public int tiltX; public int tiltY; }
  [StructLayout(LayoutKind.Explicit)] public struct POINTER_TYPE_UNION { [FieldOffset(0)] public POINTER_TOUCH_INFO touchInfo; [FieldOffset(0)] public POINTER_PEN_INFO penInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct POINTER_TYPE_INFO { public int type; public POINTER_TYPE_UNION u; }
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr CreateSyntheticPointerDevice(int pointerType, uint maxCount, int mode);
  [DllImport("user32.dll", SetLastError = true)] static extern bool InjectSyntheticPointerInput(IntPtr device, POINTER_TYPE_INFO[] info, uint count);
  [DllImport("user32.dll")] static extern void DestroySyntheticPointerDevice(IntPtr device);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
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
  public static void MouseMove(int x, int y) { HoverTo(x, y); }
  /** Sends one button event without moving the pointer. */
  public static void MouseButton(int flags) {
    var input = new INPUT { type = 0 };
    input.u.mi = new MOUSEINPUT { dx = 0, dy = 0, dwFlags = flags };
    Send1(input);
  }
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
  /**
   * Moves with a real injected mouse-move, then pins the exact pixel. SetCursorPos
   * alone moves the pointer without a move message, so menus, popups and web
   * content that wait for a hover before a click can ignore that click.
   */
  static void HoverTo(int x, int y) {
    int left = GetSystemMetrics(76), top = GetSystemMetrics(77);
    int width = GetSystemMetrics(78), height = GetSystemMetrics(79);
    if (width > 1 && height > 1) {
      var input = new INPUT { type = 0 };
      input.u.mi = new MOUSEINPUT {
        dx = (int)Math.Round((x - left) * 65535.0 / (width - 1)),
        dy = (int)Math.Round((y - top) * 65535.0 / (height - 1)),
        dwFlags = 0x0001 | 0x8000 | 0x4000,
      };
      SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT)));
    }
    SetCursorPos(x, y);
  }
  public static void Mouse(int flags, int x, int y) {
    HoverTo(x, y);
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
    if (!OwnsForeground(hwnd)) {
      SetForegroundWindow(hwnd);
      if (!OwnsForeground(hwnd)) return false;
    }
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
    return IsWindow(hwnd) && OwnsForeground(hwnd);
  }
  /**
   * True when the window, or another window of the same program such as its open
   * menu or popup, is in front. Forcing the main window forward would close that
   * popup before the click reached it.
   */
  static bool OwnsForeground(IntPtr hwnd) {
    var front = GetForegroundWindow();
    if (front == hwnd) return true;
    if (front == IntPtr.Zero) return false;
    uint frontProcess, ownProcess;
    GetWindowThreadProcessId(front, out frontProcess);
    GetWindowThreadProcessId(hwnd, out ownProcess);
    return frontProcess != 0 && frontProcess == ownProcess;
  }
  /** Relative motion: MOUSEEVENTF_MOVE without the absolute flag, so the pointer moves by this much. */
  public static void MouseRelative(int dx, int dy) {
    if (dx == 0 && dy == 0) return;
    var input = new INPUT { type = 0 };
    input.u.mi = new MOUSEINPUT { dx = dx, dy = dy, dwFlags = 0x0001 };
    Send1(input);
  }
  const int PT_TOUCH = 2, PT_PEN = 3;
  const int F_INRANGE = 0x2, F_INCONTACT = 0x4, F_FIRSTBUTTON = 0x10, F_CANCELED = 0x8000, F_DOWN = 0x10000, F_UPDATE = 0x20000, F_UP = 0x40000;
  static IntPtr touchDevice = IntPtr.Zero, penDevice = IntPtr.Zero;
  /** Unavailable (older Windows, or the call refused) is a clean false, never an injection failure. */
  static bool Device(int type, ref IntPtr device) {
    if (device != IntPtr.Zero) return true;
    try { device = CreateSyntheticPointerDevice(type, type == PT_TOUCH ? 10u : 1u, 1); }
    catch (EntryPointNotFoundException) { return false; }
    catch (DllNotFoundException) { return false; }
    return device != IntPtr.Zero;
  }
  public static bool PointersAvailable(bool touch) { return touch ? Device(PT_TOUCH, ref touchDevice) : Device(PT_PEN, ref penDevice); }
  static void InjectOne(IntPtr device, POINTER_TYPE_INFO[] frame) {
    if (!InjectSyntheticPointerInput(device, frame, (uint)frame.Length)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
  }
  static POINTER_INFO Info(int type, uint id, int flags, int x, int y) {
    var info = new POINTER_INFO { pointerType = type, pointerId = id, pointerFlags = flags };
    info.ptPixelLocation = new POINT { X = x, Y = y };
    return info;
  }
  // Touch contacts: viewer contact id to a Windows pointer id, per session. A frame always names every
  // live contact, because Windows reads a missing one as lifted.
  static readonly System.Collections.Generic.Dictionary<string, int> touchSlots = new System.Collections.Generic.Dictionary<string, int>();
  static readonly int[] touchX = new int[10], touchY = new int[10], touchPressure = new int[10];
  static readonly string[] touchOwner = new string[10];
  static POINTER_TYPE_INFO TouchContact(int slot, int flags) {
    var contact = new POINTER_TOUCH_INFO { touchMask = 0x1 | 0x2 | 0x4, orientation = 90, pressure = (uint)touchPressure[slot] };
    contact.pointerInfo = Info(PT_TOUCH, (uint)slot, flags, touchX[slot], touchY[slot]);
    contact.rcContact = new RECT { Left = touchX[slot] - 2, Top = touchY[slot] - 2, Right = touchX[slot] + 2, Bottom = touchY[slot] + 2 };
    var entry = new POINTER_TYPE_INFO { type = PT_TOUCH };
    entry.u.touchInfo = contact;
    return entry;
  }
  static void TouchFrame(int changed, int changedFlags) {
    var frame = new System.Collections.Generic.List<POINTER_TYPE_INFO>();
    for (int slot = 0; slot < 10; slot++) {
      if (touchOwner[slot] == null) continue;
      frame.Add(TouchContact(slot, slot == changed ? changedFlags : (F_UPDATE | F_INRANGE | F_INCONTACT)));
    }
    if (frame.Count > 0) InjectOne(touchDevice, frame.ToArray());
  }
  /** One touch sample. False when injection is unavailable here; a full contact table drops the sample. */
  public static bool Touch(string session, int id, string phase, int px, int py, int pressure) {
    if (!Device(PT_TOUCH, ref touchDevice)) return false;
    string key = session + "|" + id;
    int slot;
    bool known = touchSlots.TryGetValue(key, out slot);
    if (phase == "down") {
      if (known) return true;
      slot = -1;
      for (int i = 0; i < 10; i++) if (touchOwner[i] == null) { slot = i; break; }
      if (slot < 0) return true;
      touchSlots[key] = slot; touchOwner[slot] = session;
      touchX[slot] = px; touchY[slot] = py; touchPressure[slot] = pressure;
      TouchFrame(slot, F_DOWN | F_INRANGE | F_INCONTACT);
      return true;
    }
    if (!known) return true;
    touchX[slot] = px; touchY[slot] = py; touchPressure[slot] = pressure;
    if (phase == "move") { TouchFrame(slot, F_UPDATE | F_INRANGE | F_INCONTACT); return true; }
    // A lift or a cancel frees the slot first, so a failed injection cannot leave a contact owed forever.
    TouchFrame(slot, phase == "cancel" ? (F_UP | F_CANCELED) : F_UP);
    touchSlots.Remove(key); touchOwner[slot] = null;
    return true;
  }
  // Pen: one synthetic pen. Its owner is the session that last entered range.
  static string penOwner = null;
  static bool penContact = false;
  static void PenSend(int flags, int x, int y, int pressure, int tiltX, int tiltY, bool barrel, bool eraser) {
    var pen = new POINTER_PEN_INFO { penMask = 0x1 | 0x4 | 0x8, pressure = (uint)pressure, tiltX = tiltX, tiltY = tiltY };
    pen.penFlags = (barrel ? 0x1 : 0) | (eraser ? 0x2 | 0x4 : 0);
    pen.pointerInfo = Info(PT_PEN, 0, flags, x, y);
    var entry = new POINTER_TYPE_INFO { type = PT_PEN };
    entry.u.penInfo = pen;
    InjectOne(penDevice, new[] { entry });
  }
  public static bool Pen(string session, string phase, int px, int py, int pressure, int tiltX, int tiltY, bool barrel, bool eraser) {
    if (!Device(PT_PEN, ref penDevice)) return false;
    if (penOwner != null && penOwner != session) return true;
    if (penOwner == null && (phase == "up" || phase == "leave" || phase == "cancel")) return true;
    if (phase == "leave" || phase == "cancel") {
      if (penContact) PenSend(F_UP | F_INRANGE | (phase == "cancel" ? F_CANCELED : 0), px, py, 0, tiltX, tiltY, barrel, eraser);
      PenSend(F_UPDATE, px, py, 0, tiltX, tiltY, barrel, eraser);
      penOwner = null; penContact = false;
      return true;
    }
    penOwner = session;
    if (phase == "down") {
      PenSend(F_DOWN | F_INRANGE | F_INCONTACT | F_FIRSTBUTTON, px, py, pressure, tiltX, tiltY, barrel, eraser);
      penContact = true;
    } else if (phase == "up") {
      if (penContact) PenSend(F_UP | F_INRANGE, px, py, 0, tiltX, tiltY, barrel, eraser);
      penContact = false;
    } else if (penContact) {
      PenSend(F_UPDATE | F_INRANGE | F_INCONTACT | F_FIRSTBUTTON, px, py, pressure, tiltX, tiltY, barrel, eraser);
    } else {
      PenSend(F_UPDATE | F_INRANGE, px, py, 0, tiltX, tiltY, barrel, eraser);
    }
    return true;
  }
  /** Cancels every contact and the pen the session holds, or every session's when none is named. */
  public static void ReleasePointers(string session) {
    Exception refusal = null;
    for (int slot = 0; slot < 10; slot++) {
      if (touchOwner[slot] == null || (session != null && touchOwner[slot] != session)) continue;
      try { TouchFrame(slot, F_UP | F_CANCELED); } catch (Exception error) { if (refusal == null) refusal = error; }
      var owned = new System.Collections.Generic.List<string>();
      foreach (var entry in touchSlots) if (entry.Value == slot) owned.Add(entry.Key);
      foreach (var key in owned) touchSlots.Remove(key);
      touchOwner[slot] = null;
    }
    if (penOwner != null && (session == null || penOwner == session)) {
      try {
        if (penContact) PenSend(F_UP | F_INRANGE | F_CANCELED, 0, 0, 0, 0, 0, false, false);
        PenSend(F_UPDATE, 0, 0, 0, 0, 0, false, false);
      } catch (Exception error) { if (refusal == null) refusal = error; }
      penOwner = null; penContact = false;
    }
    if (session == null) {
      if (touchDevice != IntPtr.Zero) { DestroySyntheticPointerDevice(touchDevice); touchDevice = IntPtr.Zero; }
      if (penDevice != IntPtr.Zero) { DestroySyntheticPointerDevice(penDevice); penDevice = IntPtr.Zero; }
    }
    if (refusal != null) throw refusal;
  }
  /** Maps 0..16384 fractions into a screen rectangle; false when the rectangle or fractions are invalid. */
  public static bool ScreenPoint(int left, int top, int width, int height, int x, int y, out int px, out int py) {
    px = 0; py = 0;
    if (width <= 0 || height <= 0 || x < 0 || x > 16384 || y < 0 || y > 16384) return false;
    px = left + (int)Math.Round((double)x * (width - 1) / 16384.0);
    py = top + (int)Math.Round((double)y * (height - 1) / 16384.0);
    return true;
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
try { [AmbleInput]::SetThreadDpiAwarenessContext([IntPtr]::new(-4)) | Out-Null } catch { }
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
# Pointer input lands on the window under the pointer; keys go to the foreground.
function Protected-Target($kind) {
  if (@('mouse', 'wheel', 'mouse-relative', 'pen', 'touch') -contains $kind) { return [AmbleInput]::ProtectedAtPointer() }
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
  # Pen and touch contacts this session still holds are cancelled, never completed as a stroke or tap.
  try { [AmbleInput]::ReleasePointers([string]$id) } catch { if (-not $refusal) { $refusal = $_ } }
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
  try { [AmbleInput]::ReleasePointers($null) } catch { if (-not $refusal) { $refusal = $_ } }
  if ($refusal) { throw $refusal }
}
# Relative motion has no point, so only the button ownership rule applies. False means the event
# changes nothing: a release this session does not own must not lift a button another session holds.
function Claim-Button($id, $button, $action) {
  if ($action -eq 'down') {
    if (-not $script:buttons.ContainsKey($button)) { $script:buttons[$button] = @() }
    if ($script:buttons[$button] -notcontains $id) { $script:buttons[$button] += $id }
    $script:owedButtons.Remove($button)
    return $true
  }
  if ($action -eq 'up') {
    $owners = if ($script:buttons.ContainsKey($button)) { $script:buttons[$button] } else { @() }
    if ($owners -notcontains $id) { return $false }
    if ($owners.Count -gt 1) {
      $script:buttons[$button] = @($owners | Where-Object { $_ -ne $id })
      return $false
    }
    $script:buttons.Remove($button)
    $script:owedButtons[$button] = $true
  }
  return $true
}
# One notice per kind and per helper run when Windows cannot create the synthetic device, so the
# host stops offering it without ending control.
$script:unsupported = @{}
function Report-Unsupported($kind) {
  if (-not $script:unsupported.ContainsKey($kind)) {
    $script:unsupported[$kind] = $true
    [Console]::Out.WriteLine("unsupported $kind")
  }
}
while ($true) {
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
    } elseif ($command.kind -eq 'release') {
      Release-Owned ([string]$command.sessionId)
    } elseif ($command.kind -eq 'release-all') {
      Release-All
    } elseif ($command.kind -eq 'unbind') {
      # Unbound first, so a refused release cannot leave the session able to inject.
      $script:targets.Remove([string]$command.sessionId) | Out-Null
      Release-Owned ([string]$command.sessionId)
      $script:blocked.Remove([string]$command.sessionId)
    } elseif ($command.kind -eq 'mouse-relative') {
      # Relative motion belongs to a bound whole-desktop screen only.
      if (-not ($target -is [array])) { continue }
      $button = [string]$command.button
      $action = [string]$command.action
      $id = [string]$command.sessionId
      if ($action -ne 'move' -and -not (Claim-Button $id $button $action)) { continue }
      if ([int]$command.dx -ne 0 -or [int]$command.dy -ne 0) { [AmbleInput]::MouseRelative([int]$command.dx, [int]$command.dy) }
      if ($action -ne 'move') { [AmbleInput]::MouseButton((Button-Flags $button $action)) }
      if ($action -eq 'up' -and -not (Protected-Target 'mouse')) { $script:owedButtons.Remove($button) }
      if ($action -ne 'up') { Report-Protected $id (Protected-Target 'mouse') }
    } elseif ($command.kind -eq 'pen' -or $command.kind -eq 'touch') {
      if (-not ($target -is [array])) { continue }
      $id = [string]$command.sessionId
      $px = 0; $py = 0
      if (-not [AmbleInput]::ScreenPoint($target[0], $target[1], $target[2], $target[3], [int]$command.x, [int]$command.y, [ref]$px, [ref]$py)) { continue }
      if ($command.kind -eq 'pen') {
        $handled = [AmbleInput]::Pen($id, [string]$command.phase, $px, $py, [int]$command.pressure, [int]$command.tiltX, [int]$command.tiltY, [bool]$command.barrel, [bool]$command.eraser)
      } else {
        $handled = [AmbleInput]::Touch($id, [int]$command.id, [string]$command.phase, $px, $py, [int]$command.pressure)
      }
      if (-not $handled) { Report-Unsupported ([string]$command.kind); continue }
      if (@('hover', 'move') -notcontains [string]$command.phase) { Report-Protected $id (Protected-Target 'mouse') }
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
        if ($target -is [array]) {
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
      $kinds = @('mouse', 'mouse-relative', 'pen', 'touch', 'key', 'text', 'wheel', 'release', 'release-all', 'unbind')
      if ($clean -and $kinds -contains $command.kind -and (Protected-Target $command.kind)) {
        if (@('mouse', 'mouse-relative', 'pen', 'touch', 'key', 'text', 'wheel') -contains $command.kind) {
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

/** Windows 10 1809 (build 17763) is the first release with the synthetic pointer API. */
const SYNTHETIC_POINTER_MIN_BUILD = 17763;

/**
 * The pointer modes this Windows host offers, from `os.release()` such as `10.0.19045`. Relative
 * motion is plain SendInput and needs nothing newer. Pen and touch need the synthetic pointer API,
 * so an older or unparseable release does not offer them; a release that parses but still cannot
 * create the device is caught at run time by the helper's `unsupported` notice.
 */
export function windowsPointerModes(release: string): StreamPointerMode[] {
  const match = /^10\.0\.(\d+)/.exec(release);
  const build = match ? Number(match[1]) : 0;
  return build >= SYNTHETIC_POINTER_MIN_BUILD ? ["relative", "pen", "touch"] : ["relative"];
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
  /** Pen or touch the helper reported it cannot create here; those events are then refused. */
  const unsupportedKinds = new Set<string>();
  const forgetHandlers = () => {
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
            const missing = /^unsupported (pen|touch)$/.exec(line);
            if (missing) unsupportedKinds.add(missing[1]!);
            const notice = /^(blocked|clear) (.+)$/.exec(line);
            if (notice) protectedNotices.get(notice[2]!)?.(notice[1] === "blocked");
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
      if (!pointerModeUsable(event, screenSessions.has(sessionId), unsupportedKinds))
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
}
