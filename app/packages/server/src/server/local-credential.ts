// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  normalizeLoopbackToLocalhost,
  parseConnectionUri,
} from "@getpaseo/protocol/daemon-endpoints";
import { resolvePidFilePath, type PidLockInfo } from "./pid-lock.js";
import { withWorkerOwnerEndpointSync } from "./worker-owner-endpoint.js";

// COMPAT(ownerIpc): added in v0.21.4, remove after 2027-06-15.
// Client-only read of the credential file an already-running pre-IPC daemon writes. This daemon
// neither writes nor accepts it.
function readLocalCredential(home: string): string | null {
  try {
    const token = readFileSync(join(home, "local-credential"), "utf8").trim();
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

function normalizeTarget(target: string): string | null {
  try {
    const trimmed = target.trim();
    if (trimmed.startsWith("tcp://")) {
      const parsed = parseConnectionUri(trimmed);
      const endpoint = parsed.isIpv6
        ? `[${parsed.host}]:${parsed.port}`
        : `${parsed.host}:${parsed.port}`;
      return normalizeLoopbackToLocalhost(endpoint);
    }
    if (trimmed.startsWith("unix://") || trimmed.startsWith("pipe://")) return trimmed;
    if (trimmed.startsWith("/")) return `unix://${trimmed}`;
    if (trimmed.startsWith("\\\\.\\pipe\\")) return `pipe://${trimmed}`;
    if (/^\d+$/.test(trimmed)) return `localhost:${trimmed}`;
    return normalizeLoopbackToLocalhost(trimmed);
  } catch {
    return null;
  }
}

/**
 * The credential for a network address, for daemons that predate the owner socket. A daemon that
 * publishes an owner endpoint, itself or through its worker, is reached over that socket, so its
 * address never gets the credential.
 */
export function readLegacyLocalCredentialForTarget(home: string, target: string): string | null {
  try {
    const lock = JSON.parse(readFileSync(resolvePidFilePath(home), "utf8")) as {
      listen?: unknown;
      ownerEndpoint?: unknown;
    };
    if (typeof lock.listen !== "string") return null;
    // A supervisor that predates the owner socket drops the endpoint its worker reports; the
    // worker's own record completes the lock.
    const { ownerEndpoint } = withWorkerOwnerEndpointSync(home, lock as PidLockInfo, (file) =>
      readFileSync(file, "utf8"),
    );
    if (typeof ownerEndpoint === "string") return null;
    const selected = normalizeTarget(target);
    const listening = normalizeTarget(lock.listen);
    if (!selected || !listening || selected !== listening) return null;
    return readLocalCredential(home);
  } catch {
    return null;
  }
}
