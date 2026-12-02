import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

const NAME = /^[\w .()-]{1,100}$/;
const TICKS = /^\d{1,20}$/;

export interface PortListener {
  pid: number;
  name: string;
  started: string;
  canStop: boolean;
}

export interface InspectPortOptions {
  platform?: NodeJS.Platform;
  parentPid?: number;
  runPowerShell?: (script: string) => Promise<string>;
}

/**
 * Names-only listener inspection. The script never selects an executable path,
 * a command line or a user name; `canStop` only reports whether the OS owner is
 * this user and outside the caller's own process ancestry. Never leak more.
 */
export function buildInspectScript(port: number, parentPid: number): string {
  return `
      $ids=@(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique);
      if($ids.Count -ne 1){exit}; $target=Get-Process -Id $ids[0];
      $blocked=@(${parentPid}); $ancestor=${parentPid};
      for($i=0;$i -lt 32 -and $ancestor -gt 0;$i++){ $ancestor=(Get-CimInstance Win32_Process -Filter "ProcessId=$ancestor").ParentProcessId; $blocked+= $ancestor };
      $owner=Invoke-CimMethod -InputObject (Get-CimInstance Win32_Process -Filter "ProcessId=$($target.Id)") -MethodName GetOwnerSid;
      @{pid=$target.Id; name=$target.ProcessName; started=$target.StartTime.ToUniversalTime().Ticks.ToString(); canStop=($target.Id -gt 4 -and $target.Id -notin $blocked -and $owner.Sid -eq [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value)} | ConvertTo-Json -Compress`;
}

export function buildStopScript(port: number, expected: PortListener): string {
  return `
      $target=Get-Process -Id ${expected.pid}; $heldHandle=$target.Handle;
      if($target.StartTime.ToUniversalTime().Ticks.ToString() -ne '${expected.started}'){throw 'changed'};
      $owner=Invoke-CimMethod -InputObject (Get-CimInstance Win32_Process -Filter 'ProcessId=${expected.pid}') -MethodName GetOwnerSid;
      if($owner.Sid -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value){throw 'denied'};
      $ids=@(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique);
      if($ids.Count -ne 1 -or $ids[0] -ne ${expected.pid}){throw 'changed'};
      $target.Kill(); if(-not $target.WaitForExit(3000)){throw 'pending'}; $target.Dispose();`;
}

export function parsePortListener(raw: string): PortListener | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const item = value as Record<string, unknown>;
  if (
    !Number.isSafeInteger(item.pid) ||
    (item.pid as number) <= 0 ||
    typeof item.name !== "string" ||
    !NAME.test(item.name) ||
    typeof item.started !== "string" ||
    !TICKS.test(item.started)
  )
    return undefined;
  return {
    pid: item.pid as number,
    name: item.name,
    started: item.started,
    canStop: item.canStop === true,
  };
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
    { windowsHide: true, timeout: 6000, maxBuffer: 16384 },
  );
  return result.stdout.trim();
}

export async function inspectPortListener(
  port: number,
  options: InspectPortOptions = {},
): Promise<PortListener | undefined> {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32" || !Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  try {
    const raw = await (options.runPowerShell ?? defaultRunPowerShell)(
      buildInspectScript(port, options.parentPid ?? process.pid),
    );
    return parsePortListener(raw);
  } catch {
    return undefined;
  }
}

export async function stopPortListener(
  port: number,
  expected: PortListener,
  options: InspectPortOptions = {},
): Promise<void> {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32") throw new Error("NET_PORT_UNAVAILABLE");
  await (options.runPowerShell ?? defaultRunPowerShell)(buildStopScript(port, expected));
}
