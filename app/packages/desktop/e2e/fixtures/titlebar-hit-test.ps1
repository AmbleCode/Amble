param([string]$WindowHandle, [int]$X, [int]$Y)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TitlebarHitTest {
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr window, ref Point point);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
  public static int Read(long handle, int x, int y) {
    var window = new IntPtr(handle);
    var point = new Point { X = x, Y = y };
    if (!ClientToScreen(window, ref point)) throw new Exception("ClientToScreen failed");
    var position = new IntPtr((point.Y << 16) | (point.X & 0xffff));
    IntPtr result;
    if (SendMessageTimeout(window, 0x84, IntPtr.Zero, position, 2, 2000, out result) == IntPtr.Zero)
      throw new Exception("WM_NCHITTEST timed out");
    return result.ToInt32();
  }
}
'@
[TitlebarHitTest]::Read([long]$WindowHandle, $X, $Y)
