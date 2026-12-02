import type {
  AmbleRoutingEntry,
  AmbleRoutingHealth,
  AmbleRoutingList,
  AmbleRoutingListSnapshot,
  AmbleRoutingUsageEntry,
} from "@getpaseo/protocol/amble-routing";

export type {
  AmbleRoutingEntry,
  AmbleRoutingHealth,
  AmbleRoutingList,
  AmbleRoutingListSnapshot,
  AmbleRoutingUsageEntry,
};

/** A model one saved connection can run. Labels only, never a credential. */
export interface RoutingModelOption {
  id: string;
  label: string;
}

/** A permission mode a connection's provider offers. Labels only. */
export interface RoutingModeOption {
  id: string;
  label: string;
}

/**
 * A saved key or login the person can route through, taken from the host's provider snapshot.
 * `id` is the wire `providerId`. `serviceId` groups connections of the same vendor.
 */
export interface RoutingConnectionOption {
  id: string;
  label: string;
  kind: "key" | "login" | "other";
  serviceId: string;
  serviceLabel: string;
  /** Unpaid or free-tier source whose provider may use chats to improve its products. */
  freeTier?: boolean;
  models: RoutingModelOption[];
  /** Modes the provider offers for a new chat; empty when it reports none. */
  modes: RoutingModeOption[];
  /** The provider finished loading and offers no permission modes at all. */
  modeless?: boolean;
}

/** `unknown`: the request may or may not have reached the host (a timeout). */
export type AmbleRoutingErrorKind =
  | "offline"
  | "denied"
  | "unsupported"
  | "conflict"
  | "failed"
  | "unknown";

export class AmbleRoutingError extends Error {
  readonly kind: AmbleRoutingErrorKind;
  /** The host's diagnostic code, when it sent one. */
  readonly code?: string;
  constructor(kind: AmbleRoutingErrorKind, message?: string, code?: string) {
    super(message ?? kind);
    this.name = "AmbleRoutingError";
    this.kind = kind;
    this.code = code;
  }
}

/**
 * Set by the host when it quarantined a damaged or newer-version list file and started with an
 * empty list. The field is not in the shared schema yet: this is the shape the UI reads, an
 * optional `diagnostic: { code, message }` beside `warnings` in the list snapshot.
 */
export interface RoutingListDiagnostic {
  code: string;
  message: string;
}

export function readListDiagnostic(snapshot: object | null): RoutingListDiagnostic | null {
  const value = (snapshot as { diagnostic?: unknown } | null)?.diagnostic;
  if (typeof value !== "object" || value === null) return null;
  const { code, message } = value as { code?: unknown; message?: unknown };
  if (typeof code !== "string") return null;
  return { code, message: typeof message === "string" ? message : "" };
}

export interface AmbleRoutingUsage {
  entries: AmbleRoutingUsageEntry[];
  /** The entry a new request would use now; absent when none can run. */
  activeEntryId?: string;
  /** Absent on hosts older than the health snapshot. */
  health?: AmbleRoutingHealth;
}

/** The narrow operations the view needs; the host adapter maps them to the RPC. */
export interface AmbleRoutingClient {
  getList(): Promise<AmbleRoutingListSnapshot>;
  saveList(list: AmbleRoutingList, expectedRevision: string): Promise<AmbleRoutingListSnapshot>;
  getUsage(): Promise<AmbleRoutingUsage>;
}

/** What a row reports. `off` and `unavailable` come from local facts, the rest from usage. */
export type RoutingRowStatus =
  | { kind: "active" }
  | { kind: "ready" }
  | { kind: "cooling_down"; untilMs: number | null }
  | { kind: "needs_attention"; reason: "sign_in" | "connection_missing" | "error" }
  | { kind: "off" };

export interface RoutingRowModel {
  entry: AmbleRoutingEntry;
  enabled: boolean;
  /** Display name for the model: catalog label, falling back to the saved id. */
  modelLabel: string;
  /** The person's name for the key or login, or null when it no longer exists. */
  connectionLabel: string | null;
  serviceLabel: string | null;
  connectionKind: RoutingConnectionOption["kind"] | null;
  freeTier: boolean;
  /** Modes the entry's provider offers, for the starting-mode picker. */
  modes: RoutingModeOption[];
  /** The saved starting mode, or null for the provider's own default. */
  defaultModeId: string | null;
  /** The provider offers no permission modes, so a switch onto it needs the owner's opt-in. */
  offersNoModes: boolean;
  /** The owner's opt-in to run a chat on this provider's own default approvals. */
  acceptsProviderDefaultMode: boolean;
  /** Host-reported credential class, falling back to the saved connection's kind. */
  subscription: boolean;
  /** The host never picks this entry on its own; `policyNote` says why when it does. */
  manualOnly: boolean;
  policyNote: string | null;
  /** Host warnings that name this entry, shown as the host wrote them. */
  warnings: string[];
  status: RoutingRowStatus;
}
