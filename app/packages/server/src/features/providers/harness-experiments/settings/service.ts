import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  HARNESS_EXPERIMENT_VERSION,
  HARNESS_EXPERIMENT_SELECTION_VERSION,
  HarnessExperimentKindSchema,
  HarnessExperimentReportSchema,
  type HarnessExperimentReport,
  type HarnessExperimentSnapshot,
  type HarnessExperimentKind,
  type HarnessExperimentSelectionSnapshot,
} from "@getpaseo/protocol/harness-experiments";
import type { HarnessExperimentBinding, HarnessRuntimeReport } from "../runtime/index.js";

const StoredEntry = z
  .object({
    principalId: z.string().min(1).max(256),
    projectId: z.string().min(1).max(256),
    version: z.literal(HARNESS_EXPERIMENT_VERSION),
    enabled: z.boolean(),
    harness: HarnessExperimentKindSchema.default("adaptive"),
    active: z.number().int().min(0).max(1000),
    generation: z.uuid(),
    lastReport: HarnessExperimentReportSchema.nullable(),
  })
  .strict();
export const HarnessExperimentStorageSchema = z
  .object({
    version: z.literal(1),
    entries: z.array(StoredEntry).max(2000),
  })
  .strict();
type State = z.infer<typeof HarnessExperimentStorageSchema>;
type Entry = z.infer<typeof StoredEntry>;
export type HarnessExperimentAuthority = () => void | Promise<void>;
interface Dependencies {
  read(): Promise<unknown>;
  write(state: State): Promise<void>;
  getProject(id: string): Promise<{ archivedAt?: string | null } | null>;
}
const empty = (): State => ({ version: 1, entries: [] });
const interrupted: HarnessExperimentReport = {
  outcome: "interrupted",
  proposals: 0,
  evaluations: 0,
  evidenceItems: 0,
  elapsedMs: 0,
};
const denied = () => new Error("HARNESS_EXPERIMENT_DENIED");

/** Execution-host consent. No paths, source, prompts or provider output are persisted. */
export class HarnessExperimentService {
  private state: State = empty();
  private tail: Promise<unknown> = Promise.resolve();
  private ready?: Promise<void>;
  private disposed = false;
  private readonly bindings = new Map<string, Set<AbortController>>();
  private readonly epochs = new Map<string, number>();
  constructor(private readonly dependencies: Dependencies) {}

  private key(principalId: string, projectId: string): string {
    return JSON.stringify([principalId, projectId]);
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.catch(() => {});
    return result;
  }
  private initialize(): Promise<void> {
    this.ready ??= (async () => {
      const parsed = HarnessExperimentStorageSchema.safeParse(await this.dependencies.read());
      this.state = parsed.success ? parsed.data : empty();
      const seen = new Set<string>();
      if (
        this.state.entries.some((entry) => {
          const key = this.key(entry.principalId, entry.projectId);
          if (seen.has(key)) return true;
          seen.add(key);
          return false;
        })
      )
        this.state = empty();
      // A receipt survives restart; interrupted work requires a fresh explicit opt-in.
      let recovered = false;
      const projects = new Set<string>();
      const conflicts = new Set<string>();
      for (const entry of this.state.entries) {
        if (!entry.enabled) continue;
        if (projects.has(entry.projectId)) conflicts.add(entry.projectId);
        projects.add(entry.projectId);
      }
      for (const entry of this.state.entries)
        if (entry.active > 0 || conflicts.has(entry.projectId)) {
          entry.enabled = false;
          entry.active = 0;
          entry.lastReport = { ...interrupted };
          recovered = true;
        }
      if (recovered) await this.dependencies.write(this.state);
    })();
    return this.ready;
  }
  private entry(principalId: string, projectId: string): Entry | undefined {
    return this.state.entries.find(
      (entry) => entry.principalId === principalId && entry.projectId === projectId,
    );
  }
  private async authorize(projectId: string, authority: HarnessExperimentAuthority): Promise<void> {
    if (this.disposed) throw denied();
    await authority();
    const project = await this.dependencies.getProject(projectId);
    if (!project || project.archivedAt) throw denied();
    await authority();
    if (this.disposed) throw denied();
  }
  private snapshot(principalId: string, projectId: string): HarnessExperimentSnapshot {
    const entry = this.entry(principalId, projectId);
    return {
      projectId,
      version: HARNESS_EXPERIMENT_VERSION,
      // Never send a Harness² selection to a peer that requested the v1 workflow.
      enabled: entry?.enabled === true && entry.harness === "adaptive",
      supportedRuntimes: ["remote-model"],
      lastReport:
        entry?.harness === "adaptive" && entry.lastReport ? { ...entry.lastReport } : null,
    };
  }
  private selectionSnapshot(
    principalId: string,
    projectId: string,
  ): HarnessExperimentSelectionSnapshot {
    const entry = this.entry(principalId, projectId);
    const selected = this.state.entries.find(
      (item) => item.projectId === projectId && item.enabled,
    );
    return {
      ...this.snapshot(principalId, projectId),
      version: HARNESS_EXPERIMENT_SELECTION_VERSION,
      enabled: entry?.enabled ?? false,
      harness: entry?.harness ?? "adaptive",
      projectHarness: selected?.harness ?? null,
      projectOccupied: !!selected && selected.principalId !== principalId,
      lastReport: entry?.lastReport ? { ...entry.lastReport } : null,
    };
  }
  private async commit(next: State, authorize: () => Promise<void>): Promise<void> {
    await authorize();
    const previous = this.state;
    try {
      await this.dependencies.write(next);
      await authorize();
      this.state = next;
    } catch (error) {
      // A revoked write never becomes consent on restart. If rollback fails, also
      // fail closed in memory and refuse subsequent operations until host restart.
      try {
        await this.dependencies.write(previous);
      } catch {
        this.dispose();
      }
      throw error;
    }
  }
  async get(
    principalId: string,
    projectId: string,
    authority: HarnessExperimentAuthority,
  ): Promise<HarnessExperimentSnapshot> {
    await this.authorize(projectId, authority);
    return this.serial(async () => {
      await this.initialize();
      await this.authorize(projectId, authority);
      return this.snapshot(principalId, projectId);
    });
  }
  async set(
    principalId: string,
    projectId: string,
    enabled: boolean,
    authority: HarnessExperimentAuthority,
  ): Promise<HarnessExperimentSnapshot> {
    return this.mutateSelection(principalId, projectId, enabled, "adaptive", authority, true, () =>
      this.snapshot(principalId, projectId),
    );
  }
  async getSelection(
    principalId: string,
    projectId: string,
    authority: HarnessExperimentAuthority,
  ): Promise<HarnessExperimentSelectionSnapshot> {
    await this.authorize(projectId, authority);
    return this.serial(async () => {
      await this.initialize();
      await this.authorize(projectId, authority);
      return this.selectionSnapshot(principalId, projectId);
    });
  }
  async setSelection(
    principalId: string,
    projectId: string,
    enabled: boolean,
    harness: HarnessExperimentKind,
    authority: HarnessExperimentAuthority,
  ): Promise<HarnessExperimentSelectionSnapshot> {
    return this.mutateSelection(principalId, projectId, enabled, harness, authority, false, () =>
      this.selectionSnapshot(principalId, projectId),
    );
  }
  private async mutateSelection<
    TSnapshot extends HarnessExperimentSnapshot | HarnessExperimentSelectionSnapshot,
  >(
    principalId: string,
    projectId: string,
    enabled: boolean,
    harness: HarnessExperimentKind,
    authority: HarnessExperimentAuthority,
    legacy: boolean,
    projectSnapshot: () => TSnapshot,
  ): Promise<TSnapshot> {
    await this.authorize(projectId, authority);
    // Opt-out interrupts immediately. Enable/switch must pass the serialized
    // project conflict check before it can affect an existing harness.
    if (!enabled) this.revoke(principalId, projectId);
    return this.serial(async () => {
      await this.initialize();
      const authorize = () => this.authorize(projectId, authority);
      await authorize();
      if (
        enabled &&
        this.state.entries.some(
          (item) =>
            item.projectId === projectId &&
            item.enabled &&
            (item.principalId !== principalId || (legacy && item.harness !== "adaptive")),
        )
      )
        throw new Error("HARNESS_EXPERIMENT_CONFLICT");
      // A bind already ahead of this mutation may have been admitted while the
      // first revocation was waiting for the serialized storage operation.
      this.revoke(principalId, projectId);
      const key = this.key(principalId, projectId);
      const epoch = this.epochs.get(key);
      const current = async () => {
        if (this.epochs.get(key) !== epoch) throw denied();
        await authorize();
        if (this.epochs.get(key) !== epoch) throw denied();
      };
      const next = structuredClone(this.state);
      let entry = next.entries.find(
        (item) => item.principalId === principalId && item.projectId === projectId,
      );
      if (!entry) {
        if (next.entries.length >= 2000) throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
        entry = {
          principalId,
          projectId,
          version: HARNESS_EXPERIMENT_VERSION,
          enabled: false,
          harness,
          active: 0,
          generation: randomUUID(),
          lastReport: null,
        };
        next.entries.push(entry);
      }
      entry.enabled = enabled;
      const retainedHarness = legacy && !enabled ? entry.harness : harness;
      if (entry.harness !== retainedHarness) entry.lastReport = null;
      entry.harness = retainedHarness;
      entry.active = 0;
      entry.generation = randomUUID();
      await this.commit(next, current);
      return projectSnapshot();
    });
  }
  async bind(
    principalId: string,
    projectId: string,
    authority: HarnessExperimentAuthority,
    signal?: AbortSignal,
  ): Promise<HarnessExperimentBinding | undefined> {
    await this.authorize(projectId, authority);
    return this.serial(async () => {
      await this.initialize();
      const authorize = () => this.authorize(projectId, authority);
      await authorize();
      const admittedEntry = this.entry(principalId, projectId);
      if (!admittedEntry?.enabled) return undefined;
      // One project lease spans every runtime, workspace and principal. An
      // overlapping foreground turn proceeds with its ordinary baseline loop.
      if (this.state.entries.some((item) => item.projectId === projectId && item.active > 0))
        return undefined;
      const controller = new AbortController();
      const key = this.key(principalId, projectId);
      const epoch = this.epochs.get(key) ?? 0;
      this.epochs.set(key, epoch);
      const owned = this.bindings.get(key) ?? new Set<AbortController>();
      owned.add(controller);
      this.bindings.set(key, owned);
      const current = async () => {
        if (
          controller.signal.aborted ||
          signal?.aborted ||
          this.epochs.get(key) !== epoch ||
          !this.entry(principalId, projectId)?.enabled
        )
          throw denied();
        await authorize();
        if (
          controller.signal.aborted ||
          signal?.aborted ||
          this.epochs.get(key) !== epoch ||
          !this.entry(principalId, projectId)?.enabled
        )
          throw denied();
      };
      const admissionState = structuredClone(this.state);
      admissionState.entries.find(
        (item) => item.principalId === principalId && item.projectId === projectId,
      )!.active++;
      try {
        await this.commit(admissionState, current);
      } catch (error) {
        owned.delete(controller);
        throw error;
      }
      let completed = false;
      const generation = admittedEntry.generation;
      const lifetime = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const release = () => {
        owned.delete(controller);
        if (this.bindings.get(key) === owned && owned.size === 0) this.bindings.delete(key);
        lifetime.removeEventListener("abort", abort);
      };
      // This closure owns only an admitted lease count. It never accepts report
      // data or returns a snapshot, and cannot alter a renewed consent generation.
      const finalize = () =>
        this.serial(async () => {
          if (completed) return;
          const entry = this.entry(principalId, projectId);
          if (entry?.generation === generation && entry.active > 0) {
            const next = structuredClone(this.state);
            next.entries.find(
              (item) => item.principalId === principalId && item.projectId === projectId,
            )!.active--;
            await this.dependencies.write(next);
            this.state = next;
          }
          completed = true;
          release();
        });
      const abort = () => {
        void finalize().catch(() => {});
      };
      lifetime.addEventListener("abort", abort, { once: true });
      if (lifetime.aborted) abort();
      return {
        version: 1,
        harness: admittedEntry.harness,
        signal: lifetime,
        assertCurrent: current,
        finalize,
        report: async (report: HarnessRuntimeReport) => {
          try {
            await current();
            let outcome: HarnessExperimentReport["outcome"];
            if (report.outcome === "selected") outcome = "candidate";
            else if (report.outcome === "ineligible") outcome = "baseline";
            else outcome = report.outcome;
            const safe = HarnessExperimentReportSchema.parse({
              outcome,
              proposals: report.extraCalls,
              evaluations: report.rounds.length,
              evidenceItems: report.sourceCount,
              elapsedMs: report.elapsedMs,
            });
            await this.serial(async () => {
              await current();
              const next = structuredClone(this.state);
              const entry = next.entries.find(
                (item) => item.principalId === principalId && item.projectId === projectId,
              )!;
              entry.lastReport = safe;
              if (!completed) entry.active = Math.max(0, entry.active - 1);
              await this.commit(next, current);
              completed = true;
              release();
            });
          } finally {
            await finalize();
          }
        },
      };
    });
  }
  revoke(principalId: string, projectId: string): void {
    const key = this.key(principalId, projectId);
    this.epochs.set(key, (this.epochs.get(key) ?? 0) + 1);
    for (const controller of this.bindings.get(key) ?? []) controller.abort();
    this.bindings.delete(key);
  }
  revokePrincipal(principalId: string): void {
    for (const key of this.epochs.keys())
      if ((JSON.parse(key) as string[])[0] === principalId) {
        this.epochs.set(key, this.epochs.get(key)! + 1);
        for (const controller of this.bindings.get(key) ?? []) controller.abort();
        this.bindings.delete(key);
      }
    this.withdrawConsent((entry) => entry.principalId === principalId);
  }
  revokeProject(projectId: string): void {
    for (const key of this.epochs.keys())
      if ((JSON.parse(key) as string[])[1] === projectId) {
        this.epochs.set(key, this.epochs.get(key)! + 1);
        for (const controller of this.bindings.get(key) ?? []) controller.abort();
        this.bindings.delete(key);
      }
    this.withdrawConsent((entry) => entry.projectId === projectId, projectId);
  }
  /** Authority revocation releases the project slot, including idle consent. */
  private withdrawConsent(matches: (entry: Entry) => boolean, invalidatedProjectId?: string): void {
    void this.serial(async () => {
      await this.initialize();
      if (invalidatedProjectId) {
        const project = await this.dependencies.getProject(invalidatedProjectId);
        // Project upserts also invalidate an in-flight snapshot. Renaming a
        // project must not turn off its saved experiment consent.
        if (project && !project.archivedAt) return;
      }
      const next = structuredClone(this.state);
      let changed = false;
      for (const entry of next.entries) {
        if (!matches(entry) || (!entry.enabled && entry.active === 0)) continue;
        entry.enabled = false;
        entry.active = 0;
        entry.generation = randomUUID();
        changed = true;
      }
      if (!changed) return;
      await this.dependencies.write(next);
      this.state = next;
    }).catch(() => this.dispose());
  }
  dispose(): Promise<void> {
    this.disposed = true;
    for (const controllers of this.bindings.values())
      for (const controller of controllers) controller.abort();
    this.bindings.clear();
    return this.tail.then(() => undefined);
  }
}
