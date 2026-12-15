// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFile as nodeExecFile, spawn as nodeSpawn } from "node:child_process";
import { readFile as nodeReadFile } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(nodeExecFile);

export interface SocketOwnerCheckInput {
  clientPort: number;
  serverPort: number;
}

export interface SocketOwnerVerifier {
  (input: SocketOwnerCheckInput): Promise<boolean>;
  /** Starts any helper process ahead of the first connection. */
  prepare?: () => void;
  dispose?: () => void;
}

export interface WindowsSocketOwnerWorker {
  lookup: (input: SocketOwnerCheckInput) => Promise<boolean>;
  prepare?: () => void;
  dispose: () => void;
}

/** The parts of the worker's child process this module uses. */
export interface WindowsWorkerProcess {
  readonly killed: boolean;
  readonly exitCode: number | null;
  kill(): boolean;
  on(event: "error" | "exit", listener: () => void): unknown;
  stdin: { on(event: "error", listener: () => void): unknown; write(data: string): unknown };
  stdout: { on(event: "data", listener: (chunk: Buffer | string) => void): unknown };
}

export interface OsSocketOwnerVerifierDeps {
  platform?: NodeJS.Platform;
  getCurrentUid?: () => number | null;
  readFile?: (filePath: string, encoding: "utf8") => Promise<string>;
  execFile?: (
    command: string,
    args: string[],
    options?: { timeout?: number; windowsHide?: boolean },
  ) => Promise<{ stdout: string }>;
  createWindowsWorker?: () => WindowsSocketOwnerWorker;
  spawnWindowsWorkerProcess?: () => WindowsWorkerProcess;
}

const LINUX_LOOPBACK_IPV4_HEX = "0100007F";
const LINUX_LOOPBACK_IPV4_MAPPED_IPV6_HEX = "0000000000000000FFFF00000100007F";
/** One read of the connection table plus one owner query; seconds on a busy or slow computer. */
const LOOKUP_TIMEOUT_MS = 10_000;
/** Starting PowerShell and loading what it needs can take far longer than one lookup. */
const WINDOWS_WORKER_START_TIMEOUT_MS = 30_000;
const WINDOWS_WORKER_MAX_BATCH = 64;
/**
 * Prints `ready` once warm, then answers each line of `<clientPort> <serverPort>` pairs with one
 * `1` or `0` per pair. One read of the connection table serves the whole line.
 */
const WINDOWS_WORKER_SCRIPT = [
  "$selfSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value;",
  "$cache = @{};",
  "function Test-SameUser([int]$ownerPid) {",
  "  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();",
  "  $entry = $cache[$ownerPid];",
  "  if ($entry -and ($now - $entry.ts) -lt 10000) { return $entry.ok }",
  "  $ok = $false;",
  "  try {",
  '    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$ownerPid" -ErrorAction SilentlyContinue;',
  "    if ($proc) {",
  "      $sid = (Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid).Sid;",
  "      $ok = ($sid -eq $selfSid);",
  "    }",
  "  } catch { $ok = $false }",
  "  $cache[$ownerPid] = @{ ok = $ok; ts = $now };",
  "  return $ok",
  "}",
  "$null = Test-SameUser $PID;",
  "function Get-LoopbackOwners {",
  "  $owners = @{};",
  "  foreach ($c in (Get-NetTCPConnection -LocalAddress 127.0.0.1 -RemoteAddress 127.0.0.1 -ErrorAction SilentlyContinue)) {",
  '    $owners["$($c.LocalPort) $($c.RemotePort)"] = [int]$c.OwningProcess',
  "  }",
  "  return $owners",
  "}",
  "$null = Get-LoopbackOwners;",
  "[Console]::Out.WriteLine('ready');",
  "while (($line = [Console]::In.ReadLine()) -ne $null) {",
  "  $parts = $line.Trim().Split(' ');",
  "  $owners = Get-LoopbackOwners;",
  "  $answer = '';",
  "  for ($i = 0; $i + 1 -lt $parts.Length; $i += 2) {",
  "    $owner = $owners[$parts[$i] + ' ' + $parts[$i + 1]];",
  "    if ($owner -and (Test-SameUser ([int]$owner))) { $answer += '1' } else { $answer += '0' }",
  "  }",
  "  [Console]::Out.WriteLine($answer);",
  "}",
].join(" ");

function formatHexPort(port: number): string {
  return port.toString(16).toUpperCase().padStart(4, "0");
}

function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function findLinuxLoopbackSocketUid(
  procNetTcpContent: string,
  clientPort: number,
  serverPort: number,
): number | null {
  if (!isValidPort(clientPort) || !isValidPort(serverPort)) {
    return null;
  }
  const clientHexPort = formatHexPort(clientPort);
  const serverHexPort = formatHexPort(serverPort);
  const targetLocalV4 = `${LINUX_LOOPBACK_IPV4_HEX}:${clientHexPort}`;
  const targetRemoteV4 = `${LINUX_LOOPBACK_IPV4_HEX}:${serverHexPort}`;
  const targetLocalV6 = `${LINUX_LOOPBACK_IPV4_MAPPED_IPV6_HEX}:${clientHexPort}`;
  const targetRemoteV6 = `${LINUX_LOOPBACK_IPV4_MAPPED_IPV6_HEX}:${serverHexPort}`;

  const lines = procNetTcpContent.split(/\r?\n/u);
  for (let i = 1; i < lines.length; i += 1) {
    const trimmed = lines[i]?.trim();
    if (!trimmed) continue;
    const fields = trimmed.split(/\s+/u);
    if (fields.length < 8) continue;
    const localAddr = fields[1]?.toUpperCase();
    const remoteAddr = fields[2]?.toUpperCase();
    if (
      (localAddr === targetLocalV4 && remoteAddr === targetRemoteV4) ||
      (localAddr === targetLocalV6 && remoteAddr === targetRemoteV6)
    ) {
      const uid = Number.parseInt(fields[7] ?? "", 10);
      return Number.isInteger(uid) && uid >= 0 ? uid : null;
    }
  }
  return null;
}

export function findDarwinLoopbackSocketUid(
  lsofOutput: string,
  clientPort: number,
  serverPort: number,
): number | null {
  if (!isValidPort(clientPort) || !isValidPort(serverPort)) {
    return null;
  }
  const expectedName = `127.0.0.1:${clientPort}->127.0.0.1:${serverPort}`;
  let currentUid: number | null = null;
  for (const rawLine of lsofOutput.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line) continue;
    const prefix = line[0];
    const value = line.slice(1);
    if (prefix === "p") {
      currentUid = null;
    } else if (prefix === "u") {
      const parsed = Number.parseInt(value, 10);
      currentUid = Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
    } else if (prefix === "n" && value === expectedName) {
      return currentUid;
    }
  }
  return null;
}

export function parseWindowsLoopbackSocketOwner(output: string): string | null {
  const sid = output.trim();
  return /^S-1-\d+(?:-\d+)+$/u.test(sid) ? sid : null;
}

function spawnWindowsPowerShellWorkerProcess(): WindowsWorkerProcess {
  return nodeSpawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_WORKER_SCRIPT],
    { stdio: ["pipe", "pipe", "ignore"], windowsHide: true },
  );
}

/**
 * Keeps a single warm PowerShell worker on Windows so parallel browser
 * connections do not each pay PowerShell startup + WMI cold boot. Lookups that
 * arrive while one is in progress are answered together by the next request.
 * Start-up and answering are timed separately; either timeout rejects the
 * connections it covers and replaces the worker.
 */
function createPersistentWindowsPowerShellWorker(
  spawnProcess: () => WindowsWorkerProcess,
): WindowsSocketOwnerWorker {
  let child: WindowsWorkerProcess | null = null;
  let ready = false;
  let stdoutBuffer = "";
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  interface QueuedLookup {
    input: SocketOwnerCheckInput;
    resolve: (allowed: boolean) => void;
  }

  let active: QueuedLookup[] = [];
  const queue: QueuedLookup[] = [];

  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const armTimer = (timeoutMs: number) => {
    clearTimer();
    timer = setTimeout(reset, timeoutMs);
    timer.unref?.();
  };

  /** Rejects what the current worker owed and replaces it if connections are still waiting. */
  const reset = () => {
    clearTimer();
    // A worker that never started would not start for the connections behind it either.
    const rejected = ready ? active : [...active, ...queue.splice(0)];
    active = [];
    const oldChild = child;
    child = null;
    ready = false;
    stdoutBuffer = "";
    if (oldChild && !oldChild.killed) {
      try {
        oldChild.kill();
      } catch {
        // ignore
      }
    }
    for (const lookup of rejected) lookup.resolve(false);
    pumpQueue();
  };

  const handleLine = (line: string) => {
    if (!ready) {
      if (line !== "ready") return;
      ready = true;
      clearTimer();
    } else {
      if (active.length === 0) return;
      clearTimer();
      const answered = active;
      active = [];
      const complete = line.length === answered.length;
      answered.forEach((lookup, index) => lookup.resolve(complete && line[index] === "1"));
    }
    pumpQueue();
  };

  const ensureChild = (): WindowsWorkerProcess => {
    if (child && !child.killed && child.exitCode === null) {
      return child;
    }
    const proc = spawnProcess();
    child = proc;
    ready = false;
    stdoutBuffer = "";
    armTimer(WINDOWS_WORKER_START_TIMEOUT_MS);

    const onFailure = () => {
      if (child === proc) reset();
    };
    proc.stdin.on("error", onFailure);
    proc.on("error", onFailure);
    proc.on("exit", onFailure);
    proc.stdout.on("data", (chunk) => {
      if (child !== proc) return;
      stdoutBuffer += chunk.toString();
      let newlineIndex = stdoutBuffer.indexOf("\n");
      while (newlineIndex >= 0) {
        const line = stdoutBuffer.slice(0, newlineIndex).trim();
        stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
        handleLine(line);
        newlineIndex = stdoutBuffer.indexOf("\n");
      }
    });
    return proc;
  };

  const pumpQueue = () => {
    if (disposed || active.length > 0 || queue.length === 0) return;
    let proc: WindowsWorkerProcess;
    try {
      proc = ensureChild();
    } catch {
      for (const lookup of queue.splice(0)) lookup.resolve(false);
      return;
    }
    if (!ready) return;
    active = queue.splice(0, WINDOWS_WORKER_MAX_BATCH);
    armTimer(LOOKUP_TIMEOUT_MS);
    const pairs = active.map(({ input }) => `${input.clientPort} ${input.serverPort}`);
    try {
      proc.stdin.write(`${pairs.join(" ")}\n`);
    } catch {
      reset();
    }
  };

  return {
    lookup: (input) =>
      new Promise<boolean>((resolve) => {
        if (disposed) {
          resolve(false);
          return;
        }
        queue.push({ input, resolve });
        pumpQueue();
      }),
    prepare: () => {
      if (disposed) return;
      try {
        ensureChild();
      } catch {
        // The first lookup tries again and fails closed.
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const queued of queue.splice(0)) queued.resolve(false);
      reset();
    },
  };
}

export function createOsSocketOwnerVerifier(
  deps: OsSocketOwnerVerifierDeps = {},
): SocketOwnerVerifier {
  const platform = deps.platform ?? process.platform;
  const getCurrentUid =
    deps.getCurrentUid ?? (() => (typeof process.getuid === "function" ? process.getuid() : null));
  const readFile = deps.readFile ?? ((filePath, encoding) => nodeReadFile(filePath, encoding));
  const execFile =
    deps.execFile ??
    (async (command, args, options) => {
      const result = await execFileAsync(command, args, {
        encoding: "utf8",
        timeout: options?.timeout ?? LOOKUP_TIMEOUT_MS,
        windowsHide: options?.windowsHide ?? true,
      });
      return { stdout: result.stdout };
    });

  let windowsWorker: WindowsSocketOwnerWorker | null = null;
  const getWindowsWorker = (): WindowsSocketOwnerWorker => {
    if (!windowsWorker) {
      windowsWorker = deps.createWindowsWorker
        ? deps.createWindowsWorker()
        : createPersistentWindowsPowerShellWorker(
            deps.spawnWindowsWorkerProcess ?? spawnWindowsPowerShellWorkerProcess,
          );
    }
    return windowsWorker;
  };

  const verify: SocketOwnerVerifier = async ({
    clientPort,
    serverPort,
  }: SocketOwnerCheckInput): Promise<boolean> => {
    if (!isValidPort(clientPort) || !isValidPort(serverPort)) {
      return false;
    }

    if (platform === "linux") {
      const expectedUid = getCurrentUid();
      if (expectedUid === null) return false;
      try {
        const tcpContent = await readFile("/proc/net/tcp", "utf8");
        const uid = findLinuxLoopbackSocketUid(tcpContent, clientPort, serverPort);
        if (uid !== null) {
          return uid === expectedUid;
        }
        const tcp6Content = await readFile("/proc/net/tcp6", "utf8").catch(() => "");
        const uid6 = findLinuxLoopbackSocketUid(tcp6Content, clientPort, serverPort);
        return uid6 !== null && uid6 === expectedUid;
      } catch {
        return false;
      }
    }

    if (platform === "darwin") {
      const expectedUid = getCurrentUid();
      if (expectedUid === null) return false;
      try {
        const { stdout } = await execFile(
          "/usr/sbin/lsof",
          ["-nP", "-F", "pun", `-iTCP@127.0.0.1:${clientPort}`],
          { timeout: LOOKUP_TIMEOUT_MS },
        );
        const uid = findDarwinLoopbackSocketUid(stdout, clientPort, serverPort);
        return uid !== null && uid === expectedUid;
      } catch {
        return false;
      }
    }

    if (platform === "win32") {
      try {
        return await getWindowsWorker().lookup({ clientPort, serverPort });
      } catch {
        return false;
      }
    }

    return false;
  };

  verify.prepare = () => {
    if (platform === "win32") getWindowsWorker().prepare?.();
  };

  verify.dispose = () => {
    windowsWorker?.dispose();
    windowsWorker = null;
  };

  return verify;
}
