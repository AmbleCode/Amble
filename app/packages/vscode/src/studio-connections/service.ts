/**
 * Extension-host-owned saved hosts and paired LAN/relay routes.
 *
 * This is the Studio equivalent of the app's saved-host owner, composed from the
 * public seams the client already publishes rather than a second implementation.
 * It owns:
 *
 * - the saved record set (metadata only) and explicit selection,
 * - credential storage, and only in SecretStorage,
 * - the host identity pin that authorises every route,
 * - the trust scopes a record was actually granted,
 * - producing a real `DaemonTransport` for an admitted owner channel.
 *
 * It does not own route selection, the encrypted channel handshake, pairing
 * enrollment, admission policy, revocation or the session protocol. Those stay
 * with the owner router, the E2EE channel, the owner's approval surface and the
 * host. No credential is read from disk, the browser record, a browser profile,
 * an environment file or another application's store: a credential exists here
 * only because a person typed it or an explicit pairing produced it.
 */
import type { DaemonTransport } from "@getpaseo/client";
import {
  METADATA_KEY,
  assertNoSecrets,
  deriveRecordId,
  isDirectOffer,
  parseCredential,
  parseLabel,
  parseLocalHome,
  parseOwnerOffer,
  parsePasswordUrl,
  parseSavedRoutes,
  parseSavedRoute,
  pinMatches,
  recordPin,
  secretKeyFor,
  type OpenPinnedOwnerRoute,
  type SavedStudioRoute,
  type SaveLocalHostInput,
  type SavePairedHostInput,
  type SavePasswordHostInput,
  type StudioOwnerDiscovery,
  type StudioOwnerRouterPort,
  type StudioSavedRoute,
} from "./records";

export type {
  OpenPinnedOwnerRoute,
  StudioOwnerDiscovery,
  StudioOwnerRouterPort,
  StudioSavedRoute,
} from "./records";
import { studioConnectionError } from "./errors";
import { admitChannel, type OpenedStudioRoute } from "./route";
import type { StudioOwnerOffer } from "./records";
import {
  ownerLanOfferFromSessionMessage,
  ownerOverlayOfferFromReady,
  ownerRelayOfferFromReady,
} from "@getpaseo/client/owner-routing";
import { studioOwnerRouteUrl } from "./transport";

export { studioOwnerRouteUrl };

/** SecretStorage. `vscode.SecretStorage` satisfies this exactly. */
export interface SecretStoragePort {
  get(key: string): Thenable<string | undefined>;
  store(key: string, value: string): Thenable<void>;
  delete(key: string): Thenable<void>;
}

/** Global metadata storage. `vscode.Memento` satisfies this. */
export interface MetadataStoragePort {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
}

/** VS Code workspace trust, re-read at every gate. */
export interface TrustPort {
  isTrusted(): boolean;
}

export interface StudioConnectionsDependencies {
  readonly secrets: SecretStoragePort;
  readonly metadata: MetadataStoragePort;
  readonly trust: TrustPort;
  readonly router: StudioOwnerRouterPort;
  /**
   * Bounded nearby discovery. Omit to disable the discovered-direct attempt; the
   * saved direct and relay routes still apply.
   */
  readonly discover?: StudioOwnerDiscovery;
  /** Cap on one admission exchange. */
  readonly admissionTimeoutMs?: number;
}

export interface StudioOpenOptions {
  readonly signal?: AbortSignal;
  /**
   * Receives frames the host sent after lyre.owner.ready, in order. A caller that
   * awaits this promise has not attached a listener yet, so those frames must be
   * forwarded rather than dropped.
   */
  readonly onFrames?: (data: unknown, isBinary: boolean) => void;
}

export interface StudioConnectionsService {
  /** Every saved record, metadata only. */
  list(): SavedStudioRoute[];
  get(id: string): SavedStudioRoute | undefined;
  /** Pinned current routes for the selected paired preview; contains no credential. */
  getPreviewRoute(id: string): StudioSavedRoute;
  /** Explicit pairing/import. Requires trust and stores the credential. */
  savePairedHost(input: SavePairedHostInput): Promise<SavedStudioRoute>;
  /** Explicit password host. Metadata in global storage, password in secrets. */
  savePasswordHost(input: SavePasswordHostInput): Promise<SavedStudioRoute>;
  /** Explicit local home metadata. No credential is created or migrated. */
  saveLocalHost(input: SaveLocalHostInput): Promise<SavedStudioRoute>;
  /** Removes the metadata and deletes the stored credential. */
  forget(id: string): Promise<void>;
  /**
   * Opens the selected host on a saved route and admits it with its stored
   * credential. Fails closed when the credential is gone, trust is withdrawn, or
   * the host refuses.
   */
  open(id: string, options?: StudioOpenOptions): Promise<OpenedStudioRoute>;
  /** Checks a direct route with the saved pin, sending no credential. */
  probeDirect(id: string, options?: { timeoutMs?: number }): Promise<StudioOwnerOffer | null>;
  /** Caches learned routes reported over an authenticated channel. */
  learn(id: string, route: StudioSavedRoute): void;
  dispose(): void;
}

export function createStudioConnectionsService(
  deps: StudioConnectionsDependencies,
): StudioConnectionsService {
  let disposed = false;
  /** Learned routes per record. Never persisted, so a revoked host's cache cannot outlive it. */
  const learnedRoutes = new Map<string, StudioSavedRoute>();

  function alive() {
    if (disposed) throw studioConnectionError("AMBLE_STUDIO_CONNECTION_DISPOSED");
  }

  function assertTrusted(operation: "save" | "open" | "probe" | "learn" | "forget") {
    if (deps.trust.isTrusted() !== true) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_UNTRUSTED", { operation });
    }
  }

  function all(): SavedStudioRoute[] {
    return parseSavedRoutes(deps.metadata.get(METADATA_KEY));
  }

  function find(id: string): SavedStudioRoute {
    const record = all().find((candidate) => candidate.id === id);
    if (!record) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_NOT_FOUND", { operation: "open" });
    }
    return record;
  }

  async function persist(records: readonly SavedStudioRoute[]) {
    // A record must never grow a secret while it is being written.
    for (const record of records) assertNoSecrets({ ...record });
    await deps.metadata.update(METADATA_KEY, records);
  }

  async function replace(next: SavedStudioRoute): Promise<SavedStudioRoute> {
    const records = all();
    const index = records.findIndex((candidate) => candidate.id === next.id);
    if (index >= 0) records[index] = next;
    else records.push(next);
    await persist(records);
    return next;
  }

  function pin(record: SavedStudioRoute) {
    return recordPin(record);
  }

  function hasDirectRoute(route: StudioSavedRoute): boolean {
    return Boolean(route.lanOffer ?? route.overlayOffer) || isDirectOffer(route.offer);
  }

  /** Saved offer plus any route learned over an authenticated channel. */
  function routeFor(record: SavedStudioRoute): StudioSavedRoute {
    const cached = learnedRoutes.get(record.id);
    if (cached) return cached;
    const offer = record.offer;
    if (!offer) {
      throw studioConnectionError("AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE", {
        operation: "open",
        recordId: record.id,
      });
    }
    return { offer };
  }

  function missingCredential(id: string, operation: "open"): never {
    throw studioConnectionError("AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING", {
      operation,
      recordId: id,
    });
  }

  return {
    list: () => all(),

    get(id) {
      return all().find((record) => record.id === id);
    },

    getPreviewRoute(id) {
      alive();
      assertTrusted("open");
      return structuredClone(routeFor(find(id)));
    },

    async savePairedHost(input) {
      alive();
      assertTrusted("save");
      const label = parseLabel(input.label);
      const offer = parseOwnerOffer(input.offer);
      const credential = parseCredential(input.credential);
      // A paired record's address is the relay endpoint or the LAN endpoint it
      // was created with, which is what makes a re-import update the same host.
      const address = isDirectOffer(offer)
        ? `${offer.endpoint.address}:${offer.endpoint.port}`
        : offer.relayEndpoint;
      const record = parseSavedRoute({
        version: 1,
        id: input.id ?? deriveRecordId("paired", offer, address),
        label,
        kind: "paired",
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        offer,
        permissions: input.permissions,
        ...(input.pairedAt === undefined ? {} : { pairedAt: input.pairedAt }),
      });
      // The credential is written first so metadata never names a record whose
      // secret is missing; a failed write leaves no dangling saved host.
      await deps.secrets.store(secretKeyFor(record.id), credential);
      return replace(record);
    },

    async savePasswordHost(input) {
      alive();
      assertTrusted("save");
      const label = parseLabel(input.label);
      const url = parsePasswordUrl(input.url);
      const password = parseCredential(input.password);
      const record = parseSavedRoute({
        version: 1,
        id: input.id ?? deriveRecordId("password", { serverId: url }, url),
        label,
        kind: "password",
        // No identity pin and no offer: a password host is not a paired
        // principal. Its authority is the password in SecretStorage.
        url,
      });
      await deps.secrets.store(secretKeyFor(record.id), password);
      return replace(record);
    },

    async saveLocalHost(input) {
      alive();
      assertTrusted("save");
      const label = parseLabel(input.label);
      const home = parseLocalHome(input.home);
      const id = input.id ?? deriveRecordId("local", { serverId: home }, home);
      const record = parseSavedRoute({
        version: 1,
        id,
        label,
        kind: "local",
        // No identity pin and no offer: a local home is not a paired host, so a
        // learned owner route can never be attributed to it.
        localHome: home,
      });
      // Deliberately no secrets write. An existing credential for this id is
      // removed rather than reused: a local home is never a password host.
      await deps.secrets.delete(secretKeyFor(id));
      return replace(record);
    },

    async forget(id) {
      alive();
      assertTrusted("forget");
      const records = all().filter((record) => record.id !== id);
      if (records.length === all().length) {
        throw studioConnectionError("AMBLE_STUDIO_CONNECTION_NOT_FOUND", { operation: "forget" });
      }
      await deps.secrets.delete(secretKeyFor(id));
      learnedRoutes.delete(id);
      await persist(records);
    },

    async open(
      id,
      options: { signal?: AbortSignal; onFrames?: (data: unknown, isBinary: boolean) => void } = {},
    ) {
      alive();
      assertTrusted("open");
      const record = find(id);
      if (record.kind === "local") {
        // A local home has no owner credential; the existing local-IPC owner
        // resolves and binds it. This service deliberately does not open one.
        throw studioConnectionError("AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING", {
          operation: "open",
          recordId: id,
        });
      }
      if (record.kind === "paired" && !record.granted.includes("daemon.read")) {
        throw studioConnectionError("AMBLE_STUDIO_CONNECTION_SCOPE_DENIED", {
          operation: "open",
          recordId: id,
          requiredPermission: "daemon.read",
          grantedPermissions: record.permissions,
        });
      }
      // Each surface owns a separately admitted channel, including during overlap.
      const secretKey = secretKeyFor(id);
      if (!(await deps.secrets.get(secretKey))) missingCredential(id, "open");
      const route = routeFor(record);
      const openRoute: OpenPinnedOwnerRoute = (offer, signal) => {
        if (!pinMatches(offer, pin(record))) {
          return Promise.reject(
            studioConnectionError("AMBLE_STUDIO_CONNECTION_IDENTITY_DENIED", {
              operation: "open",
              recordId: id,
            }),
          );
        }
        return deps.router.openPinnedRoute(offer, signal);
      };
      let channel: DaemonTransport;
      try {
        channel = deps.discover
          ? await deps.router.openDiscovered(route, openRoute, deps.discover, options?.signal)
          : await deps.router.openSaved(route, openRoute, options?.signal);
      } catch (error) {
        if (error instanceof Error && error.name === "StudioConnectionError") throw error;
        const hostCode =
          typeof (error as { message?: unknown })?.message === "string"
            ? (error as { message: string }).message
            : "";
        if (/^(?:OWNER_CONNECTION_CLOSED|E2EE_UPDATE_REQUIRED)$/.test(hostCode)) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE", {
            operation: "open",
            recordId: id,
            hostCode,
          });
        }
        throw studioConnectionError("AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE", {
          operation: "open",
          recordId: id,
        });
      }
      // Trust is re-read after the channel opened and before the credential is
      // read, so a workspace that lost trust mid-connect sends nothing.
      try {
        assertTrusted("open");
      } catch (error) {
        try {
          channel.close(1000, "Workspace not trusted");
        } catch {
          /* The channel has already closed. */
        }
        throw error;
      }
      return admitChannel({
        channel,
        record,
        signal: options?.signal,
        timeoutMs: deps.admissionTimeoutMs,
        isTrusted: () => deps.trust.isTrusted() === true,
        ...(options?.onFrames ? { onFrames: options.onFrames } : {}),
        readCredential: async () => {
          const credential = await deps.secrets.get(secretKey);
          if (!credential) missingCredential(id, "open");
          return credential;
        },
        onLearned: (next) => learnedRoutes.set(id, next),
      });
    },

    async probeDirect(id, options) {
      alive();
      assertTrusted("probe");
      const record = find(id);
      if (!deps.router.probeDirect || !deps.discover) return null;
      const route = routeFor(record);
      if (!hasDirectRoute(route)) return null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 10_000);
      timer.unref?.();
      try {
        const found = await deps.router.probeDirect(
          route,
          (offer, signal) => deps.router.openPinnedRoute(offer, signal),
          deps.discover,
          controller.signal,
        );
        if (!found) return null;
        if (!pinMatches(found, pin(record))) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_IDENTITY_DENIED", {
            operation: "probe",
            recordId: id,
          });
        }
        return found;
      } finally {
        clearTimeout(timer);
      }
    },

    learn(id, route) {
      alive();
      assertTrusted("learn");
      const record = find(id);
      // A record with no paired identity has nothing to pin a learned route to,
      // so there is nothing to cache.
      if (!record.offer) return;
      const merged = mergeLearned(routeFor(record), route, record);
      learnedRoutes.set(id, merged);
    },

    dispose() {
      // Releases bookkeeping only. An open channel belongs to whoever received
      // the OpenedStudioRoute; this never closes a saved host or revokes a grant.
      disposed = true;
      learnedRoutes.clear();
    },
  };

  /**
   * Caches learned routes beside a saved record. Each is validated by the
   * owner router's own pinning helpers against the record's saved offer; a
   * mismatch raises there and becomes a substitution refusal here.
   */
  function mergeLearned(
    base: StudioSavedRoute,
    incoming: StudioSavedRoute,
    record: SavedStudioRoute,
  ): StudioSavedRoute {
    const identity = record.offer;
    if (!identity) return base;
    const learned: Partial<StudioSavedRoute> = {};
    const learn = (
      run: (frame: Record<string, unknown>) => unknown,
      key: keyof StudioSavedRoute,
    ) => {
      const value = incoming[key];
      if (!value) return;
      try {
        // The owner helpers read a whole `lyre.owner.ready` frame, so the
        // single offer this caller supplied is wrapped in that shape rather than
        // parsed a second way here.
        const frame = { type: "lyre.owner.ready", [key]: value } as Record<string, unknown>;
        const pinned = run(frame);
        if (pinned) (learned as Record<string, unknown>)[key] = pinned;
      } catch {
        throw studioConnectionError("AMBLE_STUDIO_CONNECTION_IDENTITY_DENIED", {
          operation: "learn",
          recordId: record.id,
        });
      }
    };
    learn((frame) => ownerRelayOfferFromReady(frame, identity), "relayOffer");
    learn((frame) => ownerLanOfferFromSessionMessage(frame, identity), "lanOffer");
    learn((frame) => ownerOverlayOfferFromReady(frame, identity), "overlayOffer");
    return { ...base, ...learned };
  }
}

/** Exported for the parent's adapter, and for asserting the URL in tests. */
