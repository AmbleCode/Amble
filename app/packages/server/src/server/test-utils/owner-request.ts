import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Agent } from "undici";

/** The pipe proves nothing by itself: pass the local credential or an agent token to be admitted. */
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
