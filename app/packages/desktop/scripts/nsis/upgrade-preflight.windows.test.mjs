import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ps = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);
const source = readFileSync(
  fileURLToPath(new URL("./upgrade-preflight.ps1", import.meta.url)),
  "utf8",
);
const windowCloser = [...source.matchAll(/Add-Type -TypeDefinition @'\r?\n([\s\S]*?)\r?\n'@/g)]
  .map((match) => match[1])
  .find((block) => block.includes("LyreInstallerWindows"));

test(
  "Win32 close reaches visible and hidden desktop windows while leaving an owned modal open",
  { skip: process.platform !== "win32" },
  async () => {
    assert.ok(windowCloser, "installer window selector must be present");
    const root = mkdtempSync(path.join(os.tmpdir(), "lyre-installer-windows-"));
    const ready = path.join(root, "ready.txt");
    const closed = path.join(root, "closed.txt");
    const host = path.join(root, "host.ps1");
    const probe = path.join(root, "probe.ps1");
    const fixture = `
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
public static class WindowFixture {
  private delegate IntPtr Procedure(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  private static Procedure procedure = Handle;
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] private struct WindowClass {
    public uint size, style; public Procedure callback; public int classExtra, windowExtra;
    public IntPtr instance, icon, cursor, background; public string menu, name; public IntPtr smallIcon;
  }
  [StructLayout(LayoutKind.Sequential)] private struct Message {
    public IntPtr window; public uint message; public IntPtr wParam, lParam; public uint time; public int x, y; public uint privateValue;
  }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern ushort RegisterClassEx(ref WindowClass value);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern IntPtr CreateWindowEx(uint extra, string type, string title, uint style, int x, int y, int width, int height, IntPtr owner, IntPtr menu, IntPtr instance, IntPtr parameter);
  [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
  [DllImport("user32.dll")] private static extern bool EnableWindow(IntPtr window, bool enabled);
  [DllImport("user32.dll")] private static extern int GetMessage(out Message value, IntPtr window, uint min, uint max);
  [DllImport("user32.dll")] private static extern bool TranslateMessage(ref Message value);
  [DllImport("user32.dll")] private static extern IntPtr DispatchMessage(ref Message value);
  [DllImport("user32.dll")] private static extern IntPtr DefWindowProc(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr window);
  private static string closedPath;
  private static IntPtr firstWindow, secondWindow, hiddenWindow, disabledWindow, modalWindow;
  private static IntPtr Handle(IntPtr window, uint message, IntPtr wParam, IntPtr lParam) {
    if (message == 0x0010) { DestroyWindow(window); return IntPtr.Zero; }
    if (message == 0x0002) {
      var name = window == firstWindow ? "first" : window == secondWindow ? "second" : window == hiddenWindow ? "hidden" : window == disabledWindow ? "disabled" : window == modalWindow ? "modal" : "unknown";
      File.AppendAllText(closedPath, name + "\\n");
    }
    return DefWindowProc(window, message, wParam, lParam);
  }
  public static void Run(string readyPath, string resultPath) {
    closedPath = resultPath;
    var type = new WindowClass { size = (uint)Marshal.SizeOf(typeof(WindowClass)), callback = procedure, name = "Chrome_WidgetWin_1" };
    if (RegisterClassEx(ref type) == 0) throw new Exception("Window fixture class registration failed");
    const uint visible = 0x10000000, overlapped = 0x00CF0000, popup = 0x80000000;
    var first = CreateWindowEx(0, type.name, "first", visible | overlapped, -3000, -3000, 300, 200, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    var second = CreateWindowEx(0, type.name, "second", visible | overlapped, -3000, -3000, 300, 200, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    var hidden = CreateWindowEx(0, type.name, "hidden", overlapped, -3000, -3000, 300, 200, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    var disabled = CreateWindowEx(0, type.name, "disabled", visible | overlapped, -3000, -3000, 300, 200, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    var modal = CreateWindowEx(0, type.name, "modal", visible | popup, -3000, -3000, 200, 100, disabled, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    if (first == IntPtr.Zero || second == IntPtr.Zero || hidden == IntPtr.Zero || disabled == IntPtr.Zero || modal == IntPtr.Zero) throw new Exception("Window fixture creation failed");
    firstWindow = first; secondWindow = second; hiddenWindow = hidden; disabledWindow = disabled; modalWindow = modal;
    ShowWindow(first, 5); ShowWindow(second, 5); ShowWindow(disabled, 5); ShowWindow(modal, 5);
    EnableWindow(disabled, false);
    File.WriteAllText(readyPath, System.Diagnostics.Process.GetCurrentProcess().Id.ToString());
    Message message;
    while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref message); DispatchMessage(ref message); }
  }
}`;
    writeFileSync(
      host,
      `Add-Type -TypeDefinition @'\n${fixture}\n'@\n[WindowFixture]::Run('${ready.replaceAll("'", "''")}', '${closed.replaceAll("'", "''")}')\n`,
    );
    writeFileSync(
      probe,
      `Add-Type -TypeDefinition @'\n${windowCloser}\n'@\n[LyreInstallerWindows]::HasDesktopWindows([uint32]$args[0])\n[LyreInstallerWindows]::HasOpenDesktopWindows([uint32]$args[0])\n[LyreInstallerWindows]::CloseDesktopWindows([uint32]$args[0])\nStart-Sleep -Milliseconds 500\n[LyreInstallerWindows]::HasOpenDesktopWindows([uint32]$args[0])\n`,
    );
    const child = spawn(ps, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", host], {
      windowsHide: true,
      stdio: "ignore",
    });
    try {
      const deadline = Date.now() + 10000;
      while (!existsSync(ready) && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.ok(existsSync(ready), "fixture windows started");
      const pid = Number(readFileSync(ready, "utf8"));
      const wrong = spawnSync(
        ps,
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", probe, String(process.pid)],
        { encoding: "utf8", timeout: 10000, windowsHide: true },
      );
      assert.equal(wrong.status, 0, wrong.stderr);
      assert.equal(wrong.stdout.trim().replaceAll("\r", ""), "False\nFalse\n0\nFalse");
      const right = spawnSync(
        ps,
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", probe, String(pid)],
        { encoding: "utf8", timeout: 10000, windowsHide: true },
      );
      assert.equal(right.status, 0, right.stderr);
      assert.equal(right.stdout.trim().replaceAll("\r", ""), "True\nTrue\n3\nTrue");
      await new Promise((resolve) => setTimeout(resolve, 500));
      assert.deepEqual(readFileSync(closed, "utf8").trim().split(/\r?\n/).sort(), [
        "first",
        "hidden",
        "second",
      ]);
    } finally {
      if (child.exitCode === null) {
        const exited = new Promise((resolve) => child.once("exit", resolve));
        child.kill();
        await exited;
      }
      assert.equal(path.resolve(path.dirname(root)), path.resolve(os.tmpdir()));
      assert.match(path.basename(root), /^lyre-installer-windows-/);
      rmSync(root, { recursive: true, force: true });
    }
  },
);
