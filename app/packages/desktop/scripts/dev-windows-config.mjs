import { readFile, mkdir, writeFile, rename, unlink, lstat } from "node:fs/promises";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDevRuntime } from "./dev-runtime-config.mjs";

function port(value, name) {
  const result = Number(value);
  if (!Number.isInteger(result) || result < 1 || result > 65535)
    throw new Error(`${name} must be an integer between 1 and 65535`);
  return result;
}

export async function availableMetroPort() {
  for (let candidate = 8081; candidate <= 8089; candidate++) {
    const free = await new Promise((resolve, reject) => {
      const server = createServer();
      server.once("error", (error) => {
        if (error.code === "EADDRINUSE" || error.code === "EACCES") resolve(false);
        else reject(error);
      });
      server.listen(candidate, "127.0.0.1", () => server.close(() => resolve(true)));
    });
    if (free) return candidate;
  }
  throw new Error("No development Metro port is available in 8081..8089");
}

async function configAt(file) {
  try {
    const bytes = await readFile(file, "utf8");
    const config = JSON.parse(bytes);
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error();
    return { bytes, config };
  } catch (error) {
    if (error.code === "ENOENT") return { bytes: null, config: {} };
    throw new Error("Development daemon config is invalid; it was left unchanged", {
      cause: error,
    });
  }
}

async function exists(file) {
  try {
    await lstat(file);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function developmentHome(root, env) {
  const customHome = env.AMBLE_HOME || env.PASEO_HOME;
  const devRoot = env.LYRE_DEV_ROOT || root;
  const defaultHome = path.join(devRoot, ".dev", "amble-home");
  const legacyHome = path.join(devRoot, ".dev", "paseo-home");
  const home = path.resolve(
    customHome ||
      env.PASEO_DEV_ROOT ||
      (!(await exists(defaultHome)) && (await exists(legacyHome)) ? legacyHome : defaultHome),
  );
  return { home, customHome };
}

function optionalObject(value, name) {
  if (value !== undefined && (!value || typeof value !== "object" || Array.isArray(value)))
    throw new Error(`Development ${name} config is invalid; it was left unchanged`);
}

function developmentConfig(config, env) {
  optionalObject(config.daemon, "daemon");
  optionalObject(config.daemon?.cors, "CORS");
  const requestedListen =
    env.LYRE_LISTEN ??
    env.PASEO_LISTEN ??
    (env.PASEO_DEV_DAEMON_PORT
      ? `127.0.0.1:${port(env.PASEO_DEV_DAEMON_PORT, "PASEO_DEV_DAEMON_PORT")}`
      : undefined);
  const listen = config.daemon?.listen ?? requestedListen ?? "127.0.0.1:6768";
  if (requestedListen !== undefined && requestedListen !== listen)
    throw new Error(
      "Development listen override conflicts with saved config; config was left unchanged",
    );
  const match = /^(localhost|127\.0\.0\.1|\[::1\]):(\d+)$/.exec(listen);
  if (!match) throw new Error("Development daemon needs an explicit loopback TCP listen address");
  port(match[2], "Development daemon port");
  const origins = config.daemon?.cors?.allowedOrigins ?? [];
  if (!Array.isArray(origins) || origins.some((value) => typeof value !== "string"))
    throw new Error("Development CORS config is invalid; it was left unchanged");
  return { listen, origins };
}

async function saveDevelopmentConfig(home, config, bytes, listen, origins, origin) {
  const file = path.join(home, "config.json");
  for (const target of [home, file]) {
    if ((await exists(target)) && (await lstat(target)).isSymbolicLink())
      throw new Error("Managed development home/config must not be a symbolic link");
  }
  if ((await exists(path.join(home, "lyre.pid"))) || (await exists(path.join(home, "paseo.pid"))))
    throw new Error("Stop this development home's daemon before changing its development config");
  const next = {
    ...config,
    version: config.version ?? 1,
    daemon: {
      ...config.daemon,
      listen,
      cors: { ...config.daemon?.cors, allowedOrigins: [...new Set([...origins, origin])] },
    },
  };
  await mkdir(home, { recursive: true });
  const temporary = path.join(home, `.dev-config-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(next, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    if ((await configAt(file)).bytes !== bytes)
      throw new Error(
        "Development config changed during preparation; retry without overwriting it",
      );
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

/** Configure only a script-managed home. Explicit user homes are read, never rewritten. */
export async function prepareWindowsDevelopment(root, env = {}, selectPort = availableMetroPort) {
  const metroPort = port(env.EXPO_PORT || (await selectPort()), "EXPO_PORT");
  const flags =
    env.PASEO_ELECTRON_FLAGS ??
    resolveDevRuntime({ ...env, PASEO_DEV_ROOT: undefined, PASEO_DEV_RUNTIME_FALLBACK_ROOT: root })
      .electronFlags;
  const origin = `http://localhost:${metroPort}`;
  const { home, customHome } = await developmentHome(root, env);
  const { bytes, config } = await configAt(path.join(home, "config.json"));
  const { listen, origins } = developmentConfig(config, env);
  if (customHome && (!config.daemon?.listen || !origins.includes(origin)))
    throw new Error(
      "Custom development home must configure its listen address and exact Metro origin; config was left unchanged",
    );
  if (!customHome && (!config.daemon?.listen || !origins.includes(origin))) {
    await saveDevelopmentConfig(home, config, bytes, listen, origins, origin);
  }
  return {
    AMBLE_HOME: home,
    PASEO_HOME: home,
    PASEO_DEV_ROOT: home,
    LYRE_LISTEN: listen,
    PASEO_LISTEN: listen,
    EXPO_PORT: String(metroPort),
    EXPO_DEV_URL: origin,
    PASEO_ELECTRON_USER_DATA_DIR:
      env.PASEO_ELECTRON_USER_DATA_DIR || path.join(root, ".dev", "electron-profile"),
    PASEO_ELECTRON_FLAGS: flags,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.stdout.write(
      JSON.stringify(await prepareWindowsDevelopment(process.argv[2], process.env)),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
