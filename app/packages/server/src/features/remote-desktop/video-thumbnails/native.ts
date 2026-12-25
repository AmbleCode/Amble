import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";

const execute = promisify(execFile);
export const MAX_THUMBNAIL_BYTES = 128 * 1024;
export const THUMBNAIL_TIMEOUT_MS = 8_000;

// Paths are child-only environment data, never interpolated into executable source.
// THUMBNAILONLY prevents a generic file icon from becoming a purported video frame.
const windowsScript = `
$ErrorActionPreference='Stop';
[System.Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal';
Add-Type -AssemblyName System.Drawing;
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
public static class AmbleVideoPoster {
  [StructLayout(LayoutKind.Sequential)] public struct Size { public int Width; public int Height; }
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ImageFactory { [PreserveSig] int GetImage(Size size, uint flags, out IntPtr bitmap); }
  [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=true)]
  static extern int SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, out ImageFactory factory);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
  public static string Read(string path) {
    ImageFactory factory=null; IntPtr bitmap=IntPtr.Zero;
    try {
      Guid iid=new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
      if(SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out factory)<0) return null;
      Size size=new Size { Width=320, Height=320 };
      // Consult the Shell cache before permitting a background extraction.
      int result=factory.GetImage(size, 0x08 | 0x10, out bitmap);
      if(result<0) {
        if(bitmap!=IntPtr.Zero) { DeleteObject(bitmap); bitmap=IntPtr.Zero; }
        result=factory.GetImage(size, 0x08, out bitmap);
      }
      if(result<0 || bitmap==IntPtr.Zero) return null;
      using(Bitmap image=Image.FromHbitmap(bitmap)) {
        if(image.Width>320 || image.Height>320) return null;
        using(MemoryStream output=new MemoryStream()) {
          image.Save(output, ImageFormat.Png);
          if(output.Length>131072) return null;
          return Convert.ToBase64String(output.ToArray());
        }
      }
    } finally {
      if(bitmap!=IntPtr.Zero) DeleteObject(bitmap);
      if(factory!=null) Marshal.FinalReleaseComObject(factory);
    }
  }
}
'@;
[Console]::Write([AmbleVideoPoster]::Read($env:AMBLE_VIDEO_POSTER_PATH));
`;

export function supportsVideoThumbnails(): boolean {
  return process.platform === "win32" || process.platform === "darwin";
}

/** One native poster, no player, scene scan, transcoding or third-party codec bundle. */
export async function extractVideoThumbnail(
  pinnedPath: string,
  outputDirectory: string,
  signal: AbortSignal,
): Promise<Buffer | null> {
  const options = {
    signal,
    timeout: THUMBNAIL_TIMEOUT_MS,
    maxBuffer: 200_000,
    windowsHide: true,
    encoding: "utf8" as const,
  };
  if (process.platform === "win32") {
    const { stdout } = await execute(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-STA",
        "-EncodedCommand",
        Buffer.from(windowsScript, "utf16le").toString("base64"),
      ],
      { ...options, env: { ...process.env, AMBLE_VIDEO_POSTER_PATH: pinnedPath } },
    );
    const encoded = stdout.trim();
    return encoded && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
      ? Buffer.from(encoded, "base64")
      : null;
  }
  if (process.platform === "darwin") {
    await execute(
      "/usr/bin/nice",
      ["-n", "10", "/usr/bin/qlmanage", "-t", "-s", "320", "-o", outputDirectory, pinnedPath],
      options,
    );
    const imagePath = join(outputDirectory, `${basename(pinnedPath)}.png`);
    if ((await stat(imagePath)).size > MAX_THUMBNAIL_BYTES) return null;
    return readFile(imagePath);
  }
  return null;
}
