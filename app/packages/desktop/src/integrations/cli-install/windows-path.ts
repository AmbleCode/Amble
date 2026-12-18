// Puts the folder holding `amble.cmd` on the current user's PATH, the Windows counterpart of the
// shell rc line on macOS and Linux. Only HKCU\Environment is touched, never the machine PATH.
// `setx` and [Environment]::SetEnvironmentVariable are not used for the value: they truncate it or
// replace REG_EXPAND_SZ with its expansion. Uninstalling the command leaves the entry, as the other
// platforms leave their line.
import { execFile } from "node:child_process";
import path from "node:path";

export type UserPathType = "String" | "ExpandString";

export interface UserPathValue {
  value: string;
  type: UserPathType;
}

export interface UserPathStore {
  /** `null` when the user has no PATH value. Throws when it cannot be read as text. */
  read(): Promise<UserPathValue | null>;
  /** Writes only if the stored value is still `previous`; throws otherwise. */
  write(next: UserPathValue, previous: UserPathValue | null): Promise<void>;
  /** Tells running programs, Explorer included, that the environment changed. */
  notify(): Promise<void>;
}

export type UserPathOutcome = "added" | "present";

const PORTABLE_ENTRY = "%USERPROFILE%\\.local\\bin";

function comparable(entry: string, env: NodeJS.ProcessEnv): string {
  const variables = new Map(
    Object.entries(env).map(([name, value]) => [name.toLowerCase(), value ?? ""]),
  );
  return entry
    .trim()
    .replaceAll('"', "")
    .replace(/%([^%]+)%/g, (match, name: string) => variables.get(name.toLowerCase()) ?? match)
    .replaceAll("/", "\\")
    .replace(/\\+$/, "")
    .toLowerCase();
}

export async function addToUserPath(input: {
  store: UserPathStore;
  directory: string;
  env: NodeJS.ProcessEnv;
}): Promise<UserPathOutcome> {
  const { store, directory, env } = input;
  const current = await store.read();
  const wanted = comparable(directory, env);
  if (current?.value.split(";").some((entry) => comparable(entry, env) === wanted)) {
    return "present";
  }

  const type = current?.type ?? "ExpandString";
  // A REG_SZ value is not expanded by Windows, so it gets the folder itself.
  const profile = env.USERPROFILE;
  const isProfileBin =
    profile !== undefined && comparable(path.win32.join(profile, ".local", "bin"), env) === wanted;
  const entry = type === "ExpandString" && isProfileBin ? PORTABLE_ENTRY : directory;
  const existing = current?.value ?? "";
  const separator = existing === "" || existing.endsWith(";") ? "" : ";";

  await store.write({ value: `${existing}${separator}${entry}`, type }, current);
  // The value is saved; a missed broadcast only means signing in again before new terminals see it.
  await store.notify().catch(() => undefined);
  return "added";
}

// PowerShell reads and writes the raw registry value. Text crosses as base64 so no code page or
// quoting rule can change it. The scripts use single quotes only.
const OPEN_KEY = "$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)";

const READ_CURRENT = [
  "$ErrorActionPreference = 'Stop'",
  OPEN_KEY,
  "if ($null -eq $key) { throw 'The user environment key cannot be opened' }",
  "$exists = @($key.GetValueNames()) -contains 'Path'",
  "$type = $null",
  "$encoded = $null",
  "if ($exists) {",
  "  $type = [string]$key.GetValueKind('Path')",
  "  $raw = $key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)",
  "  if ($raw -isnot [string]) { throw 'The user PATH is not text' }",
  "  $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($raw))",
  "}",
];

export const READ_SCRIPT = [
  ...READ_CURRENT,
  "ConvertTo-Json -Compress @{ exists = $exists; type = $type; value = $encoded }",
].join("\n");

export const WRITE_SCRIPT = [
  ...READ_CURRENT,
  "$request = [Console]::In.ReadToEnd() | ConvertFrom-Json",
  "if (($encoded -cne $request.previousValue) -or ($type -cne $request.previousType)) {",
  "  throw 'The user PATH changed while it was being updated'",
  "}",
  "$next = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($request.value))",
  "$key.SetValue('Path', $next, [Microsoft.Win32.RegistryValueKind]$request.type)",
].join("\n");

// Removing a variable that does not exist changes nothing and still broadcasts WM_SETTINGCHANGE.
export const NOTIFY_SCRIPT =
  "[Environment]::SetEnvironmentVariable('AMBLE_PATH_REFRESH', $null, 'User')";

export type PowerShellRunner = (script: string, stdin: string) => Promise<string>;

function runPowerShell(script: string, stdin: string): Promise<string> {
  const executable = path.win32.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  return new Promise((resolve, reject) => {
    const child = execFile(
      executable,
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 30_000, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
    child.stdin?.end(stdin);
  });
}

const encode = (text: string) => Buffer.from(text, "utf8").toString("base64");

export function createRegistryUserPathStore(run: PowerShellRunner = runPowerShell): UserPathStore {
  return {
    async read() {
      const result = JSON.parse(await run(READ_SCRIPT, "")) as {
        exists?: unknown;
        type?: unknown;
        value?: unknown;
      };
      if (result.exists === false) return null;
      const { type, value } = result;
      if (
        result.exists !== true ||
        (type !== "String" && type !== "ExpandString") ||
        typeof value !== "string"
      ) {
        throw new Error("The user PATH could not be read as text");
      }
      return { type, value: Buffer.from(value, "base64").toString("utf8") };
    },
    async write(next, previous) {
      await run(
        WRITE_SCRIPT,
        JSON.stringify({
          value: encode(next.value),
          type: next.type,
          previousValue: previous ? encode(previous.value) : null,
          previousType: previous?.type ?? null,
        }),
      );
    },
    async notify() {
      await run(NOTIFY_SCRIPT, "");
    },
  };
}
