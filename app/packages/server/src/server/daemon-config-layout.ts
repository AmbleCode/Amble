import { DEFAULT_DAEMON_PORT } from "@amble/protocol/daemon-endpoints";
import path from "node:path";

/** Default local daemon port and listen address when config.json omits `daemon.listen`. */
export { DEFAULT_DAEMON_PORT };
export const DEFAULT_DAEMON_LISTEN = `127.0.0.1:${DEFAULT_DAEMON_PORT}`;

export const DAEMON_CONFIG_FILENAME = "config.json";
export const DEFAULT_DAEMON_LOG_FILENAME = "daemon.log";

export function getDaemonConfigPath(ambleHome: string): string {
  return path.join(ambleHome, DAEMON_CONFIG_FILENAME);
}

export function getDefaultDaemonLogPath(ambleHome: string): string {
  return path.join(ambleHome, DEFAULT_DAEMON_LOG_FILENAME);
}

/** Resolve the daemon log path from config.log.file.path, defaulting to `<home>/daemon.log`. */
export function resolveDaemonLogPath(ambleHome: string, configuredPath?: string | null): string {
  if (typeof configuredPath === "string" && configuredPath.length > 0) {
    return path.isAbsolute(configuredPath)
      ? configuredPath
      : path.resolve(ambleHome, configuredPath);
  }
  return getDefaultDaemonLogPath(ambleHome);
}

/** Editors such as Windows Notepad save UTF-8 with a byte order mark, which JSON.parse rejects. */
export function parseConfigText(raw: string): unknown {
  return JSON.parse(raw.replace(/^\uFEFF/, ""));
}
