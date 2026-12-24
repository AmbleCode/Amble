import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import {
  spawnProjectProcess,
  stopProjectProcess,
  type ProjectProcess,
} from "../../agent-tools/tool-runtime/index.js";

export function ideEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  // An editor can run trusted extensions with the user's access. Never implicitly
  // forward Amble/provider credentials or process injection variables to it.
  for (const name of [
    "PATH",
    "Path",
    "HOME",
    "USERPROFILE",
    "SystemRoot",
    "WINDIR",
    "TEMP",
    "TMP",
    "TMPDIR",
    "APPDATA",
    "LOCALAPPDATA",
    "LANG",
    "LC_ALL",
    "SHELL",
    "COMSPEC",
    "DISPLAY",
    "WAYLAND_DISPLAY",
    "XDG_RUNTIME_DIR",
  ]) {
    if (source[name]) env[name] = source[name];
  }
  return env;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("TOOL_RUNTIME_SETUP"));
        return;
      }
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(address.port);
      });
    });
  });
}

// Unix owns a process group; Windows ownership and parent death use ProjectJobHost.
const parentWatch = `const parent = Number(process.env.AMBLE_IDE_PARENT);
delete process.env.AMBLE_IDE_PARENT;
if (parent > 0) setInterval(() => {
  try { process.kill(parent, 0); } catch (error) {
    if (error.code === 'EPERM') return;
    try { process.kill(-process.pid, 'SIGTERM'); } catch {}
    process.exit(0);
  }
}, 2000).unref();
`;

export interface IdeEngine {
  origin: string;
  token: string;
  stop(): Promise<void>;
}

export interface StartIdeEngineInput {
  engineNode: string;
  dataRoot: string;
  signal: AbortSignal;
  /** Called after an unexpected engine exit; intentional stops do not call it. */
  onExit(error?: Error): void;
}

/**
 * Starts the isolated VSCodium web engine and resolves once it answers with the
 * connection token. The caller owns the authenticated origin; this module never
 * opens a window or exposes the token to a renderer.
 */
export async function startIdeEngine(input: StartIdeEngineInput): Promise<IdeEngine> {
  const { engineNode, dataRoot, signal, onExit } = input;
  const token = randomBytes(32).toString("base64url");
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const tokenPath = path.join(dataRoot, "connection-token");
  const watchPath = path.join(dataRoot, "parent-watch.cjs");
  const settingsPath = path.join(dataRoot, "user", "User");
  await mkdir(settingsPath, { recursive: true, mode: 0o700 });
  await writeFile(tokenPath, token, { mode: 0o600 });
  if (process.platform !== "win32") await writeFile(watchPath, parentWatch, { mode: 0o600 });
  // Preserve the person's later settings. Default telemetry stays disabled.
  await writeFile(
    path.join(settingsPath, "settings.json"),
    JSON.stringify({ "telemetry.telemetryLevel": "off", "update.mode": "none" }),
    { flag: "wx", mode: 0o600 },
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  signal.throwIfAborted();
  const engineRoot = path.dirname(engineNode);
  const launched = spawnProjectProcess(
    engineNode,
    [
      ...(process.platform === "win32" ? [] : ["--require", watchPath]),
      path.join(engineRoot, "out", "server-main.js"),
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--connection-token-file",
      tokenPath,
      "--server-data-dir",
      path.join(dataRoot, "server"),
      "--user-data-dir",
      path.join(dataRoot, "user"),
      "--extensions-dir",
      path.join(dataRoot, "extensions"),
      "--telemetry-level",
      "off",
      "--accept-server-license-terms",
    ],
    {
      cwd: engineRoot,
      env: {
        ...ideEnvironment(process.env),
        ...(process.platform === "win32" ? {} : { AMBLE_IDE_PARENT: String(process.pid) }),
      },
    },
  );
  let child: ProjectProcess | null = launched;
  let stopping: Promise<void> | null = null;
  let intentional = false;
  let exited = false;
  const stop = (): Promise<void> => {
    if (stopping) return stopping;
    intentional = true;
    const current = child;
    child = null;
    stopping = (current ? stopProjectProcess(current) : Promise.resolve())
      .catch((error: unknown) => {
        child = current;
        // A failed stop retains ownership so a later exit can still report it.
        intentional = false;
        throw error;
      })
      .finally(() => {
        stopping = null;
      });
    return stopping;
  };
  const retire = async (error?: Error): Promise<void> => {
    if (intentional) return;
    intentional = true;
    try {
      await stop();
    } catch {
      /* retain the original failure */
    }
    onExit(error);
  };
  launched.stdout?.resume();
  launched.stderr?.resume();
  launched.on("error", () => {
    exited = true;
    void retire(new Error("TOOL_RUNTIME_SETUP"));
  });
  launched.once("exit", () => {
    exited = true;
    void retire();
  });
  try {
    const deadline = Date.now() + 30000;
    while (true) {
      signal.throwIfAborted();
      if (exited || Date.now() > deadline) throw new Error("TOOL_RUNTIME_SETUP");
      try {
        const response = await fetch(origin, {
          headers: { Cookie: `vscode-tkn=${token}` },
          redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]),
        });
        await response.body?.cancel();
        if (response.ok) break;
      } catch {
        /* Process has not opened its listener yet. */
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  } catch {
    intentional = true;
    await stop().catch(() => {});
    throw new Error("TOOL_RUNTIME_SETUP");
  }
  return { origin, token, stop };
}
