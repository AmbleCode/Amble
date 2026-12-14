import { spawn } from "node:child_process";
import path from "node:path";
import type { Rect } from "./redact.js";

/**
 * Asks the operating system which control has focus and where password fields are.
 * Every answer fails closed: no answer about focus means nothing is read, and a window
 * whose fields cannot be checked is blacked out whole.
 */
export interface FocusFacts {
  pid: number;
  app: string;
  password: boolean;
  /** macOS secure keyboard entry is on. */
  secureInput: boolean;
}

export interface GuardWindow {
  id: number;
  pid: number;
}

export interface Guard {
  focus(): Promise<FocusFacts>;
  /** By window id: password field rectangles, or null when the window could not be checked. */
  passwords(windows: readonly GuardWindow[]): Promise<Map<number, Rect[] | null>>;
}

/** Runs a helper and returns its output lines, including the ones printed before a timeout. */
export type HelperRunner = (
  command: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<{ lines: string[]; ok: boolean }>;

const FOCUS_TIMEOUT_MS = 8_000;
const SCAN_TIMEOUT_MS = 15_000;
const MAX_OUTPUT = 1_000_000;

export const runHelper: HelperRunner = (command, args, timeoutMs) =>
  new Promise((resolve) => {
    let output = "";
    // Ends with "close" however it ends: exit, failure to start, or the time limit.
    const child = spawn(command, [...args], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      timeout: timeoutMs,
    });
    child.stdout.on("data", (chunk: Buffer) => {
      if (output.length < MAX_OUTPUT) output += chunk.toString("utf8");
    });
    child.on("error", () => undefined);
    child.once("close", (code) => {
      const ok = code === 0;
      const lines = output.split(/\r?\n/u);
      // A helper that was stopped may have left half a line.
      if (!ok) lines.pop();
      resolve({ lines: lines.filter(Boolean), ok });
    });
  });

const WINDOWS_PREAMBLE = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Amble -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][Amble.Dpi]::SetProcessDPIAware()
$automation = [System.Windows.Automation.AutomationElement]
`;

export const WINDOWS_FOCUS_SCRIPT = `${WINDOWS_PREAMBLE}
$element = $automation::FocusedElement
$id = $element.Current.ProcessId
$name = (Get-Process -Id $id).ProcessName
@{ pid = $id; app = $name; password = [bool]$element.Current.IsPassword } | ConvertTo-Json -Compress
`;

/** Chromium builds its accessibility tree on first request, so every window is asked twice. */
export function windowsScanScript(handles: readonly number[]): string {
  const list = handles.filter((handle) => Number.isSafeInteger(handle) && handle > 0).join(",");
  return `${WINDOWS_PREAMBLE}
$isPassword = New-Object System.Windows.Automation.PropertyCondition($automation::IsPasswordProperty, $true)
$scope = [System.Windows.Automation.TreeScope]::Subtree
$handles = @(${list})
foreach ($handle in $handles) {
  try { [void]$automation::FromHandle([IntPtr]$handle).FindAll($scope, $isPassword) } catch {}
}
Start-Sleep -Milliseconds 400
foreach ($handle in $handles) {
  try {
    $rects = @()
    foreach ($field in $automation::FromHandle([IntPtr]$handle).FindAll($scope, $isPassword)) {
      $r = $field.Current.BoundingRectangle
      if (-not $r.IsEmpty) { $rects += ,@([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height) }
    }
    [Console]::Out.WriteLine((ConvertTo-Json -Compress -Depth 4 -InputObject @{ id = $handle; rects = @($rects) }))
  } catch {
    [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ id = $handle; failed = $true }))
  }
  [Console]::Out.Flush()
}
`;
}

function powershellPath(): string {
  return path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
}

function powershellArgs(script: string): string[] {
  return [
    "-NoProfile",
    "-NonInteractive",
    "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64"),
  ];
}

function parseJson(line: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(line) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function parseFocus(lines: readonly string[]): FocusFacts {
  const record = parseJson(lines.at(-1) ?? "");
  if (
    !record ||
    typeof record.pid !== "number" ||
    typeof record.app !== "string" ||
    !record.app ||
    typeof record.password !== "boolean"
  )
    throw new Error("SCREEN_ASK_GUARD_UNAVAILABLE");
  return {
    pid: record.pid,
    app: record.app,
    password: record.password,
    secureInput: record.secureInput === true,
  };
}

function parseRect(value: unknown): Rect | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  if (!value.every((part) => typeof part === "number" && Number.isFinite(part))) return null;
  const [x, y, width, height] = value as number[];
  return { x: x!, y: y!, width: width!, height: height! };
}

/** `keys` maps each requested window id to the id the helper reports (window or process). */
export function parseScan(
  lines: readonly string[],
  keys: ReadonlyMap<number, number>,
): Map<number, Rect[] | null> {
  const reported = new Map<number, Rect[] | null>();
  for (const line of lines) {
    const record = parseJson(line);
    if (!record || typeof record.id !== "number") continue;
    if (record.failed === true || !Array.isArray(record.rects)) {
      reported.set(record.id, null);
      continue;
    }
    const rects = record.rects.map(parseRect);
    reported.set(record.id, rects.every(Boolean) ? (rects as Rect[]) : null);
  }
  return new Map([...keys].map(([windowId, key]) => [windowId, reported.get(key) ?? null]));
}

export function createWindowsGuard(run: HelperRunner = runHelper): Guard {
  return {
    async focus() {
      const result = await run(
        powershellPath(),
        powershellArgs(WINDOWS_FOCUS_SCRIPT),
        FOCUS_TIMEOUT_MS,
      );
      if (!result.ok) throw new Error("SCREEN_ASK_GUARD_UNAVAILABLE");
      return parseFocus(result.lines);
    },
    async passwords(windows) {
      if (!windows.length) return new Map();
      const result = await run(
        powershellPath(),
        powershellArgs(windowsScanScript(windows.map((window) => window.id))),
        SCAN_TIMEOUT_MS,
      );
      return parseScan(result.lines, new Map(windows.map((window) => [window.id, window.id])));
    },
  };
}

export function createMacGuard(helper: string, run: HelperRunner = runHelper): Guard {
  return {
    async focus() {
      const result = await run(helper, ["focus"], FOCUS_TIMEOUT_MS);
      if (!result.ok) throw new Error("SCREEN_ASK_GUARD_UNAVAILABLE");
      return parseFocus(result.lines);
    },
    async passwords(windows) {
      if (!windows.length) return new Map();
      const pids = [...new Set(windows.map((window) => String(window.pid)))];
      const result = await run(helper, ["passwords", ...pids], SCAN_TIMEOUT_MS);
      return parseScan(result.lines, new Map(windows.map((window) => [window.id, window.pid])));
    },
  };
}
