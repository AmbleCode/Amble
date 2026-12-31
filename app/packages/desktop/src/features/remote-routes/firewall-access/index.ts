import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

export interface FirewallAccessInput {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  executablePath: string;
  resourcesPath: string;
  run?: (file: string, args: string[], env: NodeJS.ProcessEnv) => Promise<void>;
}

// Paths travel through the environment, never as script text.
const ELEVATE = [
  "$ErrorActionPreference = 'Stop'",
  '$arguments = \'-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Action Add -Exe "{1}"\' -f $env:AMBLE_FIREWALL_SCRIPT, $env:AMBLE_FIREWALL_EXE',
  "Start-Process -FilePath $env:AMBLE_POWERSHELL -ArgumentList $arguments -Verb RunAs -WindowStyle Hidden -Wait",
].join("; ");

async function runHidden(file: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  await promisify(execFile)(file, args, { env, windowsHide: true });
}

/**
 * Asks Windows once for permission to add the private-network allow rule for this app. The host
 * notices the rule itself, so this only reports whether the request went through.
 */
export async function requestFirewallAccess(
  input: FirewallAccessInput,
): Promise<{ requested: boolean }> {
  if (input.platform !== "win32" || !input.isPackaged) return { requested: false };
  const powershell = path.win32.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  try {
    await (input.run ?? runHidden)(
      powershell,
      ["-NoProfile", "-NonInteractive", "-Command", ELEVATE],
      {
        ...process.env,
        AMBLE_POWERSHELL: powershell,
        AMBLE_FIREWALL_SCRIPT: path.win32.join(
          input.resourcesPath,
          "firewall",
          "apply-firewall.ps1",
        ),
        AMBLE_FIREWALL_EXE: input.executablePath,
      },
    );
    return { requested: true };
  } catch {
    // A declined permission request is an ordinary answer.
    return { requested: false };
  }
}
