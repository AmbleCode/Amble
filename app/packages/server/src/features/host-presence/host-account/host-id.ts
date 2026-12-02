import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";

import { ensurePrivateFile, writePrivateFileAtomicSync } from "../../../server/private-files.js";

const HOST_ACCOUNT_ID_FILENAME = "host-account-id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface LoggerLike {
  child(bindings: Record<string, unknown>): LoggerLike;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
}

function getLogger(logger: LoggerLike | undefined): LoggerLike | undefined {
  return logger?.child({ module: "host-account" });
}

/**
 * Stable billing host identity for a headless daemon.
 *
 * The account lease RPC keys on a UUID, which the daemon's short `srv_...`
 * server id is not. Persist a UUID under `$PASEO_HOME/host-account-id` so every
 * restart claims the same host row and the account's one-active-host rule holds.
 */
export function getOrCreateHostAccountId(
  paseoHome: string,
  options?: { logger?: LoggerLike },
): string {
  const log = getLogger(options?.logger);
  const idPath = path.join(paseoHome, HOST_ACCOUNT_ID_FILENAME);

  if (existsSync(idPath)) {
    try {
      ensurePrivateFile(idPath);
      const parsed = readFileSync(idPath, "utf8").trim();
      if (UUID.test(parsed)) return parsed;
      log?.warn({ code: "HOST_ACCOUNT_SETUP_REQUIRED" }, "Replacing an invalid host account id");
    } catch (error) {
      log?.warn({ error, code: "HOST_ACCOUNT_UNAVAILABLE" }, "Failed to read host account id");
    }
  }

  const created = randomUUID();
  try {
    writePrivateFileAtomicSync(idPath, `${created}\n`);
  } catch (error) {
    log?.warn(
      { error, code: "HOST_ACCOUNT_UNAVAILABLE" },
      "Failed to persist host account id; continuing in memory",
    );
  }
  return created;
}
