import { readFileSync } from "node:fs";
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

export function readOwnerEndpointFromHome(paseoHome: string): string | null {
  try {
    const raw = JSON.parse(readFileSync(join(paseoHome, "paseo.pid"), "utf8")) as {
      ownerEndpoint?: unknown;
    };
    return typeof raw.ownerEndpoint === "string" && raw.ownerEndpoint.length > 0
      ? raw.ownerEndpoint
      : null;
  } catch {
    return null;
  }
}
