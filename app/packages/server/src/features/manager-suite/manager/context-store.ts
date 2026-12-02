import { z } from "zod";
import {
  ManagerProjectContextSchema,
  type ManagerProjectContext,
} from "@getpaseo/protocol/manager";
import type { ManagerDatabase } from "./database.js";
import type { ManagerMutation, StoredManager } from "./store.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";

const RecordSchema = z
  .object({ version: z.literal(1), principalKey: z.string(), context: ManagerProjectContextSchema })
  .strict();
export type ContextPlacement = Pick<ManagerProjectContext, "hostId" | "projectId" | "workspaceId">;

function location(context: ContextPlacement): string {
  return managerDigest([context.hostId, context.projectId, context.workspaceId]);
}
function selectionBody(source: ManagerProjectContext["sources"][number]): string {
  return managerDigest({ ...source, selectionRevision: undefined });
}

/** Context CAS is independent of task progress. Source identities are host-stamped, not caller revisions. */
export class ManagerProjectContextStore {
  constructor(
    private readonly database: ManagerDatabase,
    private readonly manager: (id: string, principalKey: string) => StoredManager,
    private readonly changed: (id: string, principalKey: string) => void,
  ) {}

  private inScope(manager: StoredManager, context: ContextPlacement): boolean {
    return (
      manager.identity.scope.kind === "host" ||
      (context.hostId === manager.identity.hostId &&
        context.projectId === manager.identity.scope.projectId)
    );
  }

  private read(id: string): z.infer<typeof RecordSchema> | null {
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='context' AND id=?")
      .get(id);
    if (!row) return null;
    try {
      return RecordSchema.parse(JSON.parse(String(row.body)));
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  private canonical(context: ContextPlacement, principalKey: string): string {
    const id = managerDigest([principalKey, location(context)]);
    const matching = this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='context'")
      .all()
      .map((row) => {
        try {
          return { id: String(row.id), record: RecordSchema.parse(JSON.parse(String(row.body))) };
        } catch {
          throw new ManagerError("MANAGER_STORAGE_FAILED");
        }
      })
      .filter(
        (row) =>
          row.record.principalKey === principalKey &&
          location(row.record.context) === location(context),
      );
    if (matching.every((row) => row.id === id)) return id;
    return this.database.transaction(() => {
      const managers = this.database
        .prepare("SELECT id FROM manager_records WHERE kind='manager'")
        .all()
        .flatMap((row) => {
          try {
            const manager = this.manager(String(row.id), principalKey);
            return this.inScope(manager, context) ? [manager.identity.id] : [];
          } catch (error) {
            if (error instanceof ManagerError && error.code === "MANAGER_ACCESS_DENIED") return [];
            throw error;
          }
        });
      for (const row of matching) {
        if (
          row.id !== id &&
          !managers.some((managerId) =>
            [
              managerDigest([managerId, location(context)]),
              managerDigest([managerId, principalKey, location(context)]),
              managerDigest([principalKey, managerId, location(context)]),
            ].includes(row.id),
          )
        )
          throw new ManagerError("MANAGER_STORAGE_FAILED");
      }
      const semantic = (value: ManagerProjectContext) =>
        managerDigest({ description: value.description, sources: value.sources });
      if (new Set(matching.map((row) => semantic(row.record.context))).size !== 1)
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      const chosen = matching.toSorted(
        (a, b) => b.record.context.revision - a.record.context.revision,
      )[0];
      const history = new Map<string, ManagerProjectContext["sources"][number]>();
      for (const row of this.database
        .prepare("SELECT id,body FROM manager_records WHERE kind='context-source'")
        .all()) {
        let source: ManagerProjectContext["sources"][number];
        try {
          source = ManagerProjectContextSchema.shape.sources.element.parse(
            JSON.parse(String(row.body)),
          );
        } catch {
          throw new ManagerError("MANAGER_STORAGE_FAILED");
        }
        if (!matching.some((record) => managerDigest([record.id, source.id]) === row.id)) continue;
        const previous = history.get(source.id);
        if (
          previous &&
          previous.selectionRevision === source.selectionRevision &&
          selectionBody(previous) !== selectionBody(source)
        )
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        if (!previous || previous.selectionRevision < source.selectionRevision)
          history.set(source.id, source);
      }
      for (const source of history.values())
        this.database
          .prepare(
            `INSERT INTO manager_records(kind,id,body) VALUES('context-source',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body`,
          )
          .run(managerDigest([id, source.id]), JSON.stringify(source));
      for (const row of matching.filter((entry) => entry.id !== id)) {
        this.database
          .prepare(
            "INSERT INTO manager_records(kind,id,body) VALUES('context-legacy',?,?) ON CONFLICT(kind,id) DO NOTHING",
          )
          .run(row.id, JSON.stringify(row.record));
        this.database
          .prepare("DELETE FROM manager_records WHERE kind='context' AND id=?")
          .run(row.id);
      }
      this.database
        .prepare(
          `INSERT INTO manager_records(kind,id,body) VALUES('context',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body`,
        )
        .run(id, JSON.stringify(chosen.record));
      return id;
    });
  }

  get(
    managerId: string,
    context: ContextPlacement,
    principalKey: string,
  ): ManagerProjectContext | null {
    const manager = this.manager(managerId, principalKey);
    if (!this.inScope(manager, context)) throw new ManagerError("MANAGER_SCOPE_INVALID");
    return this.getExisting(context, principalKey);
  }

  /** Host-private metadata lookup only. The caller owns current placement/principal authorization. */
  getExisting(context: ContextPlacement, principalKey: string): ManagerProjectContext | null {
    const id = this.canonical(context, principalKey);
    const record = this.read(id);
    if (
      record &&
      (record.principalKey !== principalKey || location(record.context) !== location(context))
    )
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    return record?.context ?? null;
  }

  list(managerId: string, principalKey: string): ManagerProjectContext[] {
    const manager = this.manager(managerId, principalKey);
    const contexts: ManagerProjectContext[] = [];
    for (const row of this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='context'")
      .all()) {
      let record: z.infer<typeof RecordSchema>;
      try {
        record = RecordSchema.parse(JSON.parse(String(row.body)));
      } catch {
        throw new ManagerError("MANAGER_STORAGE_FAILED");
      }
      if (record.principalKey === principalKey && this.inScope(manager, record.context)) {
        const context = this.get(managerId, record.context, principalKey)!;
        if (!contexts.some((value) => location(value) === location(context)))
          contexts.push(context);
      }
    }
    return contexts.sort((left, right) => {
      const a = location(left);
      const b = location(right);
      if (a < b) return -1;
      if (a === b) return 0;
      return 1;
    });
  }

  manifestDigest(managerId: string, principalKey: string): string {
    return managerDigest(
      this.list(managerId, principalKey).map((context) => ({
        hostId: context.hostId,
        projectId: context.projectId,
        workspaceId: context.workspaceId,
        revision: context.revision,
        sources: context.sources,
      })),
    );
  }

  save(
    input: ManagerMutation & { context: ManagerProjectContext; expectedRevision: number },
  ): ManagerProjectContext {
    const context = ManagerProjectContextSchema.parse(input.context);
    if (!this.inScope(this.manager(input.managerId, input.principalKey), context))
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const id = this.canonical(context, input.principalKey);
    const request = managerDigest([input.principalKey, input.requestId]);
    const digest = managerDigest({
      action: "setProjectContext",
      managerId: input.managerId,
      hostId: context.hostId,
      projectId: context.projectId,
      workspaceId: context.workspaceId,
      description: context.description,
      sources: context.sources,
      expectedRevision: input.expectedRevision,
    });
    return this.database.transaction(() => {
      input.assertCurrent?.();
      const manager = this.manager(input.managerId, input.principalKey);
      if (!this.inScope(manager, context)) throw new ManagerError("MANAGER_SCOPE_INVALID");
      const replay = this.database
        .prepare("SELECT digest,body FROM manager_requests WHERE identity=?")
        .get(request);
      if (replay) {
        if (replay.digest !== digest) throw new ManagerError("MANAGER_INVALID_REQUEST");
        return ManagerProjectContextSchema.parse(JSON.parse(String(replay.body)));
      }
      const previous = this.read(id);
      if ((previous?.context.revision ?? 0) !== input.expectedRevision)
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      if (new Set(context.sources.map((source) => source.id)).size !== context.sources.length)
        throw new ManagerError("MANAGER_INVALID_REQUEST");
      for (const source of context.sources)
        if (
          source.hostId !== context.hostId ||
          source.projectId !== context.projectId ||
          source.workspaceId !== context.workspaceId
        )
          throw new ManagerError("MANAGER_SCOPE_INVALID");
      for (const existing of this.list(input.managerId, input.principalKey))
        if (
          location(existing) !== location(context) &&
          existing.sources.some((source) => context.sources.some((next) => next.id === source.id))
        )
          throw new ManagerError("MANAGER_INVALID_REQUEST");
      const sources = context.sources.map((source) => {
        const selectionId = managerDigest([id, source.id]);
        const oldRow = this.database
          .prepare("SELECT body FROM manager_records WHERE kind='context-source' AND id=?")
          .get(selectionId);
        const old = oldRow
          ? ManagerProjectContextSchema.shape.sources.element.parse(JSON.parse(String(oldRow.body)))
          : undefined;
        const selected = previous?.context.sources.some((item) => item.id === source.id) ?? false;
        const revision =
          selected && old && selectionBody(old) === selectionBody(source)
            ? old.selectionRevision
            : (old?.selectionRevision ?? -1) + 1;
        const next = { ...source, selectionRevision: revision };
        this.database
          .prepare(
            `INSERT INTO manager_records(kind,id,body) VALUES('context-source',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body`,
          )
          .run(selectionId, JSON.stringify(next));
        return next;
      });
      const saved = ManagerProjectContextSchema.parse({
        ...context,
        revision: input.expectedRevision + 1,
        sources,
      });
      this.database
        .prepare(
          `INSERT INTO manager_records(kind,id,body) VALUES('context',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body`,
        )
        .run(id, JSON.stringify({ version: 1, principalKey: input.principalKey, context: saved }));
      input.assertCurrent?.();
      this.database
        .prepare("INSERT INTO manager_requests(identity,digest,body) VALUES(?,?,?)")
        .run(request, digest, JSON.stringify(saved));
      this.changed(input.managerId, input.principalKey);
      return saved;
    });
  }
}
