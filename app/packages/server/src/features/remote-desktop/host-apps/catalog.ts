import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { discoverMacApps } from "./macos.js";
import { discoverLinuxApps } from "./linux.js";
import {
  HOST_APPS_MAX,
  HOST_APPS_TOTAL_ICON_MAX_CHARS,
  HOST_APP_ICON_MAX_CHARS,
  type HostApp,
} from "@getpaseo/protocol/host-apps";

const execute = promisify(execFile);

const CATALOG_TTL_MS = 5 * 60_000;
const POWERSHELL_TIMEOUT_MS = 25_000;
const POWERSHELL_MAX_BUFFER = 4 * 1024 * 1024;
/** The script's own cap, below the protocol bound, so one pass stays bounded. */
const SCRIPT_APP_LIMIT = 250;

export interface HostAppsCatalog {
  supported: boolean;
  /** Set only when `supported` is false. */
  reason?: string;
  apps: HostApp[];
}

export type RunPowerShell = (script: string) => Promise<string>;

export interface ReadHostAppsCatalogOptions {
  platform?: NodeJS.Platform;
  runPowerShell?: RunPowerShell;
  discoverMac?: typeof discoverMacApps;
  discoverLinux?: typeof discoverLinuxApps;
}

export function supportsHostApps(platform: NodeJS.Platform = process.platform): boolean {
  return platform === "win32" || platform === "darwin" || platform === "linux";
}

/**
 * Enumerate the Start Menu shortcuts of the current user and the machine, resolve
 * their executable targets, and extract each target's 32x32 icon. The icon is
 * converted to a PNG data URL inside the same pass, so nothing but JSON crosses
 * the process boundary.
 *
 * Only `.exe` targets that still exist are listed; MSIX/Store entries without a
 * classic target are skipped rather than guessed at.
 */
export const WINDOWS_APP_CATALOG_SCRIPT = `
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;
Add-Type -AssemblyName System.Drawing;
$shell=New-Object -ComObject WScript.Shell;
$roots=@([Environment]::GetFolderPath('CommonStartMenu'),[Environment]::GetFolderPath('StartMenu'))|ForEach-Object{Join-Path $_ 'Programs'}|Where-Object{Test-Path -LiteralPath $_};
$seen=@{};$apps=New-Object System.Collections.ArrayList;
foreach($root in $roots){
  foreach($file in @(Get-ChildItem -LiteralPath $root -Filter *.lnk -Recurse -ErrorAction SilentlyContinue)){
    if($apps.Count -ge ${SCRIPT_APP_LIMIT}){break}
    try{
      $target=$shell.CreateShortcut($file.FullName).TargetPath;
      if(-not $target){continue}
      if([IO.Path]::GetExtension($target).ToLowerInvariant() -ne '.exe'){continue}
      if(-not (Test-Path -LiteralPath $target -PathType Leaf)){continue}
      $key=$target.ToLowerInvariant();
      if($seen.ContainsKey($key)){continue}
      $seen[$key]=$true;
      $name=($file.BaseName -replace '\\s*-\\s*Shortcut$','').Trim();
      if(-not $name){continue}
      $icon=$null;
      try{
        $ico=[System.Drawing.Icon]::ExtractAssociatedIcon($target);
        if($null -ne $ico){
          $bmp=$ico.ToBitmap();$ms=New-Object System.IO.MemoryStream;
          $bmp.Save($ms,[System.Drawing.Imaging.ImageFormat]::Png);
          $icon='data:image/png;base64,'+[Convert]::ToBase64String($ms.ToArray());
          $ms.Dispose();$bmp.Dispose();$ico.Dispose()
        }
      }catch{$icon=$null}
      [void]$apps.Add([pscustomobject]@{name=$name;target=$target;icon=$icon})
    }catch{}
  }
}
ConvertTo-Json -InputObject @($apps) -Depth 3 -Compress
`;

/** Stable handle for one executable path; not a path itself. */
export function hostAppId(target: string): string {
  let hash = 5381;
  const normalized = target.trim().toLowerCase();
  for (let index = 0; index < normalized.length; index += 1) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(index)) >>> 0;
  }
  return `app-${hash.toString(16)}`;
}

function normalizeIcon(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const icon = value.trim();
  if (!icon.startsWith("data:image/png;base64,")) return undefined;
  if (icon.length > HOST_APP_ICON_MAX_CHARS) return undefined;
  return icon;
}

/**
 * Parse one PowerShell catalog pass. Accepts a single object or an array,
 * de-duplicates by target, bounds every field and enforces the response's total
 * icon budget (later apps keep their names and lose only the icon).
 */
export function parseWindowsAppCatalog(raw: string): HostApp[] {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  let items: unknown[] = [];
  if (Array.isArray(value)) items = value;
  else if (value && typeof value === "object") items = [value];
  const seen = new Set<string>();
  const apps: HostApp[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name.trim().slice(0, 200) : "";
    const target = typeof record.target === "string" ? record.target.trim().slice(0, 500) : "";
    if (!name || !target) continue;
    const key = target.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    apps.push({ id: hostAppId(target), name, target, iconDataUrl: normalizeIcon(record.icon) });
    if (apps.length >= HOST_APPS_MAX) break;
  }
  apps.sort((left, right) => left.name.localeCompare(right.name));

  let iconChars = 0;
  return apps.map((app) => {
    if (!app.iconDataUrl) return app;
    if (iconChars + app.iconDataUrl.length > HOST_APPS_TOTAL_ICON_MAX_CHARS) {
      const { iconDataUrl: _dropped, ...rest } = app;
      return rest;
    }
    iconChars += app.iconDataUrl.length;
    return app;
  });
}

async function defaultRunPowerShell(script: string): Promise<string> {
  const result = await execute(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(`$ErrorActionPreference='Stop'; ${script}`, "utf16le").toString("base64"),
    ],
    { windowsHide: true, timeout: POWERSHELL_TIMEOUT_MS, maxBuffer: POWERSHELL_MAX_BUFFER },
  );
  return result.stdout;
}

const cache = new Map<NodeJS.Platform, { expiresAt: number; value: HostAppsCatalog }>();
const inFlight = new Map<NodeJS.Platform, Promise<HostAppsCatalog>>();

/** Tests only: drop the cached catalog so the next read runs the enumerator. */
export function clearHostAppsCache(): void {
  cache.clear();
  inFlight.clear();
}

/**
 * The host's installed-application catalog, cached briefly because one pass
 * resolves shortcuts and extracts icons. Concurrent callers share one pass.
 * Failures are not cached, so Retry actually retries.
 */
export async function readHostAppsCatalog(
  options: ReadHostAppsCatalogOptions = {},
): Promise<HostAppsCatalog> {
  const platform = options.platform ?? process.platform;
  if (!supportsHostApps(platform)) {
    return {
      supported: false,
      reason: "App browsing is not available on this host yet.",
      apps: [],
    };
  }
  const now = Date.now();
  const cached = cache.get(platform);
  if (cached && cached.expiresAt > now) return cached.value;
  const pending = inFlight.get(platform);
  if (pending) return pending;
  const runPowerShell = options.runPowerShell ?? defaultRunPowerShell;
  const pass = (async () => {
    try {
      const signal = AbortSignal.timeout(POWERSHELL_TIMEOUT_MS);
      let apps: HostApp[];
      if (platform === "darwin") {
        apps = await (options.discoverMac ?? discoverMacApps)(signal);
      } else if (platform === "linux") {
        apps = await (options.discoverLinux ?? discoverLinuxApps)(signal);
      } else {
        apps = parseWindowsAppCatalog(await runPowerShell(WINDOWS_APP_CATALOG_SCRIPT));
      }
      const value: HostAppsCatalog = { supported: true, apps };
      cache.set(platform, { expiresAt: Date.now() + CATALOG_TTL_MS, value });
      return value;
    } catch {
      return {
        supported: false,
        reason: "The host could not list its installed applications.",
        apps: [],
      };
    } finally {
      inFlight.delete(platform);
    }
  })();
  inFlight.set(platform, pass);
  return pass;
}
