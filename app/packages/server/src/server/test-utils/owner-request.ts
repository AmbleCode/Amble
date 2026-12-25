import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Agent } from "undici";

/** A request over the owner pipe, which needs no credential. A token names an agent caller. */
export function ownerRequest(endpoint: string, token?: string | null): RequestInit {
  const dispatcher = new Agent({ socketPath: endpoint });
  return {
    dispatcher,
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  } as RequestInit;
}

// The daemon's lock is lyre.pid; an older home may still hold amble.pid or the legacy paseo.pid.
// Same order as the daemon's own lookup in pid-lock.ts.
const PID_FILE_NAMES = ["lyre.pid", "amble.pid", "paseo.pid"];

export function readOwnerEndpointFromHome(paseoHome: string): string | null {
  const name = PID_FILE_NAMES.find((candidate) => existsSync(join(paseoHome, candidate)));
  if (!name) return null;
  try {
    const raw = JSON.parse(readFileSync(join(paseoHome, name), "utf8")) as {
      ownerEndpoint?: unknown;
    };
    return typeof raw.ownerEndpoint === "string" && raw.ownerEndpoint.length > 0
      ? raw.ownerEndpoint
      : null;
  } catch {
    return null;
  }
}
