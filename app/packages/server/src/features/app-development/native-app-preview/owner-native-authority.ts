import {
  NativePreviewOwnerGrantScopeSchema,
  NativePreviewOwnerGrantsSchema,
  type NativePreviewOwnerGrantScope,
} from "@getpaseo/protocol/native-preview";
import type { PairingSnapshot, Principal } from "../../pairing/client-identity/index.js";
import { isReviewerPrincipal } from "../../pairing/reviewer-pairing/index.js";

/**
 * Native preview authority for host pairings (`remote:<principalId>`).
 *
 * An Owner is admitted without a per-target grant (ADR-0038 amendment,
 * 2026-11-25). Every other pairing here (a Viewer, a retired Developer record or
 * a Reviewer) needs one stored grant matching project, workspace and native
 * target at a level that covers the request (`control` covers `view`). The
 * app-only family has its own store and `PreviewAccess.allowsNative`.
 *
 * Every call reads the live snapshot. Nothing is cached, so a revoked pairing or
 * a removed grant stops the next frame without waiting for a disconnect.
 */
export interface OwnerNativePreviewAuthority {
  /**
   * Live authority for one native preview binding. Denies on an unknown,
   * revoked, unscoped or malformed request; it never throws.
   */
  allows(principalId: string, scope: NativePreviewOwnerGrantScope): boolean;
  /**
   * Host owner action: replace this pairing's native preview grants. Replaces
   * rather than merges, so a grant the owner removed cannot survive a later
   * update. An empty list is a revocation.
   */
  assign(principalId: string, scopes: readonly NativePreviewOwnerGrantScope[]): void;
  /** Host owner action: drop the capability without unpairing the device. */
  revoke(principalId: string): void;
  /** What the owner surface reports back; never the record's other fields. */
  list(principalId: string): NativePreviewOwnerGrantScope[];
}

/**
 * Strict on purpose: a project scope, the Viewer mark, a Reviewer id or a missing
 * host-management permission all mean this pairing is not an Owner.
 */
const OWNER_MARKERS = ["access.manage", "daemon.manage", "workspace.read", "workspace.write"];
const isOwnerRecord = (principal: Principal) =>
  !principal.viewer &&
  !principal.projectIds &&
  !isReviewerPrincipal(principal.id) &&
  OWNER_MARKERS.every((permission) => principal.permissions.includes(permission));

const sameScope = (
  granted: NativePreviewOwnerGrantScope,
  requested: NativePreviewOwnerGrantScope,
) =>
  granted.projectId === requested.projectId &&
  granted.workspaceId === requested.workspaceId &&
  granted.targetId === requested.targetId;

/**
 * Only the pairing store's whitelisted denial codes may leave a transaction:
 * anything else is treated as store corruption and blocks the store. The
 * principal-level denial therefore reuses an existing code. The scope-level
 * denial below is raised before any transaction opens, so it cannot reach the
 * store; it is a bounded fixed string and never carries the caller's input.
 */
const PRINCIPAL_DENIED = "OWNER_CREDENTIAL_DENIED";
const SCOPE_DENIED = "PREVIEW_ACCESS_DENIED";

function parseScope(value: unknown): NativePreviewOwnerGrantScope {
  return NativePreviewOwnerGrantScopeSchema.parse(value);
}

const scopeKey = (scope: NativePreviewOwnerGrantScope) =>
  `${scope.projectId}\0${scope.workspaceId}\0${scope.targetId}`;

/**
 * One entry per project/workspace/target, at the strongest requested level.
 * That is the union of what the caller asked for and never more, and it keeps
 * the stored set canonical so its order does not depend on the order the owner
 * surface happened to send.
 */
function collapse(scopes: readonly NativePreviewOwnerGrantScope[]): NativePreviewOwnerGrantScope[] {
  const strongest = new Map<string, NativePreviewOwnerGrantScope>();
  for (const scope of scopes) {
    const key = scopeKey(scope);
    const held = strongest.get(key);
    if (!held || (held.grant === "view" && scope.grant === "control")) strongest.set(key, scope);
  }
  return [...strongest.entries()]
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([, scope]) => scope);
}

/**
 * Composition owns one instance for the daemon lifetime. It holds no state
 * beyond the pairing snapshot, so a restart and a fresh instance observe the
 * same grants.
 */
export function createOwnerNativePreviewAuthority(
  store: Pick<PairingSnapshot, "read" | "transaction">,
): OwnerNativePreviewAuthority {
  /** The one live read that decides a frame. */
  const allows = (principalId: string, scope: NativePreviewOwnerGrantScope): boolean => {
    let requested: NativePreviewOwnerGrantScope;
    try {
      requested = parseScope(scope);
    } catch {
      return false;
    }
    if (!principalId) return false;
    let state;
    try {
      state = store.read();
    } catch {
      // An unreadable or blocked store is not authority.
      return false;
    }
    const principal = state.owners.find((entry) => entry.id === principalId && !entry.revoked);
    if (!principal) return false;
    if (isOwnerRecord(principal)) return true;
    // The stored permission list is read directly rather than projected through
    // this build's known permissions. These two checks only ever narrow, so a
    // stored name this build does not recognise cannot become authority.
    // A Viewer (converted Developer record, ADR-0146) holds no workspace permission; its
    // explicit grants below are its whole authority, so it needs no permission narrowing.
    if (
      !principal.viewer &&
      (!principal.permissions.includes("workspace.read") ||
        !principal.permissions.includes("workspace.write"))
    )
      return false;
    if (principal.projectIds && !principal.projectIds.includes(requested.projectId)) return false;
    return (principal.nativePreviewGrants ?? []).some(
      (granted) =>
        sameScope(granted, requested) &&
        (granted.grant === "control" || requested.grant === "view"),
    );
  };

  /**
   * Host owner action: replace this pairing's native preview grants. Replaces
   * rather than merges, so a grant the owner removed cannot survive a later
   * update. An empty list is a revocation.
   *
   * Entries naming the same project/workspace/target are collapsed to the
   * strongest level, which is the union of exactly what the caller asked for
   * and never more. The stored set is therefore canonical and its order does not
   * depend on the order the owner surface happened to send.
   */
  const assign = (principalId: string, scopes: readonly NativePreviewOwnerGrantScope[]): void => {
    // Parse the whole list through the persisted schema before the transaction.
    // The bound has to be enforced here: a record that only the store's own
    // revalidation would reject would block the pairing store for the whole
    // daemon, which is a far worse outcome than a refused request.
    let parsed: NativePreviewOwnerGrantScope[];
    try {
      parsed = collapse(NativePreviewOwnerGrantsSchema.parse(scopes));
    } catch {
      throw new Error(SCOPE_DENIED);
    }
    store.transaction((state) => {
      const principal = state.owners.find((entry) => entry.id === principalId && !entry.revoked);
      if (!principal) throw new Error(PRINCIPAL_DENIED);
      if (!parsed.length) delete principal.nativePreviewGrants;
      else principal.nativePreviewGrants = parsed;
    });
  };

  return {
    allows,
    assign,
    revoke(principalId: string): void {
      store.transaction((state) => {
        const principal = state.owners.find((entry) => entry.id === principalId);
        if (!principal) throw new Error(PRINCIPAL_DENIED);
        delete principal.nativePreviewGrants;
      });
    },
    list(principalId: string): NativePreviewOwnerGrantScope[] {
      return (
        store.read().owners.find((entry) => entry.id === principalId)?.nativePreviewGrants ?? []
      ).map((scope) => Object.assign({}, scope));
    },
  };
}
