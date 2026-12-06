import { chmod, mkdir, symlink, writeFile } from "node:fs/promises";
import {
  assertHostOperation,
  resolveHostDistribution,
} from "../../host-presence/host-distribution/index.js";
import path from "node:path";
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import * as tar from "tar";
import { downloadVerified, extractSourceZip, validateImportPath } from "./source.js";
import { NODE_RELEASES, NODE_VERSION } from "./node-releases.js";
import { projectToolDirectory } from "../../../utils/project-tool-directory.js";
import { InstallError, installFailureReason, npmFailureReason } from "./errors.js";

export interface NodeArchiveTarget {
  platform: NodeJS.Platform;
  arch: string;
  libc?: "glibc" | "musl";
}

/** Linux C library of this process; musl hosts (Alpine) cannot run nodejs.org builds. */
function currentLinuxLibc(): "glibc" | "musl" {
  const report = process.report.getReport() as { header?: { glibcVersionRuntime?: string } };
  return report.header?.glibcVersionRuntime ? "glibc" : "musl";
}

/** The verified archive in 1 MiB views, so cancellation stops tar 8's reader between chunks. */
async function* abortableChunks(bytes: Uint8Array, signal: AbortSignal) {
  for (let offset = 0; offset < bytes.length; offset += 1 << 20) {
    signal.throwIfAborted();
    yield bytes.subarray(offset, offset + (1 << 20));
  }
}

/** The pinned nodejs.org archive for a host, or null when none is published for it. */
export function nodeArchiveName({ platform, arch, libc }: NodeArchiveTarget): string | null {
  if (platform === "linux" && libc === "musl") return null;
  const name = `node-v${NODE_VERSION}-${platform === "win32" ? "win" : platform}-${arch}.${platform === "win32" ? "zip" : "tar.gz"}`;
  return Object.hasOwn(NODE_RELEASES, name) ? name : null;
}

export async function installNode(
  root: string,
  signal: AbortSignal,
): Promise<{ node: string; npm: string }> {
  assertHostOperation(resolveHostDistribution(), "runtime-install");
  const platform = process.platform;
  const archive = nodeArchiveName({
    platform,
    arch: process.arch,
    libc: platform === "linux" ? currentLinuxLibc() : undefined,
  });
  const checksum = archive ? NODE_RELEASES[archive] : undefined;
  if (!archive || !checksum) throw new InstallError("TOOL_RUNTIME_PLATFORM");
  const destination = path.join(root, projectToolDirectory(root), "runtime");
  await mkdir(destination, { recursive: true });
  const bytes = await downloadVerified(
    `https://nodejs.org/dist/v${NODE_VERSION}/${archive}`,
    checksum,
    signal,
  );
  if (platform === "win32") {
    await extractSourceZip(bytes, destination, signal, false);
  } else {
    // Node's signed distribution is verified above. Skip its bin symlinks: the
    // installer invokes npm's actual CLI file and does not need link extraction.
    await tar.extract({
      input: abortableChunks(bytes, signal),
      cwd: destination,
      strip: 1,
      strict: true,
      preservePaths: false,
      filter: (name, entry) => {
        validateImportPath(name);
        return "type" in entry && (entry.type === "File" || entry.type === "Directory");
      },
    });
    signal.throwIfAborted();
  }
  const node = path.join(destination, platform === "win32" ? "node.exe" : "bin/node");
  await chmod(node, 0o755);
  if (platform !== "win32") {
    await symlink(
      "../../lib/node_modules/npm/bin/npm-cli.js",
      path.join(destination, "bin", "npm"),
    );
    await symlink(
      "../../lib/node_modules/npm/bin/npx-cli.js",
      path.join(destination, "bin", "npx"),
    );
  }
  const npm = path.join(
    destination,
    platform === "win32"
      ? "node_modules/npm/bin/npm-cli.js"
      : "lib/node_modules/npm/bin/npm-cli.js",
  );
  return { node, npm };
}

export function installEnvironment(root: string, node: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: process.env.NODE_ENV ?? "development",
    PATH: [
      path.dirname(node),
      path.join(root, projectToolDirectory(root), "tools", "node_modules", ".bin"),
      ...(process.platform === "win32"
        ? [path.join(process.env.SystemRoot ?? "C:\\Windows", "System32")]
        : ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]),
    ].join(path.delimiter),
    HOME: path.join(root, projectToolDirectory(root), "home"),
    USERPROFILE: path.join(root, projectToolDirectory(root), "home"),
    npm_config_cache: path.join(root, projectToolDirectory(root), "cache", "npm"),
    npm_config_userconfig: path.join(root, projectToolDirectory(root), "npmrc"),
    npm_config_registry: "https://registry.npmjs.org/",
    CI: "1",
    HUSKY: "0",
    EXPO_NO_TELEMETRY: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    ALLOW_FONT_FALLBACK: "1",
    LANG: "en_US.UTF-8",
  };
  for (const key of ["SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

export async function runInstallCommand(input: {
  root: string;
  cwd?: string;
  executable: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
}): Promise<void> {
  input.signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(input.executable, input.args, {
      cwd: input.cwd ?? input.root,
      env: input.env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Setup output stays in the approved project, never in IPC. Bound logs because
    // dependency scripts may print env values or produce unlimited output.
    const log = createWriteStream(
      path.join(input.root, projectToolDirectory(input.root), "setup.log"),
      {
        flags: "a",
        mode: 0o600,
      },
    );
    let logged = 0;
    let reason: string | undefined;
    // npm emits its structured error code on stderr. Bound partial lines and
    // recognize complete code lines only, including across stream chunks.
    let partial = "";
    child.stderr.on("data", (chunk: Buffer) => {
      const lines = (partial + chunk.toString()).split(/\r?\n/);
      partial = lines.pop()!.slice(-1024);
      for (const line of lines) reason ??= npmFailureReason(line);
    });
    const capture = (chunk: Buffer) => {
      if ((logged += chunk.length) <= 4 * 1024 * 1024) log.write(chunk);
    };
    child.stdout.on("data", capture);
    child.stderr.on("data", capture);
    let forced: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    let logFailed = false;
    const terminate = (signal: NodeJS.Signals = "SIGTERM") => {
      if (!child.pid) return;
      if (process.platform === "win32") {
        spawn(
          path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"),
          ["/pid", String(child.pid), "/T", "/F"],
          { stdio: "ignore", windowsHide: true },
        );
      } else {
        try {
          process.kill(-child.pid, signal);
        } catch {
          /* Already exited. */
        }
      }
    };
    const stop = () => {
      terminate();
      forced ??= setTimeout(() => terminate("SIGKILL"), 6000);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, 20 * 60_000);
    const abort = () => stop();
    log.once("error", (error) => {
      reason = installFailureReason(error) ?? reason;
      logFailed = true;
      stop();
    });
    input.signal.addEventListener("abort", abort, { once: true });
    child.once("error", (error) => {
      reason = installFailureReason(error);
      finish(false);
    });
    // A package manager can exit while descendants still hold its output pipes.
    child.once("exit", stop);
    child.once("close", (code) =>
      finish(code === 0 && !input.signal.aborted && !timedOut && !logFailed),
    );
    let finished = false;
    function finish(ok: boolean) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (forced) clearTimeout(forced);
      log.end();
      input.signal.removeEventListener("abort", abort);
      if (ok) resolve();
      else
        reject(
          new InstallError(
            input.signal.aborted ? "TOOL_RUNTIME_CANCELLED" : "TOOL_RUNTIME_SETUP",
            timedOut ? "ETIMEDOUT" : (reason ?? npmFailureReason(partial)),
          ),
        );
    }
  });
}

export async function createToolHome(root: string): Promise<void> {
  await mkdir(path.join(root, projectToolDirectory(root), "home"), { recursive: true });
  await mkdir(path.join(root, projectToolDirectory(root), "tools"), { recursive: true });
  await writeFile(
    path.join(root, projectToolDirectory(root), "npmrc"),
    "registry=https://registry.npmjs.org/\n",
    {
      flag: "wx",
    },
  );
  await writeFile(
    path.join(root, projectToolDirectory(root), "tools", "package.json"),
    JSON.stringify({
      private: true,
      name: "amble-development-tools",
      version: "1.0.0",
      allowScripts: {
        bun: true,
        "better-sqlite3": true,
        bcrypt: true,
        "@apollo/protobufjs": true,
        [`@embedded-postgres/${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`]: true,
      },
    }),
    { flag: "wx" },
  );
}
