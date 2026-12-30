import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../../../server/private-files.js";
import { ServiceConnectionError } from "../errors.js";
import { AMBLE_OAUTH_CLIENTS } from "./default-clients.js";

const ClientSchema = z
  .object({
    clientId: z.string().trim().min(1).max(512),
    clientSecret: z.string().min(1).max(4096).optional(),
  })
  .strict();
const ClientsSchema = z
  .object({ google: ClientSchema.optional(), microsoft: ClientSchema.optional() })
  .strict();
export type OAuthClients = z.infer<typeof ClientsSchema>;
export type OAuthClient = z.infer<typeof ClientSchema>;
export type OAuthFamily = keyof OAuthClients;

function clientsPath(paseoHome: string): string {
  return path.join(paseoHome, "service-connections", "oauth-clients.json");
}

/** Only what this host wrote. Shipped registrations are never copied into the file. */
function loadHostOAuthClients(paseoHome: string): OAuthClients {
  try {
    const file = clientsPath(paseoHome);
    if (statSync(file).size > 16384) return {};
    return ClientsSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return {};
  }
}

/** Explicit host config plus the shipped registrations; the host wins per vendor. */
export function loadOAuthClients(paseoHome: string): OAuthClients {
  return { ...AMBLE_OAUTH_CLIENTS, ...loadHostOAuthClients(paseoHome) };
}

/**
 * Merge one provider family's registration into the host file. The owner enters
 * it in Amble; nothing is taken from a provider account or the wire beyond these
 * two values. Unreadable existing content is replaced rather than preserved,
 * because it already produced `oauth_not_configured`.
 */
export function saveOAuthClients(
  paseoHome: string,
  family: OAuthFamily,
  client: OAuthClient,
): void {
  try {
    const parsed = ClientSchema.parse(client);
    const next = ClientsSchema.parse({ ...loadHostOAuthClients(paseoHome), [family]: parsed });
    writePrivateFileAtomicSync(clientsPath(paseoHome), `${JSON.stringify(next, null, 2)}\n`, {
      ownerOnlyAcl: true,
    });
  } catch {
    throw new ServiceConnectionError("CONNECTIONS_STORAGE_UNAVAILABLE");
  }
}

export const OAUTH_ENDPOINTS = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
  },
  microsoft: {
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
  },
} as const;
