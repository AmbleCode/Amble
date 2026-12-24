import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

// The executable path is data in a child-only environment variable, never PowerShell source.
const script = `
$ErrorActionPreference='Stop';
Add-Type -AssemblyName System.Drawing;
$icon=$null;$bitmap=$null;$stream=$null;
try {
  $icon=[System.Drawing.Icon]::ExtractAssociatedIcon($env:AMBLE_STREAM_ICON_TARGET);
  if($null -eq $icon){exit 0}
  $bitmap=$icon.ToBitmap();$stream=New-Object System.IO.MemoryStream;
  $bitmap.Save($stream,[System.Drawing.Imaging.ImageFormat]::Png);
  if($stream.Length -gt 0 -and $stream.Length -le 24000){
    [Console]::Write([Convert]::ToBase64String($stream.ToArray()));
  }
} finally {
  if($stream){$stream.Dispose()}
  if($bitmap){$bitmap.Dispose()}
  if($icon){$icon.Dispose()}
}`;
const encodedScript = Buffer.from(script, "utf16le").toString("base64");

/** Windows shell associations can return a generic EXE icon; read its embedded icon instead. */
export async function extractWindowsExecutableIcon(path: string): Promise<string | null> {
  try {
    const { stdout } = await execute(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodedScript],
      {
        env: { ...process.env, AMBLE_STREAM_ICON_TARGET: path },
        windowsHide: true,
        timeout: 5_000,
        maxBuffer: 32_768,
        encoding: "utf8",
      },
    );
    const png = stdout.trim();
    if (png && png.length <= 32_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(png))
      return `data:image/png;base64,${png}`;
  } catch {
    // A missing helper or unreadable resource falls back to Electron's file icon.
  }
  return null;
}
