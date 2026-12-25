import { mkdtemp, mkdir, rm, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Provider use is explicit; ordinary runtime checks inherit no credentials or daemon routing.
export async function createAmbleTestEnvironment(prefix, { realCodex = false } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    const daemonHome = path.join(root, ".amble");
    const upstreamHome = path.join(root, ".paseo");
    await mkdir(daemonHome);
    await mkdir(upstreamHome);
    await writeFile(path.join(upstreamHome, "config.json"), "existing upstream installation");
    const providers = {};
    for (const id of ["claude", "codex", "copilot", "opencode", "pi", "omp"]) {
      providers[id] = { enabled: false };
    }
    if (realCodex) providers.codex = { enabled: true };
    await writeFile(
      path.join(daemonHome, "config.json"),
      JSON.stringify({
        version: 1,
        daemon: {
          listen: "127.0.0.1:0",
          relay: { enabled: false },
          mcp: { enabled: false, injectIntoAgents: false },
          browserTools: { enabled: false },
          enableTerminalAgentHooks: false,
        },
        pluginsEnabled: false,
        agents: { providers, metadataGeneration: { providers: [] } },
        features: {
          dictation: { enabled: false },
          voiceMode: { enabled: false },
          webUi: { enabled: false },
        },
      }),
    );
    const env = fixtureEnvironment(root, daemonHome, realCodex);
    // Electron resolves Windows known-folder paths before creating its own profile.
    await Promise.all(
      [env.APPDATA, env.LOCALAPPDATA, env.XDG_CONFIG_HOME, env.XDG_CACHE_HOME].map((directory) =>
        mkdir(directory, { recursive: true }),
      ),
    );
    return { root, daemonHome, upstreamHome, env };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

function fixtureEnvironment(root, daemonHome, realCodex) {
  const env = {};
  for (const key of ["SystemRoot", "WINDIR", "ComSpec", "PATH", "PATHEXT", "TEMP", "TMP"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  Object.assign(env, {
    HOME: root,
    USERPROFILE: root,
    APPDATA: path.join(root, "appdata"),
    LOCALAPPDATA: path.join(root, "localappdata"),
    XDG_CONFIG_HOME: path.join(root, "config"),
    XDG_CACHE_HOME: path.join(root, "cache"),
    AMBLE_HOME: daemonHome,
    AMBLE_LISTEN: "127.0.0.1:0",
    AMBLE_RELAY_ENABLED: "false",
    AMBLE_SERVICE_PROXY_ENABLED: "false",
    NODE_ENV: "production",
  });
  if (realCodex) {
    // The provider owns authentication and session files. Never copy or log credentials.
    env.CODEX_HOME = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
  }
  return env;
}

// Resume an identified acceptance fixture without rewriting config or clearing state.
export async function resumeAmbleTestEnvironment(root, { realCodex = false } = {}) {
  const daemonHome = path.join(root, ".amble");
  JSON.parse(await readFile(path.join(daemonHome, "config.json"), "utf8"));
  return {
    root,
    daemonHome,
    upstreamHome: path.join(root, ".paseo"),
    env: fixtureEnvironment(root, daemonHome, realCodex),
  };
}
