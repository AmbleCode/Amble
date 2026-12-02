import { randomUUID } from "node:crypto";
import type {
  ModelLendingActiveEntry,
  ModelLendingHistoryEntry,
  ModelLendingSettings,
} from "@getpaseo/protocol/model-lending";
import { RemoteModelError } from "../remote-models/broker.js";
import { ModelLendingDailyCounter } from "./daily-counter.js";
import { ModelLendingStore } from "./store.js";
import { ModelLendingHistory } from "./history.js";

export interface LendingDeveloper {
  principalId: string;
  label: string;
}

/** Shared across sockets so each developer's limits apply to all sessions. */
export class ModelLendingService {
  private readonly running = new Map<string, number>();
  private readonly active = new Map<
    string,
    { entry: ModelLendingActiveEntry; sourcePrincipalId: string; cancel(): void }
  >();

  constructor(
    private readonly store: ModelLendingStore,
    private readonly daily: ModelLendingDailyCounter,
    private readonly developers: () => LendingDeveloper[],
    private readonly history?: ModelLendingHistory,
    private readonly principalLabel?: (principalId: string) => string | undefined,
    private readonly providerLabel?: (provider: string) => string | undefined,
  ) {}

  label(principalId: string): string {
    return (
      this.principalLabel?.(principalId) ??
      this.developers().find((developer) => developer.principalId === principalId)?.label ??
      "This computer"
    );
  }

  startRequest(
    entry: Omit<ModelLendingActiveEntry, "startedAt">,
    cancel: () => void,
    sourcePrincipalId = entry.principalId,
  ): (
    outcome: ModelLendingHistoryEntry["outcome"],
    usage?: { inputTokens?: number; outputTokens?: number },
  ) => void {
    const id = randomUUID();
    const providerLabel = this.providerLabel?.(entry.provider)?.trim();
    const active: ModelLendingActiveEntry = {
      ...entry,
      ...(providerLabel ? { providerLabel } : {}),
      startedAt: new Date().toISOString(),
    };
    this.active.set(id, { entry: active, sourcePrincipalId, cancel });
    return (outcome, usage) => {
      if (!this.active.delete(id)) return;
      try {
        this.history?.record({
          ...active,
          endedAt: new Date().toISOString(),
          outcome,
          ...(usage?.inputTokens !== undefined ? { inputTokens: usage.inputTokens } : {}),
          ...(usage?.outputTokens !== undefined ? { outputTokens: usage.outputTokens } : {}),
        });
      } catch {
        // History is best effort; the inference reply has already been sent.
      }
    };
  }

  activity(
    cursor?: string,
    limit?: number,
  ): {
    active: ModelLendingActiveEntry[];
    history: ModelLendingHistoryEntry[];
    nextCursor?: string;
  } {
    return {
      active: structuredClone([...this.active.values()].map(({ entry }) => entry)),
      ...(this.history?.page(cursor, limit) ?? { history: [] }),
    };
  }

  stop(principalId: string): number {
    let stopped = 0;
    for (const { entry, cancel } of this.active.values()) {
      if (entry.principalId !== principalId) continue;
      cancel();
      stopped++;
    }
    return stopped;
  }

  get() {
    const entries = this.store.eligibility().slice(0, 256);
    const eligibilityLabels: Record<string, string> = {};
    for (const { label, provider } of entries) if (label) eligibilityLabels[provider] = label;
    return {
      ...this.store.get(),
      developers: this.developers(),
      migratedGrant: this.store.wasMigrated(),
      eligibility: entries.map(({ provider, allowed, reason }) => ({ provider, allowed, reason })),
      ...(Object.keys(eligibilityLabels).length > 0 ? { eligibilityLabels } : {}),
    };
  }

  set(settings: ModelLendingSettings): ModelLendingSettings {
    return this.store.replace(
      settings,
      this.developers().map((developer) => developer.principalId),
    );
  }

  removePrincipal(principalId: string): void {
    for (const request of this.active.values()) {
      if (request.sourcePrincipalId === principalId) request.cancel();
    }
    this.store.removePrincipal(principalId);
  }

  allows(provider: string, model?: string): boolean {
    if (!this.store.isEligible(provider)) return false;
    return this.store
      .get()
      .grant.some(
        (entry) =>
          entry.provider === provider &&
          (entry.model === undefined || (model !== undefined && entry.model === model)),
      );
  }

  grantedProviders(): Set<string> {
    const blocked = this.store.blockedProviders();
    return new Set(
      this.store
        .get()
        .grant.filter((entry) => !blocked.has(entry.provider))
        .map((entry) => entry.provider),
    );
  }

  assertAuthorized(principalId: string, provider: string, model: string): void {
    if (!this.allows(provider, model)) throw new RemoteModelError("REMOTE_MODEL_DENIED");
    const settings = this.store.get();
    const concurrent =
      settings.limits[principalId]?.concurrent ?? settings.defaultLimits?.concurrent;
    const perDay = settings.limits[principalId]?.perDay ?? settings.defaultLimits?.perDay;
    if (concurrent !== undefined && (this.running.get(principalId) ?? 0) > concurrent)
      throw new RemoteModelError("REMOTE_MODEL_BUSY");
    if (perDay !== undefined && this.daily.count(principalId) > perDay)
      throw new RemoteModelError("REMOTE_MODEL_LIMIT_REACHED");
  }

  admit(principalId: string, provider: string, model: string): () => void {
    this.assertAuthorized(principalId, provider, model);
    const settings = this.store.get();
    const concurrent =
      settings.limits[principalId]?.concurrent ?? settings.defaultLimits?.concurrent;
    const perDay = settings.limits[principalId]?.perDay ?? settings.defaultLimits?.perDay;
    const running = this.running.get(principalId) ?? 0;
    if (concurrent !== undefined && running >= concurrent)
      throw new RemoteModelError("REMOTE_MODEL_BUSY");
    if (perDay !== undefined && this.daily.count(principalId) >= perDay)
      throw new RemoteModelError("REMOTE_MODEL_LIMIT_REACHED");
    this.daily.increment(principalId);
    this.running.set(principalId, running + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const count = (this.running.get(principalId) ?? 1) - 1;
      if (count) this.running.set(principalId, count);
      else this.running.delete(principalId);
    };
  }
}
