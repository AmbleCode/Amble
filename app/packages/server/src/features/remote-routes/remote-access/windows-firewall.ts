import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

// Windows asks "allow public and private networks to access this app?" the first time a program
// without a firewall rule listens on the network. A desktop-managed host therefore stays off the
// network until a rule lets it in: the installer adds one, or the pairing screen offers to.

const RULES_KEY =
  "HKLM\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules";
const RECHECK_AFTER_MS = 3_000;

/** Reads the local rules as `reg export` text, which keeps non-ASCII paths intact. */
async function exportFirewallRules(): Promise<string> {
  const file = path.join(os.tmpdir(), `amble-firewall-${randomUUID()}.reg`);
  const reg = path.win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "reg.exe");
  try {
    await promisify(execFile)(reg, ["export", RULES_KEY, file, "/y"], {
      windowsHide: true,
      timeout: 10_000,
    });
    return await readFile(file, "utf16le");
  } finally {
    await rm(file, { force: true });
  }
}

function expand(value: string, env: NodeJS.ProcessEnv): string {
  const byName = new Map(Object.entries(env).map(([name, v]) => [name.toLowerCase(), v]));
  return value.replace(/%([^%]+)%/g, (match, name: string) => {
    return byName.get(name.toLowerCase()) ?? match;
  });
}

/** An enabled inbound allow rule for the program, with no block rule overriding it. */
export function firewallAllows(
  exported: string,
  program: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const wanted = program.toLowerCase();
  let allowed = false;
  for (const line of exported.split(/\r?\n/)) {
    const data = /^"[^"]*"="(v2\..*)"$/.exec(line)?.[1];
    if (!data) continue;
    const fields = new Map(
      data
        .replaceAll("\\\\", "\\")
        .split("|")
        .map((part) => {
          const at = part.indexOf("=");
          return [part.slice(0, at), part.slice(at + 1)] as const;
        }),
    );
    if (fields.get("Dir") !== "In" || fields.get("Active") !== "TRUE") continue;
    if (expand(fields.get("App") ?? "", env).toLowerCase() !== wanted) continue;
    if (fields.get("Action") === "Block") return false;
    if (fields.get("Action") === "Allow") allowed = true;
  }
  return allowed;
}

export interface FirewallGate {
  /** The last answer. Asking again after a few seconds also rereads the rules in the background. */
  blocked(): boolean;
  /** Reads the rules now; the host awaits this before it first listens. */
  refresh(): Promise<void>;
}

/**
 * Whether listening on the network would be stopped by Windows Firewall. Applies to the Windows
 * desktop app's host only. An unreadable rule list leaves the host listening, as it did before.
 */
export function createFirewallGate(input: {
  desktopManaged: boolean;
  enabled?: boolean;
  program?: string;
  read?: () => Promise<string>;
  now?: () => number;
}): FirewallGate {
  const enabled =
    input.enabled ??
    (input.desktopManaged && process.platform === "win32" && Boolean(process.versions.electron));
  const program = input.program ?? process.execPath;
  const read = input.read ?? exportFirewallRules;
  const now = input.now ?? Date.now;
  let blocked = false;
  let checkedAt: number | null = null;
  let reading: Promise<void> | null = null;
  const refresh = (): Promise<void> => {
    if (!enabled) return Promise.resolve();
    reading ??= read()
      .then((rules) => !firewallAllows(rules, program))
      .catch(() => false)
      .then((answer) => {
        blocked = answer;
        checkedAt = now();
        reading = null;
        return;
      });
    return reading;
  };
  return {
    refresh,
    blocked() {
      if (checkedAt === null || now() - checkedAt >= RECHECK_AFTER_MS) void refresh();
      return blocked;
    },
  };
}
