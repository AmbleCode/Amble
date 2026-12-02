import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../server/private-files.js";
import type { AgUiCredentialStore } from "./credential-store.js";
import { parseEndpoint } from "./endpoint-policy.js";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError } from "./errors.js";

export const AG_UI_PROVIDER_ID = /^ag-ui-[a-z0-9][a-z0-9-]{0,47}$/;
const FORBIDDEN_HEADERS = new Set([
  "host",
  "content-length",
  "content-type",
  "accept",
  "cookie",
  "set-cookie",
  "connection",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "proxy-authorization",
]);
const MAX_FILE = 256 * 1024;

const SavedProviderSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    url: z.string().min(1).max(2048),
    frameworkLabel: z.string().trim().max(40).optional(),
    /** Header that carries the key. Default `Authorization` with a Bearer value. */
    header: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9-]{0,63}$/)
      .refine((name) => !FORBIDDEN_HEADERS.has(name.toLowerCase()))
      .optional(),
    /** The normalized URL the Owner confirmed the disclosure for. Cleared by any URL change. */
    confirmedUrl: z.string().max(2048).optional(),
    /**
     * The exact host:port the Owner confirmed is on their own network ("I know this is on my
     * network"). Cleared by any host or port change; re-checked on every connect.
     */
    privateNetworkHost: z.string().max(300).optional(),
  })
  .strict();
export type AgUiSavedProvider = z.infer<typeof SavedProviderSchema>;

const FileSchema = z
  .object({
    version: z.literal(1),
    providers: z.record(z.string().regex(AG_UI_PROVIDER_ID), SavedProviderSchema),
  })
  .strict();

/**
 * The checked endpoint for a saved provider. A private-network address parses only when the saved
 * host:port equals the one the Owner confirmed.
 */
export function savedEndpoint(saved: AgUiSavedProvider) {
  const loose = parseEndpoint(saved.url, { allowPrivate: true });
  const confirmed =
    saved.privateNetworkHost !== undefined && saved.privateNetworkHost === loose.hostPort;
  return {
    endpoint: confirmed ? loose : parseEndpoint(saved.url),
    privateNetworkConfirmed: confirmed,
  };
}

export type AgUiActor = "owner" | "viewer" | "agent";

export interface AgUiProviderView {
  id: string;
  label: string;
  host: string;
  frameworkLabel?: string;
  /** The header name that carries the key. Never the key or its value. */
  header?: string;
  hasCredential: boolean;
  disclosureConfirmed: boolean;
  privateNetworkConfirmed: boolean;
}

export interface SaveAgUiProviderInput {
  id: string;
  label: string;
  /** Omit on an existing provider to keep its saved address. */
  url?: string;
  frameworkLabel?: string;
  header?: string;
  /** The Owner's confirmation, for the address being saved, that the conversation leaves this computer. */
  confirmDisclosure?: boolean;
  /**
   * true: the Owner confirmed this exact host:port is on their own network. false: take the
   * confirmation back. Omitted: keep an earlier confirmation while the host:port is unchanged.
   */
  confirmPrivateNetwork?: boolean;
  /** Must equal the normalized URL: the Owner's confirmation that the conversation leaves this computer. */
  confirmUrl?: string;
}

/** The Owner-edited, host-private list of AG-UI providers. Reads fail closed to an empty list. */
export function createAgUiConfigStore(paseoHome: string) {
  const file = path.join(paseoHome, "ag-ui", "providers.json");
  function read(): Record<string, AgUiSavedProvider> {
    try {
      if (!existsSync(file)) return {};
      if (lstatSync(file).isSymbolicLink() || statSync(file).size > MAX_FILE) return {};
      return FileSchema.parse(JSON.parse(readFileSync(file, "utf8"))).providers;
    } catch {
      return {};
    }
  }
  return {
    read,
    write(providers: Record<string, AgUiSavedProvider>): void {
      writePrivateFileAtomicSync(
        file,
        JSON.stringify(FileSchema.parse({ version: 1, providers }), null, 2),
        { ownerOnlyAcl: true },
      );
    },
  };
}
export type AgUiConfigStore = ReturnType<typeof createAgUiConfigStore>;

/**
 * Owner-only management of AG-UI providers. Every operation checks the actor first, so a
 * Viewer or an agent is refused before any file is read or written. Nothing returned here
 * contains a key, a header value or a full URL.
 */
export function createAgUiConfigService(deps: {
  store: AgUiConfigStore;
  credentials: AgUiCredentialStore;
}) {
  const requireOwner = (actor: AgUiActor) => {
    if (actor !== "owner") throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_DENIED);
  };
  const view = (id: string, saved: AgUiSavedProvider): AgUiProviderView => {
    let host = "";
    let confirmed = false;
    let privateConfirmed = false;
    try {
      const checked = savedEndpoint(saved);
      host = checked.endpoint.hostPort;
      confirmed = saved.confirmedUrl === checked.endpoint.url;
      privateConfirmed = checked.privateNetworkConfirmed;
    } catch {
      // A private address the Owner has not confirmed still names its host for the panel.
      try {
        host = parseEndpoint(saved.url, { allowPrivate: true }).hostPort;
      } catch {
        host = "";
      }
    }
    return {
      id,
      label: saved.label,
      host,
      ...(saved.frameworkLabel ? { frameworkLabel: saved.frameworkLabel } : {}),
      ...(saved.header ? { header: saved.header } : {}),
      hasCredential: deps.credentials.has(id),
      disclosureConfirmed: confirmed,
      privateNetworkConfirmed: privateConfirmed,
    };
  };
  return {
    list(actor: AgUiActor): AgUiProviderView[] {
      requireOwner(actor);
      return Object.entries(deps.store.read()).map(([id, saved]) => view(id, saved));
    },
    save(actor: AgUiActor, input: SaveAgUiProviderInput): AgUiProviderView {
      requireOwner(actor);
      if (!AG_UI_PROVIDER_ID.test(input.id)) {
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      }
      const providers = deps.store.read();
      const previous = providers[input.id];
      const address = input.url ?? previous?.url;
      if (address === undefined) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      const hostPort = parseEndpoint(address, { allowPrivate: true }).hostPort;
      const { confirmed: privateConfirmed, revoking } = privateNetworkDecision(
        input,
        previous,
        hostPort,
      );
      // A private-network address is accepted only on the Owner's confirmation for this host:port.
      // Taking a confirmation back must still save: the endpoint stays listed, unconfirmed, and fails closed.
      const endpoint = parseEndpoint(address, { allowPrivate: privateConfirmed || revoking });
      if (input.confirmUrl !== undefined && input.confirmUrl !== endpoint.url) {
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.DISCLOSURE_UNCONFIRMED);
      }
      const confirmedUrl = disclosureToKeep(input, previous, endpoint.url);
      const saved = SavedProviderSchema.parse({
        label: input.label,
        url: endpoint.url,
        ...(input.frameworkLabel ? { frameworkLabel: input.frameworkLabel } : {}),
        ...(input.header ? { header: input.header } : {}),
        ...(confirmedUrl ? { confirmedUrl } : {}),
        ...(privateConfirmed ? { privateNetworkHost: hostPort } : {}),
      });
      providers[input.id] = saved;
      deps.store.write(providers);
      return view(input.id, saved);
    },
    setCredential(actor: AgUiActor, id: string, token: string): void {
      requireOwner(actor);
      if (!deps.store.read()[id]) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      deps.credentials.write(id, token);
    },
    clearCredential(actor: AgUiActor, id: string): void {
      requireOwner(actor);
      if (!deps.store.read()[id]) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      deps.credentials.remove(id);
    },
    remove(actor: AgUiActor, id: string): void {
      requireOwner(actor);
      const providers = deps.store.read();
      delete providers[id];
      deps.store.write(providers);
      deps.credentials.remove(id);
    },
  };
}

/** Whether this save carries the Owner's private-network confirmation, or takes one back. */
function privateNetworkDecision(
  input: SaveAgUiProviderInput,
  previous: AgUiSavedProvider | undefined,
  hostPort: string,
): { confirmed: boolean; revoking: boolean } {
  const held = previous?.privateNetworkHost === hostPort;
  return {
    confirmed: input.confirmPrivateNetwork ?? held,
    revoking: input.confirmPrivateNetwork === false && held,
  };
}

/** The address the disclosure is confirmed for: this save's confirmation, or an earlier one for the same address. */
function disclosureToKeep(
  input: SaveAgUiProviderInput,
  previous: AgUiSavedProvider | undefined,
  endpointUrl: string,
): string | undefined {
  if (input.confirmDisclosure === true || input.confirmUrl === endpointUrl) return endpointUrl;
  const unchanged =
    previous !== undefined &&
    input.confirmDisclosure !== false &&
    parseSafe(previous.url) === endpointUrl;
  return unchanged ? previous.confirmedUrl : undefined;
}

function parseSafe(url: string): string | null {
  try {
    return parseEndpoint(url, { allowPrivate: true }).url;
  } catch {
    return null;
  }
}
