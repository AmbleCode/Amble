import { execFile } from "node:child_process";

export interface WindowsCursorImage {
  width: number;
  height: number;
  hotspotX: number;
  hotspotY: number;
  png: string;
}

// Read only the system arrow resource. The fixed helper never captures desktop
// pixels, changes the cursor, injects input or reads a path supplied by a client.
const CURSOR_IMAGE_SCRIPT = `
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
public static class AmbleCursorImage {
  [StructLayout(LayoutKind.Sequential)] public struct Info {
    public bool icon; public int x; public int y; public IntPtr mask; public IntPtr color;
  }
  [StructLayout(LayoutKind.Sequential)] public struct BitmapInfo {
    public int type, width, height, stride; public short planes, bits; public IntPtr data;
  }
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr LoadCursor(IntPtr instance, IntPtr name);
  [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr cursor, out Info info);
  [DllImport("gdi32.dll")] static extern int GetObject(IntPtr bitmap, int size, out BitmapInfo info);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr value);
  [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr dc, int x, int y, IntPtr icon, int width, int height, uint step, IntPtr brush, uint flags);
  public static void Read() {
    var previous = SetThreadDpiAwarenessContext(new IntPtr(-4));
    try {
      var cursor = LoadCursor(IntPtr.Zero, new IntPtr(32512));
      Info info;
      if (cursor == IntPtr.Zero || !GetIconInfo(cursor, out info)) return;
      try {
        BitmapInfo bitmap;
        if (GetObject(info.color != IntPtr.Zero ? info.color : info.mask, Marshal.SizeOf(typeof(BitmapInfo)), out bitmap) == 0) return;
        int width = bitmap.width, height = info.color != IntPtr.Zero ? bitmap.height : bitmap.height / 2;
        if (width < 1 || width > 256 || height < 1 || height > 256) return;
        using (var image = new Bitmap(width, height, System.Drawing.Imaging.PixelFormat.Format32bppArgb)) {
          using (var graphics = Graphics.FromImage(image)) {
            graphics.Clear(Color.Transparent);
            var dc = graphics.GetHdc();
            try { if (!DrawIconEx(dc, 0, 0, cursor, width, height, 0, IntPtr.Zero, 3)) return; }
            finally { graphics.ReleaseHdc(dc); }
          }
          using (var bytes = new MemoryStream()) {
            image.Save(bytes, System.Drawing.Imaging.ImageFormat.Png);
            Console.Write(width + "," + height + "," + info.x + "," + info.y + "," + Convert.ToBase64String(bytes.ToArray()));
          }
        }
      } finally {
        if (info.color != IntPtr.Zero) DeleteObject(info.color);
        if (info.mask != IntPtr.Zero) DeleteObject(info.mask);
      }
    } finally { SetThreadDpiAwarenessContext(previous); }
  }
}
'@ -ReferencedAssemblies System.Drawing
[AmbleCursorImage]::Read()
`;

function parseCursorImage(output: string): WindowsCursorImage | null {
  const [widthText, heightText, xText, yText, png, ...extra] = output.trim().split(",");
  const [width, height, hotspotX, hotspotY] = [widthText, heightText, xText, yText].map(Number);
  if (
    extra.length ||
    ![width, height, hotspotX, hotspotY].every(Number.isInteger) ||
    width! < 1 ||
    width! > 256 ||
    height! < 1 ||
    height! > 256 ||
    hotspotX! < 0 ||
    hotspotX! >= width! ||
    hotspotY! < 0 ||
    hotspotY! >= height! ||
    !png ||
    png.length > 100_000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(png)
  )
    return null;
  const bytes = Buffer.from(png, "base64");
  if (
    bytes.length < 24 ||
    bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
    bytes.readUInt32BE(16) !== width ||
    bytes.readUInt32BE(20) !== height
  )
    return null;
  return { width: width!, height: height!, hotspotX: hotspotX!, hotspotY: hotspotY!, png };
}

export function readWindowsCursorImage(signal?: AbortSignal): Promise<WindowsCursorImage | null> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", CURSOR_IMAGE_SCRIPT],
      { windowsHide: true, timeout: 3000, maxBuffer: 128 * 1024, ...(signal ? { signal } : {}) },
      (error, stdout) => resolve(error ? null : parseCursorImage(stdout)),
    );
  });
}

/** Fixed, read-only host probe. No input, window names or desktop pixels are read. */
const MOUSE_PRESENT_SCRIPT = `
Add-Type @'
using System.Runtime.InteropServices;
public static class AmbleMousePresent {
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
}
'@
[Console]::Out.Write([AmbleMousePresent]::GetSystemMetrics(19));
`;

export function windowsNeedsCursorOverlay(signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", MOUSE_PRESENT_SCRIPT],
      { windowsHide: true, timeout: 3000, maxBuffer: 1024, ...(signal ? { signal } : {}) },
      (error, stdout) => resolve(!error && stdout.trim() === "0"),
    );
  });
}

interface Display {
  id: number;
  scaleFactor?: number;
  bounds: { x: number; y: number; width: number; height: number };
}

export type DesktopCursorOverlay =
  | { visible: false }
  | { visible: true; x: number; y: number; screenWidth: number };

/** Normalize only the actual pointer inside the exact selected OS display. */
export function desktopCursorOverlay(
  displayId: string,
  displays: readonly Display[],
  point: { x: number; y: number },
): DesktopCursorOverlay {
  const display = displays.find((candidate) => String(candidate.id) === displayId);
  if (!display || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return { visible: false };
  const { x, y, width, height } = display.bounds;
  const scaleFactor = display.scaleFactor ?? 1;
  if (
    ![x, y, width, height, scaleFactor].every(Number.isFinite) ||
    width <= 0 ||
    width > 65536 ||
    height <= 0 ||
    scaleFactor <= 0 ||
    scaleFactor > 8 ||
    width * scaleFactor > 65536 ||
    point.x < x ||
    point.y < y ||
    point.x >= x + width ||
    point.y >= y + height
  )
    return { visible: false };
  return {
    visible: true,
    x: (point.x - x) / width,
    y: (point.y - y) / height,
    screenWidth: width * scaleFactor,
  };
}
