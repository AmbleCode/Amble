import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { macInputHelperPath } from "./input-macos.js";

/**
 * Tells agent control when a person is using this computer (ADR-0165). A separate listen-only
 * helper reports real keyboard and mouse input; everything Amble injects is tagged and ignored.
 * Other software's injected input counts as a person. It reports no keys or positions.
 *
 * Failing is safe: if the watcher cannot start, or ends, the agent gets no input.
 */
export interface LocalInputWatch {
  /** True once real input is being watched. */
  start(listener: { input(): void; lost(): void }): Promise<boolean>;
  stop(): void;
}

type WatchProcess = ChildProcessByStdio<Writable, Readable, null>;

/**
 * Low-level hooks mark injected input, so ours is "injected and tagged". The last-input clock is a
 * backstop: input Windows saw that the hooks did not (a removed hook, an elevated window) also
 * counts as a person.
 */
export const WINDOWS_WATCH_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class AmbleWatch {
  delegate IntPtr Hook(int code, IntPtr message, IntPtr data);
  [StructLayout(LayoutKind.Sequential)] struct KEY { public uint vk; public uint scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int x; public int y; public uint mouseData; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUT { public uint size; public uint time; }
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, Hook hook, IntPtr module, uint thread);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG message, IntPtr hwnd, uint first, uint last);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUT info);
  [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
  static readonly IntPtr Marker = new IntPtr(0x414D424C);
  static int person;
  static int seen;
  static Hook keys = OnKey;
  static Hook mouse = OnMouse;
  static void Note(uint time, bool ours) {
    Interlocked.Exchange(ref seen, unchecked((int)time));
    if (!ours) Interlocked.Exchange(ref person, 1);
  }
  static IntPtr OnKey(int code, IntPtr message, IntPtr data) {
    if (code >= 0) {
      var key = (KEY)Marshal.PtrToStructure(data, typeof(KEY));
      Note(key.time, (key.flags & 0x10) != 0 && key.extra == Marker);
    }
    return CallNextHookEx(IntPtr.Zero, code, message, data);
  }
  static IntPtr OnMouse(int code, IntPtr message, IntPtr data) {
    if (code >= 0) {
      var event_ = (MOUSE)Marshal.PtrToStructure(data, typeof(MOUSE));
      Note(event_.time, (event_.flags & 0x01) != 0 && event_.extra == Marker);
    }
    return CallNextHookEx(IntPtr.Zero, code, message, data);
  }
  static uint LastInput() {
    var info = new LASTINPUT { size = 8 };
    return GetLastInputInfo(ref info) ? info.time : 0;
  }
  public static void Run() {
    var module = GetModuleHandle(null);
    seen = unchecked((int)LastInput());
    if (SetWindowsHookEx(13, keys, module, 0) == IntPtr.Zero || SetWindowsHookEx(14, mouse, module, 0) == IntPtr.Zero) {
      Console.Out.WriteLine("denied");
      return;
    }
    new Thread(() => { while (Console.In.ReadLine() != null) { } Environment.Exit(0); }) { IsBackground = true }.Start();
    new Thread(() => {
      while (true) {
        Thread.Sleep(50);
        uint last = LastInput();
        if (unchecked((int)(last - (uint)seen)) > 1000) { Note(last, false); }
        if (Interlocked.Exchange(ref person, 0) == 1) Console.Out.WriteLine("input");
      }
    }) { IsBackground = true }.Start();
    Console.Out.WriteLine("ready");
    MSG message;
    while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0) { }
  }
}
"@
[AmbleWatch]::Run()
`;

function spawnWatch(platform: NodeJS.Platform): WatchProcess | null {
  if (platform === "win32")
    return spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_WATCH_SCRIPT],
      { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
    );
  if (platform === "darwin")
    return spawn(macInputHelperPath(), ["--watch"], { stdio: ["pipe", "pipe", "ignore"] });
  return null;
}

export function createLocalInputWatch(options: {
  platform: NodeJS.Platform;
  spawnHelper?: () => WatchProcess | null;
  readyTimeoutMs?: number;
}): LocalInputWatch {
  const spawnHelper = options.spawnHelper ?? (() => spawnWatch(options.platform));
  let child: WatchProcess | null = null;
  let ready: Promise<boolean> | null = null;
  const stop = () => {
    const current = child;
    child = null;
    ready = null;
    try {
      current?.stdin.end();
    } catch {
      /* Already closed. */
    }
    current?.kill();
  };
  return {
    start(listener) {
      if (ready) return ready;
      let spawned: WatchProcess | null = null;
      try {
        spawned = spawnHelper();
      } catch {
        spawned = null;
      }
      // Not kept, so a later start can try again.
      if (!spawned) return Promise.resolve(false);
      const helper = spawned;
      child = helper;
      let settle!: (watching: boolean) => void;
      ready = new Promise<boolean>((resolve) => {
        settle = resolve;
      });
      let started = false;
      const ended = () => {
        clearTimeout(timer);
        // Settles a start that was stopped before the helper answered; later calls do nothing.
        settle(false);
        if (child !== helper) return;
        stop();
        if (started) listener.lost();
      };
      const timer = setTimeout(ended, options.readyTimeoutMs ?? 8_000);
      timer.unref?.();
      let output = "";
      helper.stdout.on("data", (chunk) => {
        if (child !== helper) return;
        output += String(chunk);
        const lines = output.split("\n");
        output = (lines.pop() ?? "").slice(-64);
        for (const line of lines.map((entry) => entry.trim())) {
          if (line === "ready") {
            started = true;
            clearTimeout(timer);
            settle(true);
          } else if (line === "input") listener.input();
          else if (line === "denied" || line === "lost") ended();
        }
      });
      helper.on("error", ended);
      helper.on("exit", ended);
      return ready;
    },
    stop,
  };
}
