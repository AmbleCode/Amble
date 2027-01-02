import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { LocalModelGpu } from "@getpaseo/protocol/local-model-recommendation";

/**
 * Reads the graphics memory of the computer running the daemon, using only what the operating
 * system and the graphics driver already provide. A value that cannot be read stays absent:
 * nothing here is inferred from a card's name or capped 32-bit fields.
 */

/** Injectable so tests never depend on the graphics hardware running them. */
export interface GraphicsProbeEnvironment {
  platform?: string;
  /** Resolves with stdout, or rejects when the program is missing or fails. */
  run?: (command: string, args: string[]) => Promise<string>;
  readText?: (path: string) => Promise<string>;
  listDirectory?: (path: string) => Promise<string[]>;
  systemRoot?: string;
}

type Probe = Required<Omit<GraphicsProbeEnvironment, "platform">>;

const PROBE_TIMEOUT_MS = 8000;
const LINUX_DRM_ROOT = "/sys/class/drm";

const VENDOR_BY_PCI_ID: Record<string, string> = {
  "10de": "NVIDIA",
  "1002": "AMD",
  "8086": "Intel",
};

/**
 * `qwMemorySize` is the driver's 64-bit dedicated memory. Win32_VideoController is consulted only
 * to drop registry entries left behind by cards that are no longer present; its own AdapterRAM
 * is 32-bit and is never read.
 */
const WINDOWS_SCRIPT = [
  "$ErrorActionPreference='SilentlyContinue'",
  "$present=@(Get-CimInstance Win32_VideoController | ForEach-Object { $_.PNPDeviceID })",
  "$rows=@(Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' | ForEach-Object {",
  "$id=$_.MatchingDeviceId",
  "if ($id -like 'PCI\\*' -and ($present | Where-Object { $_ -like ($id + '*') })) {",
  "[pscustomobject]@{ name=$_.DriverDesc; id=$id; bytes=$_.'HardwareInformation.qwMemorySize' }",
  "}",
  "})",
  "ConvertTo-Json -Compress -InputObject $rows",
].join("\n");

const execFileAsync = promisify(execFile);

async function runProgram(command: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(command, args, {
    timeout: PROBE_TIMEOUT_MS,
    windowsHide: true,
    maxBuffer: 256 * 1024,
  });
  return String(stdout);
}

function vendorFromDeviceId(deviceId: string): string | undefined {
  const match = /ven_([0-9a-f]{4})/i.exec(deviceId);
  return match ? VENDOR_BY_PCI_ID[match[1].toLowerCase()] : undefined;
}

function gpu(name: string, vendor: string | undefined, memoryBytes: number): LocalModelGpu {
  return {
    name: name.trim().slice(0, 200) || `${vendor ?? "Unknown"} graphics`,
    ...(vendor ? { vendor } : {}),
    ...(Number.isSafeInteger(memoryBytes) && memoryBytes > 0 ? { memoryBytes } : {}),
  };
}

async function readWindows(probe: Probe): Promise<LocalModelGpu[]> {
  const powershell = join(
    probe.systemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const output = await probe.run(powershell, [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    WINDOWS_SCRIPT,
  ]);
  const parsed: unknown = JSON.parse(output.trim() || "[]");
  const rows = (Array.isArray(parsed) ? parsed : [parsed]) as Array<{
    name?: unknown;
    id?: unknown;
    bytes?: unknown;
  }>;
  return rows.map((row) =>
    gpu(
      typeof row.name === "string" ? row.name : "",
      vendorFromDeviceId(String(row.id ?? "")),
      typeof row.bytes === "number" ? row.bytes : 0,
    ),
  );
}

/** `nvidia-smi` is installed by the NVIDIA driver itself. Memory is reported in MiB. */
async function readNvidiaSmi(probe: Probe): Promise<LocalModelGpu[]> {
  try {
    const output = await probe.run("nvidia-smi", [
      "--query-gpu=name,memory.total",
      "--format=csv,noheader,nounits",
    ]);
    return output
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const comma = line.lastIndexOf(",");
        const mebibytes = Number(line.slice(comma + 1).trim());
        return gpu(comma > 0 ? line.slice(0, comma) : line, "NVIDIA", mebibytes * 1024 * 1024);
      });
  } catch {
    return [];
  }
}

async function readOptional(probe: Probe, path: string): Promise<string | undefined> {
  try {
    return (await probe.readText(path)).trim();
  } catch {
    return undefined;
  }
}

/**
 * amdgpu publishes its memory in sysfs. NVIDIA comes from `nvidia-smi`. Intel and nouveau drivers
 * publish no total, so those cards are listed with unknown memory.
 */
async function readLinux(probe: Probe): Promise<LocalModelGpu[]> {
  const nvidia = await readNvidiaSmi(probe);
  let entries: string[] = [];
  try {
    entries = await probe.listDirectory(LINUX_DRM_ROOT);
  } catch {
    // Containers and WSL can have no DRM tree while nvidia-smi still answers.
  }
  const gpus = [...nvidia];
  for (const entry of entries.filter((name) => /^card\d+$/.test(name)).sort()) {
    const device = `${LINUX_DRM_ROOT}/${entry}/device`;
    const pciId = (await readOptional(probe, `${device}/vendor`))?.replace(/^0x/, "");
    const vendor = pciId ? VENDOR_BY_PCI_ID[pciId.toLowerCase()] : undefined;
    // Virtual display adapters are not graphics cards that can hold a model.
    if (!vendor || (vendor === "NVIDIA" && nvidia.length > 0)) continue;
    const total =
      vendor === "AMD" ? await readOptional(probe, `${device}/mem_info_vram_total`) : undefined;
    const name = await readOptional(probe, `${device}/product_name`);
    gpus.push(gpu(name || `${vendor} graphics`, vendor, Number(total ?? 0)));
  }
  return gpus;
}

/** Never rejects. An empty list means no graphics card could be identified. */
export async function readGraphicsCards(
  environment: GraphicsProbeEnvironment = {},
): Promise<LocalModelGpu[]> {
  const platform = environment.platform ?? process.platform;
  const probe: Probe = {
    run: environment.run ?? runProgram,
    readText: environment.readText ?? ((path) => readFile(path, "utf8")),
    listDirectory: environment.listDirectory ?? ((path) => readdir(path)),
    systemRoot: environment.systemRoot ?? process.env.SystemRoot ?? "C:\\Windows",
  };
  try {
    if (platform === "win32") return (await readWindows(probe)).slice(0, 16);
    if (platform === "linux") return (await readLinux(probe)).slice(0, 16);
    return [];
  } catch {
    return [];
  }
}
