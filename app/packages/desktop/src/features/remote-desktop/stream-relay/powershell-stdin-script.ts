import { spawn, type SpawnOptions } from "node:child_process";

/**
 * Windows refuses a command line over 32,767 characters, and Node reports it as
 * `ENAMETOOLONG` before the process exists. A helper script therefore travels on
 * stdin: PowerShell reads it as one base64 line and dot-sources it, leaving every
 * later line for the script itself to read from `[Console]::In`.
 */
export const STDIN_SCRIPT_BOOTSTRAP =
  ". ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine()))))";

export function spawnPowerShellStdinScript(
  script: string,
  options: SpawnOptions,
  spawnProcess: typeof spawn = spawn,
) {
  const child = spawnProcess(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", STDIN_SCRIPT_BOOTSTRAP],
    options,
  );
  child.stdin?.write(`${Buffer.from(script, "utf8").toString("base64")}\n`);
  return child;
}
