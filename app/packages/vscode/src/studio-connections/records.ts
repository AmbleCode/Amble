/**
 * Saved Studio host records: metadata without secrets.
 *
 * A record is what a person explicitly chose and may see in a picker. It holds
 * the host's identity pin, the original offer that was paired, the permissions
 * that pairing actually granted, and the key under which the credential lives in
 * SecretStorage. It never holds a credential, a credential hash, a pairing code,
 * an access token or a socket path.
 *
 * Validation is delegated to the protocol's own schemas. This module does not
 * restate an offer shape, a permission list or a route path; if the protocol
 * changes, this follows it rather than disagreeing with it.
 */
import { DAEMON_PERMISSIONS, type DaemonPermission } from "@getpaseo/protocol/daemon-permissions";
import {
  OwnerConnectionOfferSchema,
  type OwnerConnectionOffer,
} from "@getpaseo/protocol/owner-lan";
import type { SavedOwnerRoute } from "@getpaseo/client/owner-routing";
import { studioConnectionError } from "./errors";

export type StudioOwnerOffer = OwnerConnectionOffer;
export type KnownDaemonPermission = DaemonPermission;

const KNOWN = new Set<string>(DAEMON_PERMISSIONS);

const LABEL = /^.{1,80}$/;
const RECORD_ID = /^[A-Za-z0-9._-]{1,128}$/;

export function isDirectOffer(
  offer: StudioOwnerOffer,
): offer is Exclude<StudioOwnerOffer, { relayEndpoint: string }> {
  return "kind" in offer;
}

/** Parses one offer with the protocol's own union. */
export function parseOwnerOffer(value: unknown): StudioOwnerOffer {
  const parsed = OwnerConnectionOfferSchema.safeParse(value);
  if (!parsed.success) {
    throw studioConnectionError("AMBLE_STUDIO_CONNECTION_INVALID_INPUT", { operation: "save" });
  }
  return parsed.data;
}

export type SavedStudioRouteKind = "paired" | "password" | "local";

/** One explicitly saved host. Contains no secret of any kind. */
export interface SavedStudioRoute {
  readonly version: 1;
  readonly id: string;
  readonly label: string;
  readonly kind: SavedStudioRouteKind;
  /**
   * Identity pin. Present only on a paired record, and mandatory there: it is the
   * authority for every route. A password or local host has no paired principal,
   * so it has no pin and can never accept a learned owner route.
   */
  readonly serverId?: string;
  readonly daemonPublicKeyB64?: string;
  /**
   * The original offer the person paired. Only a paired record has one; learned
   * routes are cached beside it and never replace it.
   */
  readonly offer?: StudioOwnerOffer;
  /** Permissions this record was granted, in the order granted. */
  readonly permissions: readonly string[];
  /** The members of that set this client recognises. The rest grant nothing. */
  readonly granted: readonly KnownDaemonPermission[];
  readonly pairedAt?: number;
  /** Explicit local home metadata. No credential and no socket path. */
  readonly localHome?: string;
  /** Password records only: the exact ws/wss /ws address that was saved. */
  readonly url?: string;
}

/** The owner router's own saved-route record. Re-exported, not restated. */
export type StudioSavedRoute = SavedOwnerRoute;

/**
 * Bounded nearby discovery, supplied by the parent. This module owns no
 * multicast socket, listener or timer.
 */
export type StudioOwnerDiscovery = (
  onUpdate?: (hosts: unknown) => void,
  signal?: AbortSignal,
) => Promise<unknown>;

/**
 * Opens one pinned, already-encrypted channel for an offer. The signature is the
 * owner router's own `open`, so its selectors pass straight through.
 */
export type OpenPinnedOwnerRoute = (
  offer: StudioOwnerOffer,
  signal?: AbortSignal,
) => Promise<import("@getpaseo/client").DaemonTransport>;

/**
 * Route selection, delegated to the owner router the client already publishes
 * (`@getpaseo/client/owner-routing`). Signatures mirror that module's
 * `openSavedOwnerChannel`, `openDiscoveredOwnerChannel` and
 * `probeOwnerDirectRoute`, so the adapter is a pass-through.
 */
export interface StudioOwnerRouterPort {
  openPinnedRoute: OpenPinnedOwnerRoute;
  openSaved(
    record: StudioSavedRoute,
    open: OpenPinnedOwnerRoute,
    signal?: AbortSignal,
  ): Promise<import("@getpaseo/client").DaemonTransport>;
  openDiscovered(
    record: StudioSavedRoute,
    open: OpenPinnedOwnerRoute,
    discover: StudioOwnerDiscovery,
    signal?: AbortSignal,
  ): Promise<import("@getpaseo/client").DaemonTransport>;
  /** Checks a direct route with the saved pin and sends no admission credential. */
  probeDirect?(
    record: StudioSavedRoute,
    open: OpenPinnedOwnerRoute,
    discover: StudioOwnerDiscovery,
    signal: AbortSignal,
  ): Promise<StudioOwnerOffer | null>;
}

/** The protocol's permission tuple, re-exported so callers need one import. */
export const KNOWN_DAEMON_PERMISSIONS = DAEMON_PERMISSIONS;

/** Metadata key. Fixed, so an unknown key is never merged into our record set. */
export const METADATA_KEY = "lyre.studio.savedHosts";

/** SecretStorage key for a record's credential. Derived, never stored in metadata. */
export function secretKeyFor(id: string): string {
  return `lyre.studio.host.credential:${id}`;
}

/** The identity pin of a saved record, or a refusal when it has none. */
export function recordPin(record: SavedStudioRoute): {
  serverId: string;
  daemonPublicKeyB64: string;
} {
  if (!record.serverId || !record.daemonPublicKeyB64) {
    throw studioConnectionError("AMBLE_STUDIO_CONNECTION_IDENTITY_DENIED", {
      operation: "open",
      recordId: record.id,
    });
  }
  return { serverId: record.serverId, daemonPublicKeyB64: record.daemonPublicKeyB64 };
}

function invalid(operation?: "save" | "learn"): never {
  throw studioConnectionError("AMBLE_STUDIO_CONNECTION_INVALID_INPUT", { operation });
}

function readPermissions(value: unknown, required: boolean): readonly string[] {
  // A record with no required scope may legitimately carry an empty set.
  if (!required && (value === undefined || (Array.isArray(value) && value.length === 0))) return [];
  if (!Array.isArray(value) || !value.length) invalid("save");
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    // A permission this client does not know is tolerated and kept, because the
    // host may be newer. It is never treated as authority; `granted` decides.
    if (typeof item !== "string" || !/^[a-z][a-z0-9]*\.[a-z][a-z0-9]*$/.test(item)) invalid("save");
    if (seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

function readOptionalPin(value: Record<string, unknown>): {
  serverId?: string;
  daemonPublicKeyB64?: string;
} {
  const serverId = value.serverId;
  const daemonPublicKeyB64 = value.daemonPublicKeyB64;
  if (serverId === undefined && daemonPublicKeyB64 === undefined) return {};
  if (
    typeof serverId !== "string" ||
    typeof daemonPublicKeyB64 !== "string" ||
    !serverId ||
    !daemonPublicKeyB64
  ) {
    throw studioConnectionError("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
  }
  return { serverId, daemonPublicKeyB64 };
}

/** The kind-specific payload each record kind owns. */
function readKindDetail(
  record: Record<string, unknown>,
  kind: "paired" | "password" | "local",
): Pick<SavedStudioRoute, "offer" | "url" | "localHome"> {
  if (kind === "local") {
    const home = record.localHome;
    if (typeof home !== "string" || !home) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
    }
    return { localHome: home } as Pick<SavedStudioRoute, "offer" | "url" | "localHome">;
  }
  if (kind === "password") {
    const url = record.url;
    if (typeof url !== "string" || !url) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
    }
    return { url } as Pick<SavedStudioRoute, "offer" | "url" | "localHome">;
  }
  return { offer: parseOwnerOffer(record.offer) } as Pick<
    SavedStudioRoute,
    "offer" | "url" | "localHome"
  >;
}

const DEVELOPER_PRESET = ["workspace.read", "workspace.write", "daemon.read"] as const;

/**
 * The Developer access level is retired (owner decision 2026-11-16). A saved paired record whose
 * granted permissions are exactly the old Developer preset is read as a Viewer: it shrinks to the
 * single read marker and never widens. Owner records and records with any other set are returned
 * unchanged. The narrowed record is persisted by the next save.
 *
 * COMPAT(developerRole): remove after 2027-05-16 (docs/protocol-compatibility.md).
 */
export function savedPermissionsAsViewer(permissions: readonly string[]): readonly string[] {
  const unique = new Set(permissions);
  return unique.size === DEVELOPER_PRESET.length && DEVELOPER_PRESET.every((p) => unique.has(p))
    ? ["daemon.read"]
    : permissions;
}

export function parseSavedRoute(value: unknown): SavedStudioRoute {
  if (
    typeof value !== "object" ||
    value === null ||
    (value as { version?: unknown }).version !== 1
  ) {
    throw studioConnectionError("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
  }
  const record = value as Record<string, unknown>;
  const id = record.id;
  const label = record.label;
  const kind = record.kind;
  if (
    typeof id !== "string" ||
    !RECORD_ID.test(id) ||
    typeof label !== "string" ||
    !LABEL.test(label) ||
    (kind !== "paired" && kind !== "password" && kind !== "local")
  ) {
    throw studioConnectionError("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
  }
  if (kind === "paired") {
    // A paired record's identity comes from its own offer, so a pin that
    // disagrees with it is a substitution rather than a stale record.
    const offer = parseOwnerOffer(record.offer);
    if (
      offer.serverId !== record.serverId ||
      offer.daemonPublicKeyB64 !== record.daemonPublicKeyB64
    ) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_IDENTITY_DENIED", { operation: "save" });
    }
  }
  const pin = readOptionalPin(record);
  const permissions = savedPermissionsAsViewer(
    readPermissions(record.permissions, kind === "paired"),
  );
  const granted = permissions.filter((permission): permission is KnownDaemonPermission =>
    KNOWN.has(permission),
  );
  return {
    version: 1,
    id,
    label,
    kind,
    ...pin,
    permissions,
    granted,
    ...(typeof record.pairedAt === "number" && Number.isFinite(record.pairedAt)
      ? { pairedAt: record.pairedAt }
      : {}),
    ...readKindDetail(record, kind),
  };
}

/** Reads the whole stored set, dropping unusable members instead of failing the list. */
export function parseSavedRoutes(value: unknown): SavedStudioRoute[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: SavedStudioRoute[] = [];
  for (const item of value) {
    try {
      const record = parseSavedRoute(item);
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      result.push(record);
    } catch {
      // One corrupt member must not hide every other saved host.
    }
  }
  return result;
}

/** Explicit pairing/import/selection inputs. No credential is stored here. */
export interface SavePairedHostInput {
  readonly label: string;
  readonly offer: unknown;
  /** Written to SecretStorage only. Never persisted, logged or returned. */
  readonly credential: string;
  readonly permissions: readonly string[];
  readonly pairedAt?: number;
  /** Person-supplied id, so re-importing the same host updates rather than duplicates. */
  readonly id?: string;
}

export interface SavePasswordHostInput {
  readonly label: string;
  /** Exact ws/wss address ending in /ws, without credentials or a query. */
  readonly url: string;
  readonly password: string;
  readonly id?: string;
}

export interface SaveLocalHostInput {
  readonly label: string;
  /** Explicit absolute home the person selected. Metadata only; no credential. */
  readonly home: string;
  readonly id?: string;
}

export function parsePasswordUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) invalid("save");
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    invalid("save");
  }
  if (
    !["ws:", "wss:"].includes(url.protocol) ||
    url.pathname !== "/ws" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.hostname
  ) {
    invalid("save");
  }
  // Normalise so the same host does not produce two saved records.
  return url.toString();
}

export function parseLabel(value: unknown): string {
  if (typeof value !== "string") invalid("save");
  const trimmed = value.trim();
  if (!LABEL.test(trimmed)) invalid("save");
  return trimmed;
}

export function parseCredential(value: unknown): string {
  if (typeof value !== "string") invalid("save");
  const trimmed = value.trim();
  // A credential is at most 128 characters in every owner invitation the
  // protocol defines. Anything longer is not a credential and is sent nowhere.
  if (!trimmed || trimmed.length > 128) invalid("save");
  return trimmed;
}

export function parseLocalHome(value: unknown): string {
  if (typeof value !== "string") invalid("save");
  const trimmed = value.trim();
  if (
    !trimmed ||
    Array.from(trimmed).some((character) => character.charCodeAt(0) < 32) ||
    trimmed.split(/[\\/]/).some((part) => part === "." || part === "..") ||
    !(trimmed.startsWith("/") || /^[A-Za-z]:[\\/]/.test(trimmed))
  ) {
    invalid("save");
  }
  return trimmed;
}

/** A deterministic id so re-importing one host updates its record. */
export function deriveRecordId(
  kind: SavedStudioRouteKind,
  pin: { serverId: string },
  address: string,
): string {
  const raw = `${kind}:${pin.serverId}:${address}`.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
  return raw.slice(0, 128) || "host";
}

/** Rejects a record that has grown a secret before it is written or shown. */
export function assertNoSecrets(record: Record<string, unknown>): void {
  const forbidden = /^(?:credential|password|secret|token|code|accessToken|authorization|hash)$/i;
  for (const key of Object.keys(record)) {
    if (forbidden.test(key)) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_METADATA_INVALID", {
        operation: "save",
      });
    }
  }
}

/** Pins a route to a saved record's identity. A mismatch is a substitution. */
export function pinMatches(
  offer: StudioOwnerOffer,
  pin: { serverId: string; daemonPublicKeyB64: string },
): boolean {
  return offer.serverId === pin.serverId && offer.daemonPublicKeyB64 === pin.daemonPublicKeyB64;
}
