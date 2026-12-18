export type PlacementBackendKind = "amble-cloud" | "local-container" | "host";

export type IsolatedBackendKind = Exclude<PlacementBackendKind, "host">;

/** Why a bot did not land on the isolated computer the owner preferred. */
export type PlacementFallbackReason =
  | "SWITCH_OFF"
  | "NO_ENTITLEMENT"
  | "WEB_ACCESS_OFF"
  | "NO_CAPACITY"
  | "NO_RUNTIME"
  | "REVOKED"
  | "BACKEND_ERROR";

export type EgressPolicy =
  | { mode: "deny-all" }
  | { mode: "allow-list"; hosts: readonly string[] }
  /** Public internet, without private ranges, metadata addresses or mail-sending ports. */
  | { mode: "open" };

/** Default-deny until the owner (or the bot's setup) sets an allow-list. */
export const DEFAULT_EGRESS_POLICY: EgressPolicy = { mode: "deny-all" };

export interface PlacementRequest {
  botId: string;
  /** Bot-owned hidden workspace hint; used only by the host backend. */
  hostWorkspaceHint?: string;
  egress?: EgressPolicy;
  /** Parent environment; only allow-listed variables reach the bot shell. */
  env?: Readonly<Record<string, string | undefined>>;
}

export type BackendAvailability =
  | { available: true }
  | { available: false; reason: PlacementFallbackReason; detail?: string };

export interface BackendInstance {
  botId: string;
  instanceId: string;
  state: "running" | "stopped";
  /** Isolated instances report a loopback or provider endpoint; host has none. */
  endpoint?: string;
}

export type BackendEnsureResult =
  | { ok: true; instance: BackendInstance; workspaceId?: string }
  | { ok: false; reason: PlacementFallbackReason; detail?: string };

export interface BackendEnsureInput {
  botId: string;
  hostWorkspaceHint?: string;
  egress: EgressPolicy;
  /** Already sanitized. */
  env: Readonly<Record<string, string>>;
}

/**
 * Minimal supervisor API. `stop` and `reset`
 * keep the bot's persistent volume; only the runtime is discarded.
 */
export interface BotPlacementBackend {
  readonly kind: PlacementBackendKind;
  availability(): Promise<BackendAvailability>;
  ensure(input: BackendEnsureInput): Promise<BackendEnsureResult>;
  stop(botId: string): Promise<void>;
  reset(botId: string): Promise<BackendEnsureResult>;
  list(): Promise<readonly BackendInstance[]>;
}

export interface PlacementFallback {
  backend: IsolatedBackendKind;
  reason: PlacementFallbackReason;
  detail?: string;
}

export interface BotPlacement {
  botId: string;
  backend: PlacementBackendKind;
  isolated: boolean;
  instanceId: string;
  workspaceId?: string;
  endpoint?: string;
  /** Isolated backends skipped on the way here, in preference order. */
  fallbacks: readonly PlacementFallback[];
  /** True when an existing running placement was kept despite a setting change. */
  reused: boolean;
}

export type PlacementResult =
  | { ok: true; placement: BotPlacement }
  | {
      ok: false;
      /**
       * `HOST_PROVISION_FAILED`: the host workspace could not be provisioned.
       * `ISOLATED_UNAVAILABLE`: the bot's files live on an isolated computer that returned an
       * error; it is not moved to the host (which would not contain them). Retry later, or turn
       * the isolation switch off to deliberately use the host.
       */
      code: "HOST_PROVISION_FAILED" | "ISOLATED_UNAVAILABLE";
      detail?: string;
      fallbacks: readonly PlacementFallback[];
    };
