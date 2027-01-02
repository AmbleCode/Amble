// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { ProviderSetup } from "../../../features/providers/provider-setup/index.js";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type pino from "pino";
import { createHash } from "node:crypto";
import { getErrorMessage } from "@getpaseo/protocol/error-utils";
import { compactProviderSnapshot } from "@getpaseo/protocol/provider-snapshot-codec";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import {
  identifyEntry,
  isGlobalProviderSnapshotKey,
  resolveSnapshotCwd,
  sameSnapshotRecords,
  type ProviderSnapshotManager,
  type ProviderSnapshot,
  type ProviderSnapshotTransition,
} from "../../agent/provider-snapshot-manager.js";
import {
  filterSelectableAgentModels,
  type AgentOptionControl,
  type AgentProvider,
  type AgentSessionConfig,
  type ProviderSnapshotEntry,
} from "../../agent/agent-sdk-types.js";
import type { ProviderAvailability } from "../../agent/agent-manager.js";
import { featuresFromControls } from "@getpaseo/protocol/option-controls";
import { foldFeatureValues } from "../../agent/option-controls.js";
import type { ProviderOptions } from "@getpaseo/protocol/agent-types";
import { expandTilde } from "../../../utils/path.js";
import { withTimeout } from "../../../utils/promise-timeout.js";

// COMPAT(customModeIcons): the only mode icons known to clients before v0.1.84. Any
// other icon name is downgraded to "ShieldCheck" for those clients.
const LEGACY_MODE_ICONS = new Set<string>([
  "ShieldCheck",
  "ShieldAlert",
  "ShieldOff",
  "ShieldQuestionMark",
]);

// Same shape the client uses to decide whether a failure code is short and
// displayable; anything else stays on the generic provider_setup_failed code.
const SETUP_FAILURE_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;

function setupFailureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return SETUP_FAILURE_CODE.test(message) ? message : "provider_setup_failed";
}

export interface ProviderSetupAuthority {
  /** Physical request source captured at admission, when the caller has one. */
  source?: object;
  /** Re-read live host authority; never a client-supplied boolean. */
  authorize(): boolean;
}

class ProviderSetupQueueClosedError extends Error {
  constructor(readonly silent: boolean) {
    super("PROVIDER_SETUP_CLOSED");
    this.name = "ProviderSetupQueueClosedError";
  }
}

interface SetupQueueEntry {
  cancelled: boolean;
  started: boolean;
  source?: object;
  reject(error: Error): void;
}

/**
 * The collaborators a provider-catalog request reaches that are NOT part of the
 * provider domain. Two are CLIENT-COMPAT predicates the Session shell owns because
 * agent-lifecycle shares the visibility gate: both read client state (appVersion /
 * capabilities) LIVE, mutated post-construction via updateAppVersion /
 * updateClientCapabilities. The two agent-control reads expose provider availability
 * and draft features the AgentManager owns.
 */
export interface ProviderCatalogSessionHost {
  emit(msg: SessionOutboundMessage): void;
  // COMPAT(providersSnapshot): visibility gating for older clients lives on the shell
  // (agent-lifecycle shares it). Reads appVersion live.
  isProviderVisibleToClient(provider: string): boolean;
  // COMPAT(customModeIcons): reads clientCapabilities live.
  supportsCustomModeIcons(): boolean;
  supportsCompactProviderSnapshots(): boolean;
  supportsProviderSnapshotReferences(): boolean;
  supportsNativeAccountProviders?(): boolean;
  supportsGeminiNativeAccounts?(): boolean;
  /** Live daemon.manage/principal/source authority for provider setup. */
  authorizeProviderSetup(source?: object): boolean;
  /** Host-owned provider sharing policy, independent of client-version visibility. */
  authorizeProviderCatalog?(provider: string): boolean;
  publishSnapshot(project: () => SessionOutboundMessage | null): void;
  /**
   * The `amble-routing` entry appended to every snapshot this session shows. Absent when the
   * feature is off or this session may not use it.
   */
  ambleRoutingProvider?(): ProviderSnapshotEntry | null;
  listProviderAvailability(): Promise<ProviderAvailability[]>;
  getProviderAvailability(provider: AgentProvider): Promise<ProviderAvailability>;
  invalidateProviderAvailability?: (provider?: AgentProvider) => void;
  listDraftControls(
    config: AgentSessionConfig,
  ): Promise<{ controls: AgentOptionControl[]; options: ProviderOptions }>;
}

export interface ProviderCatalogSessionOptions {
  onNativeLoginAuthenticated?: (provider: string) => void;
  host: ProviderCatalogSessionHost;
  providerSnapshotManager: ProviderSnapshotManager;
  logger: pino.Logger;
}

/**
 * A client's provider catalog surface: model / mode / feature listing, the providers
 * snapshot push + pull, and provider diagnostics. The snapshot PUSH (start) and
 * every PULL handler gate visibility and downgrade mode icons through the SAME predicates,
 * so an older client sees one consistent provider set across both paths — the COMPAT
 * invariant the shell could only enforce by code proximity before this carve.
 */
export class ProviderCatalogSession {
  private readonly host: ProviderCatalogSessionHost;
  private readonly providerSnapshotManager: ProviderSnapshotManager;
  private readonly logger: pino.Logger;
  private unsubscribeSnapshotEvents: (() => void) | null = null;

  private readonly setup: ProviderSetup;
  // Arrival-ordered tail per provider (see runSetup).
  private readonly setupQueues = new Map<string, Promise<void>>();
  // Queued entries are rejected immediately on cancel/dispose/revoke; the
  // per-provider tail still drains in order to preserve normal serialization.
  private readonly setupWaiters = new Map<string, Set<SetupQueueEntry>>();
  // The one entry ProviderSetup is executing for a provider, if any. Revocation
  // uses this to fence started work that is still awaiting async resolution.
  private readonly activeSetupByProvider = new Map<string, SetupQueueEntry>();

  constructor(options: ProviderCatalogSessionOptions) {
    this.setup = new ProviderSetup(
      (provider) => options.providerSnapshotManager.resolveProviderSetup(provider),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      options.onNativeLoginAuthenticated,
    );
    this.host = options.host;
    this.providerSnapshotManager = options.providerSnapshotManager;
    this.logger = options.logger;
  }

  get isObserving(): boolean {
    return this.unsubscribeSnapshotEvents !== null;
  }

  async checkAccountAuth(provider: string): Promise<boolean> {
    return (
      (
        await this.runSetup(provider, "check", {
          authorize: () => this.host.authorizeProviderSetup(),
        })
      ).auth === "authenticated"
    );
  }

  /**
   * Session messages dispatch concurrently, so two setup operations for one
   * provider (a re-opened sheet over a still-running check, or verify-account
   * racing a check) would otherwise collide on ProviderSetup's busy flag and
   * fail with PROVIDER_SETUP_BUSY. Checks and logins queue per provider;
   * cancel bypasses the queue so it can interrupt an in-flight operation
   * immediately.
   */
  private runSetup(
    provider: string,
    action: "check" | "login" | "login-browser" | "login-code" | "submit-code" | "cancel",
    authority?: ProviderSetupAuthority,
    authorizationCode?: string,
  ): Promise<ProviderSetupState> {
    if (action === "cancel") {
      const source = authority?.source;
      this.invalidateQueuedSetups(provider, source);
      const active = this.activeSetupByProvider.get(provider);
      if (source && active && active.source !== source) return Promise.resolve(closedSetupState());
      return this.setup.execute(provider, action);
    }
    const entry: SetupQueueEntry = {
      cancelled: false,
      started: false,
      source: authority?.source,
      reject: () => {},
    };
    const cancelled = new Promise<never>((_, reject) => {
      entry.reject = reject;
    });
    let waiters = this.setupWaiters.get(provider);
    if (!waiters) {
      waiters = new Set();
      this.setupWaiters.set(provider, waiters);
    }
    waiters.add(entry);
    const tail = this.setupQueues.get(provider) ?? Promise.resolve();
    const execution = tail.then(async () => {
      entry.started = true;
      this.activeSetupByProvider.set(provider, entry);
      if (entry.cancelled) throw new ProviderSetupQueueClosedError(false);
      if (authority && !authority.authorize()) throw new ProviderSetupQueueClosedError(false);
      if (action === "submit-code")
        return this.setup.submitAuthorizationCode(provider, authorizationCode);
      return this.setup.execute(provider, action);
    });
    // Callers settle immediately when their entry is invalidated; the tail
    // still tracks the real execution so a later request cannot overtake an
    // operation that is already unwinding.
    const result = Promise.race([execution, cancelled]);
    const settled = execution.then(
      () => undefined,
      () => undefined,
    );
    this.setupQueues.set(provider, settled);
    void settled.then(() => {
      waiters?.delete(entry);
      if (this.activeSetupByProvider.get(provider) === entry)
        this.activeSetupByProvider.delete(provider);
      if (this.setupQueues.get(provider) === settled) this.setupQueues.delete(provider);
      if (waiters?.size === 0 && this.setupWaiters.get(provider) === waiters)
        this.setupWaiters.delete(provider);
      return undefined;
    });
    return result;
  }

  private invalidateQueuedSetups(
    provider: string,
    source?: object,
    silent = false,
    includeStarted = false,
  ): void {
    const waiters = this.setupWaiters.get(provider);
    if (!waiters) return;
    for (const entry of waiters) {
      if (source && entry.source !== source) continue;
      entry.cancelled = true;
      if (entry.started && !includeStarted) continue;
      waiters.delete(entry);
      entry.reject(new ProviderSetupQueueClosedError(silent));
    }
    if (waiters.size === 0) this.setupWaiters.delete(provider);
  }

  private cancelProviderSetup(provider: string): void {
    // This increments ProviderSetup's generation before cancelling its native
    // work, so an async resolve/check that is already awaiting cannot reach
    // startLogin after the authority/source is revoked.
    void this.setup.execute(provider, "cancel").catch(() => undefined);
  }

  /**
   * Drop queued setup requests for a revoked source/session and fence that
   * source's already-started async work. Another source's in-flight work is
   * left alone; only the explicit source is invalidated.
   */
  public revokeSetup(source?: object): void {
    const providers = new Set([...this.setupWaiters.keys(), ...this.activeSetupByProvider.keys()]);
    for (const provider of providers) {
      this.invalidateQueuedSetups(provider, source);
      const active = this.activeSetupByProvider.get(provider);
      if (active && (!source || active.source === source)) this.cancelProviderSetup(provider);
    }
  }

  async refreshAccountCatalog(provider: string, inactiveTransfer = false): Promise<boolean> {
    if (inactiveTransfer) return this.providerSnapshotManager.qualifyTransferredAccount(provider);
    await this.providerSnapshotManager.refreshSettingsSnapshot({ providers: [provider] });
    const entry = this.providerSnapshotManager
      .getSnapshot()
      .records.find((record) => record.entry.provider === provider)?.entry;
    return (
      !!entry?.enabled &&
      entry.status === "ready" &&
      filterSelectableAgentModels(entry.models ?? []).length > 0
    );
  }

  start(): void {
    if (this.unsubscribeSnapshotEvents) return;
    const handleProviderSnapshotChange = (transition: ProviderSnapshotTransition) => {
      this.host.publishSnapshot(() => {
        const previous = this.visibleSnapshot(transition.previous);
        const current = this.visibleSnapshot(transition.current);
        if (sameSnapshotRecords(previous.records, current.records)) return null;
        return { type: "providers_snapshot_update", payload: this.snapshotPayload(current) };
      });
    };
    this.providerSnapshotManager.on("change", handleProviderSnapshotChange);
    this.unsubscribeSnapshotEvents = () => {
      this.providerSnapshotManager.off("change", handleProviderSnapshotChange);
    };
  }

  dispose(): void {
    // Queued requests retained before disposal must settle silently; a later
    // new request still observes ProviderSetup's disposed BUSY behavior.
    for (const provider of this.setupWaiters.keys())
      this.invalidateQueuedSetups(provider, undefined, true, true);
    this.setup.dispose();
    this.activeSetupByProvider.clear();
    this.stopObserving();
  }

  /** Catalog subscriptions can stop and restart within the same live session. */
  stopObserving(): void {
    if (this.unsubscribeSnapshotEvents) {
      this.unsubscribeSnapshotEvents();
      this.unsubscribeSnapshotEvents = null;
    }
  }

  // COMPAT(customModeIcons): rewrite icons unknown to v0.1.83 clients (whose MODE_ICONS
  // map is a closed enum and would render `undefined`, crashing in render). Drop
  // this and the cap gate when floor >= v0.1.84.
  private downgradeModeIconsForClient<T extends { icon?: string }>(
    modes: T[],
    customModeIcons = this.host.supportsCustomModeIcons(),
  ): T[] {
    if (customModeIcons) return modes;
    return modes.map((mode) =>
      mode.icon && !LEGACY_MODE_ICONS.has(mode.icon) ? { ...mode, icon: "ShieldCheck" } : mode,
    );
  }

  private visibleSnapshot(snapshot: ProviderSnapshot, routing = true): ProviderSnapshot {
    // COMPAT(providersSnapshot): use the shell's current visibility policy for both sides.
    const records = snapshot.records.filter(
      ({ entry }) =>
        this.host.isProviderVisibleToClient(entry.provider) && this.providerAllowed(entry.provider),
    );
    const routed = routing ? this.host.ambleRoutingProvider?.() : null;
    return { ...snapshot, records: routed ? [...records, identifyEntry(routed)] : records };
  }

  private lastRoutingProvider: string | null = null;

  /** Push the current visible snapshot after this session's authority changes. */
  refreshVisibility(): void {
    if (!this.unsubscribeSnapshotEvents) return;
    const current = this.visibleSnapshot(this.providerSnapshotManager.getSnapshot());
    this.host.publishSnapshot(() => ({
      type: "providers_snapshot_update",
      payload: this.snapshotPayload(current),
    }));
  }

  /**
   * Push a snapshot update when the Amble Routing entry changed (list saved, entries cooled down).
   * Other changes keep flowing through the manager's own change events.
   */
  refreshRoutingProvider(): void {
    const next = this.host.ambleRoutingProvider?.() ?? null;
    const key = next ? JSON.stringify(next) : null;
    if (key === this.lastRoutingProvider) return;
    this.lastRoutingProvider = key;
    this.host.publishSnapshot(() => ({
      type: "providers_snapshot_update",
      payload: this.snapshotPayload(
        this.visibleSnapshot(this.providerSnapshotManager.getSnapshot()),
      ),
    }));
  }

  private snapshotPayload(
    snapshot: ProviderSnapshot,
    request?: { ifNoneMatch?: string; knownHashes?: string[] },
  ) {
    const { records } = snapshot;
    const customModeIcons = this.host.supportsCustomModeIcons();
    const compact = this.host.supportsCompactProviderSnapshots();
    const references = this.host.supportsProviderSnapshotReferences();
    const envelope = {
      ...(!isGlobalProviderSnapshotKey(snapshot.cwd) ? { cwd: snapshot.cwd } : {}),
      generatedAt: new Date().toISOString(),
    };
    const nativeAccounts = this.host.supportsNativeAccountProviders?.() === true;
    const geminiAccounts = this.host.supportsGeminiNativeAccounts?.() === true;
    let accountCatalog = nativeAccounts ? "native-accounts" : "legacy-accounts";
    if (geminiAccounts) accountCatalog = "gemini-accounts";
    const clientEntries = () =>
      records.map(({ entry }) => {
        const result =
          entry.modes && !customModeIcons
            ? { ...entry, modes: this.downgradeModeIconsForClient(entry.modes, customModeIcons) }
            : entry;
        if (
          (result.cliAccountSource === "gemini" ? geminiAccounts : nativeAccounts) ||
          !result.cliAccountSource ||
          result.cliAccountSource === "codex" ||
          result.cliAccountSource === "claude"
        )
          return result;
        const {
          cliAccountSource: _source,
          cliAccountKey: _key,
          cliAccountService: _service,
          ...legacy
        } = result;
        return legacy;
      });
    if (!compact) {
      return { ...envelope, entries: clientEntries() };
    }

    // COMPAT(providerSnapshotReferences): added in v0.7.2, remove legacy full
    // pushes and embedded freshness after 2027-03-06 once the client floor supports references.
    const snapshotHash = createHash("sha256")
      .update(
        JSON.stringify([
          "paseo.providers-snapshot/1",
          accountCatalog,
          references ? "references" : "embedded",
          customModeIcons ? "icons" : "legacy-icons",
          records.map(({ entry, contentHash }) => [
            entry.provider,
            contentHash,
            references ? null : (entry.fetchedAt ?? null),
          ]),
        ]),
      )
      .digest("base64url");
    const fetchedAt = references
      ? Object.fromEntries(
          records.flatMap(({ entry }) =>
            entry.fetchedAt ? [[entry.provider, entry.fetchedAt]] : [],
          ),
        )
      : undefined;
    const identified = { ...envelope, entries: [], snapshotHash, fetchedAt };
    // The body is identified by its content, so a hash the client holds for another
    // directory answers this one too.
    // COMPAT(providerSnapshotKnownHashes): clients before v0.21.3 name only `ifNoneMatch`;
    // stop reading it after 2027-06-13 once the client floor is v0.21.3.
    if (
      request &&
      (request.ifNoneMatch === snapshotHash || request.knownHashes?.includes(snapshotHash))
    ) {
      return { ...identified, notModified: true as const };
    }
    if (!request && references) return identified;

    const entries = clientEntries();
    const content = references
      ? entries.map(({ fetchedAt: _fetchedAt, ...entry }) => entry)
      : entries;
    return { ...identified, compactSnapshot: compactProviderSnapshot(content) };
  }

  private emitProviderDisabledResponse(
    kind: "models" | "modes",
    provider: AgentProvider,
    requestId: string,
    fetchedAt: string,
  ): void {
    const payload = {
      provider,
      error: `Provider ${provider} is disabled`,
      fetchedAt,
      requestId,
    };
    if (kind === "models") {
      this.host.emit({ type: "list_provider_models_response", payload });
    } else {
      this.host.emit({ type: "list_provider_modes_response", payload });
    }
  }

  async handleListProviderModelsRequest(
    msg: Extract<SessionInboundMessage, { type: "list_provider_models_request" }>,
  ): Promise<void> {
    const cwd = resolveCatalogRequestCwd(msg.cwd);
    const fetchedAt = new Date().toISOString();

    const entry = await this.getProviderSnapshotEntryForRead(cwd, msg.provider);

    if (!entry) {
      this.host.emit({
        type: "list_provider_models_response",
        payload: {
          provider: msg.provider,
          error: `Unknown provider: ${msg.provider}`,
          fetchedAt,
          requestId: msg.requestId,
        },
      });
      return;
    }

    if (!entry.enabled) {
      this.emitProviderDisabledResponse("models", msg.provider, msg.requestId, fetchedAt);
      return;
    }

    if (entry.status === "ready") {
      this.host.emit({
        type: "list_provider_models_response",
        payload: {
          provider: msg.provider,
          models: filterSelectableAgentModels(entry.models),
          error: null,
          fetchedAt: entry.fetchedAt ?? fetchedAt,
          requestId: msg.requestId,
        },
      });
      return;
    }

    const errorMessage =
      entry.status === "error"
        ? (entry.error ?? `Failed to list models for ${msg.provider}`)
        : `Provider ${msg.provider} is not available`;

    this.host.emit({
      type: "list_provider_models_response",
      payload: {
        provider: msg.provider,
        error: errorMessage,
        fetchedAt,
        requestId: msg.requestId,
      },
    });
  }

  async handleListProviderModesRequest(
    msg: Extract<SessionInboundMessage, { type: "list_provider_modes_request" }>,
  ): Promise<void> {
    const fetchedAt = new Date().toISOString();
    const cwd = resolveCatalogRequestCwd(msg.cwd);
    const entry = await this.getProviderSnapshotEntryForRead(cwd, msg.provider);

    if (!entry) {
      this.host.emit({
        type: "list_provider_modes_response",
        payload: {
          provider: msg.provider,
          error: `Unknown provider: ${msg.provider}`,
          fetchedAt,
          requestId: msg.requestId,
        },
      });
      return;
    }

    if (!entry.enabled) {
      this.emitProviderDisabledResponse("modes", msg.provider, msg.requestId, fetchedAt);
      return;
    }

    if (entry.status === "ready") {
      this.host.emit({
        type: "list_provider_modes_response",
        payload: {
          provider: msg.provider,
          modes: this.downgradeModeIconsForClient(entry.modes ?? []),
          error: null,
          fetchedAt: entry.fetchedAt ?? fetchedAt,
          requestId: msg.requestId,
        },
      });
      return;
    }

    const errorMessage =
      entry.status === "error"
        ? (entry.error ?? `Failed to list modes for ${msg.provider}`)
        : `Provider ${msg.provider} is not available`;

    this.host.emit({
      type: "list_provider_modes_response",
      payload: {
        provider: msg.provider,
        error: errorMessage,
        fetchedAt,
        requestId: msg.requestId,
      },
    });
  }

  private async getProviderSnapshotEntryForRead(
    cwd: string | undefined,
    provider: AgentProvider,
  ): Promise<ProviderSnapshotEntry | undefined> {
    if (!this.providerAllowed(provider)) return undefined;
    // The routing entry is appended to snapshots, not registered with the manager, so a direct
    // read has to ask the host the same way or the picker's own provider reads as unknown.
    const routed = this.host.ambleRoutingProvider?.();
    if (routed && routed.provider === provider) return routed;
    const manager = this.providerSnapshotManager;
    const findEntry = () =>
      manager.getSnapshot(cwd).records.find(({ entry }) => entry.provider === provider)?.entry;

    let entry = findEntry();
    if (entry && !entry.enabled) {
      return entry;
    }
    if (!entry || entry.status === "loading") {
      // Awaits the in-flight warmup (deduped per-cwd) so old clients still get
      // a resolved answer rather than a loading placeholder.
      await manager.warmUpSnapshotForCwd({ cwd, providers: [provider] });
      entry = findEntry();
    }
    return this.providerAllowed(provider) ? entry : undefined;
  }

  private providerAllowed(provider: string): boolean {
    try {
      return this.host.authorizeProviderCatalog?.(provider) !== false;
    } catch {
      return false;
    }
  }

  private buildDraftAgentSessionConfig(draftConfig: {
    provider: AgentProvider;
    cwd: string;
    modeId?: string;
    model?: string;
    thinkingOptionId?: string;
    featureValues?: Record<string, unknown>;
    providerOptions?: ProviderOptions;
  }): AgentSessionConfig {
    // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01.
    const { providerOptions } = foldFeatureValues(draftConfig);
    return {
      provider: draftConfig.provider,
      cwd: expandTilde(draftConfig.cwd),
      ...(draftConfig.modeId ? { modeId: draftConfig.modeId } : {}),
      ...(draftConfig.model ? { model: draftConfig.model } : {}),
      ...(draftConfig.thinkingOptionId ? { thinkingOptionId: draftConfig.thinkingOptionId } : {}),
      ...(providerOptions ? { providerOptions } : {}),
    };
  }

  async handleProviderControlsListRequest(
    msg: Extract<SessionInboundMessage, { type: "provider.controls.list.request" }>,
  ): Promise<void> {
    const fetchedAt = new Date().toISOString();
    const provider = msg.draftConfig.provider;
    try {
      const { controls, options } = await this.host.listDraftControls(
        this.buildDraftAgentSessionConfig(msg.draftConfig),
      );
      this.host.emit({
        type: "provider.controls.list.response",
        payload: { provider, controls, options, error: null, fetchedAt, requestId: msg.requestId },
      });
    } catch (error) {
      this.logger.error(
        { err: error, provider, draftConfig: msg.draftConfig },
        `Failed to list controls for ${provider}`,
      );
      this.host.emit({
        type: "provider.controls.list.response",
        payload: { provider, error: getErrorMessage(error), fetchedAt, requestId: msg.requestId },
      });
    }
  }

  // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01. Answered from controls.
  async handleListProviderFeaturesRequest(
    msg: Extract<SessionInboundMessage, { type: "list_provider_features_request" }>,
  ): Promise<void> {
    const fetchedAt = new Date().toISOString();
    try {
      if (!this.providerAllowed(msg.draftConfig.provider)) throw new Error("REMOTE_MODEL_DENIED");
      const { controls, options } = await this.host.listDraftControls(
        this.buildDraftAgentSessionConfig(msg.draftConfig),
      );
      if (!this.providerAllowed(msg.draftConfig.provider)) throw new Error("REMOTE_MODEL_DENIED");
      this.host.emit({
        type: "list_provider_features_response",
        payload: {
          provider: msg.draftConfig.provider,
          features: featuresFromControls({ controls, options }),
          error: null,
          fetchedAt,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.logger.error(
        { err: error, provider: msg.draftConfig.provider, draftConfig: msg.draftConfig },
        `Failed to list features for ${msg.draftConfig.provider}`,
      );
      this.host.emit({
        type: "list_provider_features_response",
        payload: {
          provider: msg.draftConfig.provider,
          error: getErrorMessage(error),
          fetchedAt,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleListAvailableProvidersRequest(
    msg: Extract<SessionInboundMessage, { type: "list_available_providers_request" }>,
  ): Promise<void> {
    const fetchedAt = new Date().toISOString();
    try {
      // Remote reads must authorize each provider before a cold/stale probe.
      // The local aggregate cache retains its existing owner and behavior.
      const available = this.host.authorizeProviderCatalog
        ? await Promise.all(
            this.providerSnapshotManager
              .getSnapshot()
              .records.filter(
                ({ entry }) =>
                  entry.enabled &&
                  this.host.isProviderVisibleToClient(entry.provider) &&
                  this.providerAllowed(entry.provider),
              )
              .map(({ entry }) => this.host.getProviderAvailability(entry.provider)),
          )
        : await this.host.listProviderAvailability();
      const providers = available.filter(
        (provider) =>
          this.host.isProviderVisibleToClient(provider.provider) &&
          this.providerAllowed(provider.provider),
      );
      this.host.emit({
        type: "list_available_providers_response",
        payload: {
          providers,
          error: null,
          fetchedAt,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.logger.error({ err: error }, "Failed to list provider availability");
      this.host.emit({
        type: "list_available_providers_response",
        payload: {
          providers: [],
          error: getErrorMessage(error),
          fetchedAt,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleGetProviderAvailabilityRequest(
    msg: Extract<SessionInboundMessage, { type: "get_provider_availability_request" }>,
  ): Promise<void> {
    try {
      if (
        !this.host.isProviderVisibleToClient(msg.provider) ||
        !this.providerAllowed(msg.provider)
      ) {
        throw new Error("PROVIDER_UNAVAILABLE");
      }
      const result = await withTimeout(
        this.host.getProviderAvailability(msg.provider),
        4_000,
        "PROVIDER_AVAILABILITY_TIMEOUT",
      );
      if (!this.providerAllowed(msg.provider)) throw new Error("REMOTE_MODEL_DENIED");
      this.host.emit({
        type: "get_provider_availability_response",
        payload: { ...result, requestId: msg.requestId },
      });
    } catch (error) {
      this.logger.warn(
        { err: error, provider: msg.provider },
        "Failed to check provider availability",
      );
      this.host.emit({
        type: "get_provider_availability_response",
        payload: {
          provider: msg.provider,
          available: false,
          error: "PROVIDER_AVAILABILITY_FAILED",
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleGetProvidersSnapshotRequest(
    msg: Extract<SessionInboundMessage, { type: "get_providers_snapshot_request" }>,
  ): Promise<void> {
    const cwd = msg.cwd?.trim() ? resolveSnapshotCwd(expandTilde(msg.cwd)) : undefined;
    const snapshot = this.visibleSnapshot(this.providerSnapshotManager.getSnapshot(cwd));
    this.host.emit({
      type: "get_providers_snapshot_response",
      payload: {
        ...this.snapshotPayload(snapshot, msg),
        requestId: msg.requestId,
      },
    });
  }

  async handleRefreshProvidersSnapshotRequest(
    msg: Extract<SessionInboundMessage, { type: "refresh_providers_snapshot_request" }>,
  ): Promise<void> {
    const requested =
      msg.providers ??
      (this.host.authorizeProviderCatalog
        ? this.providerSnapshotManager.listRegisteredProviderIds()
        : undefined);
    const providers = requested?.filter((provider) => this.providerAllowed(provider));
    if (providers) {
      for (const provider of providers) this.host.invalidateProviderAvailability?.(provider);
    } else {
      this.host.invalidateProviderAvailability?.();
    }
    if (msg.cwd) {
      await this.providerSnapshotManager.refreshSnapshotForCwd({
        cwd: expandTilde(msg.cwd),
        providers,
      });
    } else {
      await this.providerSnapshotManager.refreshSettingsSnapshot({
        providers,
      });
    }
    this.host.emit({
      type: "refresh_providers_snapshot_response",
      payload: {
        acknowledged: true,
        requestId: msg.requestId,
      },
    });
  }

  async handleProviderSetupRequest(
    msg: Extract<SessionInboundMessage, { type: "provider_setup_request" }>,
    source?: object,
  ): Promise<void> {
    try {
      const state = await this.runSetup(
        msg.provider,
        msg.action,
        {
          source,
          authorize: () => this.host.authorizeProviderSetup(source),
        },
        msg.authorizationCode,
      );
      this.host.emit({
        type: "provider_setup_response",
        payload: { ...state, requestId: msg.requestId },
      });
    } catch (error) {
      if (error instanceof ProviderSetupQueueClosedError && error.silent) return;
      const err = error instanceof Error ? error : new Error(String(error));
      const code = setupFailureCode(err);
      // Keep daemon logs bounded like the client response: no raw CLI output,
      // stack text or local paths. The useful bounded code remains.
      const fields = { provider: msg.provider, action: msg.action, code };
      if (code === "provider_setup_failed") this.logger.error(fields, "Provider setup failed");
      else this.logger.warn(fields, "Provider setup failed");
      this.host.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          error:
            code === "provider_setup_failed"
              ? "Provider setup could not be checked. Try again. (PROVIDER_SETUP_FAILED)"
              : `Provider setup could not be checked. Try again. (${code})`,
          code,
        },
      });
    }
  }

  async handleProviderDiagnosticRequest(
    msg: Extract<SessionInboundMessage, { type: "provider_diagnostic_request" }>,
  ): Promise<void> {
    try {
      const { diagnostic } = await this.providerSnapshotManager.getProviderDiagnostic(msg.provider);
      this.host.emit({
        type: "provider_diagnostic_response",
        payload: {
          provider: msg.provider,
          diagnostic,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(
        { err, provider: msg.provider },
        `Failed to get provider diagnostic for ${msg.provider}`,
      );
      this.host.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          error: `Failed to get provider diagnostic: ${err.message}`,
          code: "provider_diagnostic_failed",
        },
      });
    }
  }

  async handleInspectProviderInstallationRequest(
    msg: Extract<SessionInboundMessage, { type: "provider.installation.inspect.request" }>,
  ): Promise<void> {
    const response = { provider: msg.provider, requestId: msg.requestId };
    try {
      if (msg.refresh) {
        this.host.invalidateProviderAvailability?.(msg.provider);
      }
      const installation = await this.providerSnapshotManager.installations.inspect(msg.provider, {
        refresh: msg.refresh,
      });
      this.host.emit({
        type: "provider.installation.inspect.response",
        payload: { ...response, installation, error: null },
      });
    } catch (error) {
      this.host.emit({
        type: "provider.installation.inspect.response",
        payload: {
          ...response,
          installation: null,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  async handleProviderInstanceSecretsSetRequest(
    msg: Extract<SessionInboundMessage, { type: "provider.instance.secrets.set.request" }>,
  ): Promise<void> {
    const response = { provider: msg.provider, requestId: msg.requestId };
    try {
      const secretStatus = await this.providerSnapshotManager.setInstanceSecrets(
        msg.provider,
        msg.secrets,
      );
      this.host.emit({
        type: "provider.instance.secrets.set.response",
        payload: { ...response, secretStatus, error: null },
      });
    } catch (error) {
      this.host.emit({
        type: "provider.instance.secrets.set.response",
        payload: { ...response, secretStatus: null, error: getErrorMessage(error) },
      });
    }
  }

  async handleUpdateProviderRequest(
    msg: Extract<SessionInboundMessage, { type: "provider.installation.update.request" }>,
  ): Promise<void> {
    const response = { provider: msg.provider, requestId: msg.requestId };
    try {
      this.host.invalidateProviderAvailability?.(msg.provider);
      const update = this.providerSnapshotManager.installations.update(msg.provider);
      this.host.emit({
        type: "provider.installation.update.response",
        payload: { ...response, update, error: null },
      });
    } catch (error) {
      this.host.emit({
        type: "provider.installation.update.response",
        payload: {
          ...response,
          update: null,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  async handleCheckProviderUpdatesRequest(
    msg: Extract<SessionInboundMessage, { type: "provider.installation.check_updates.request" }>,
  ): Promise<void> {
    const response = { provider: msg.provider, requestId: msg.requestId };
    try {
      const updateCheck = await this.providerSnapshotManager.installations.checkForUpdates(
        msg.provider,
        { refresh: msg.refresh },
      );
      this.host.emit({
        type: "provider.installation.check_updates.response",
        payload: { ...response, updateCheck, error: null },
      });
    } catch (error) {
      this.host.emit({
        type: "provider.installation.check_updates.response",
        payload: {
          ...response,
          updateCheck: null,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }
}

function closedSetupState(): ProviderSetupState {
  return {
    installed: false,
    auth: "unknown",
    login: "idle",
    canLogin: false,
    instructions: "Setup closed.",
  };
}

function resolveCatalogRequestCwd(cwd?: string | null): string | undefined {
  const trimmed = cwd?.trim();
  return trimmed ? expandTilde(trimmed) : undefined;
}
