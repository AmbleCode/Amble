// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
// Modified by Amble: reviewed recipe lifecycle and persistence.
import { createHash, randomUUID } from "node:crypto";
import {
  ENVIRONMENT_MAX_RECIPE_BYTES,
  EnvironmentRecipeFileSchema,
  EnvironmentRecipeResultSchema,
  EnvironmentReconcileResultSchema,
  EnvironmentRuntimeSchema,
  type EnvironmentAction,
  type EnvironmentConnection,
  type EnvironmentConnectTarget,
  type EnvironmentRecipe,
  type EnvironmentReview,
  type EnvironmentRuntime,
  type EnvironmentScope,
  type EnvironmentSnapshot,
} from "@getpaseo/protocol/workspace-environments";
import { EnvironmentError } from "./errors.js";
import type {
  EnvironmentAccess,
  EnvironmentConnectionPort,
  EnvironmentRepositoryPort,
  EnvironmentRunner,
  EnvironmentStore,
} from "./ports.js";
import { scopeKey, type PersistedEnvironment } from "./store.js";

export const environmentHash = (text: string): string =>
  createHash("sha256").update(text).digest("hex");
const EMPTY_CATALOG = '{"version":1,"recipes":[]}';
const inProgress = new Set<EnvironmentRuntime["state"]>([
  "creating",
  "suspending",
  "resuming",
  "destroying",
  "reconciling",
]);
const pendingState = {
  create: "creating",
  suspend: "suspending",
  resume: "resuming",
  destroy: "destroying",
  reconcile: "reconciling",
} as const;
interface ReviewEntry {
  review: EnvironmentReview;
  sessionId: string;
  recipe: EnvironmentRecipe;
}
interface ActiveOperation {
  controller: AbortController;
  sessionId: string;
  operationId: string;
  done: Promise<void>;
}

export function parseEnvironmentCatalog(text: string | null) {
  const source = text ?? EMPTY_CATALOG;
  if (Buffer.byteLength(source) > ENVIRONMENT_MAX_RECIPE_BYTES)
    throw new EnvironmentError("ENVIRONMENT_INVALID");
  try {
    return {
      catalog: EnvironmentRecipeFileSchema.parse(JSON.parse(source)),
      catalogHash: environmentHash(source),
    };
  } catch {
    throw new EnvironmentError("ENVIRONMENT_INVALID");
  }
}

export class WorkspaceEnvironmentsService {
  private readonly active = new Map<string, ActiveOperation>();
  private readonly reviews = new Map<string, ReviewEntry>();
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly lifetimes = new Map<string, Map<string, object>>();
  private ready?: Promise<void>;
  private disposed = false;
  private readonly now: () => number;

  constructor(
    private readonly ports: {
      repository: EnvironmentRepositoryPort;
      store: EnvironmentStore;
      runner: EnvironmentRunner;
      connections: EnvironmentConnectionPort;
      now?: () => number;
    },
  ) {
    this.now = ports.now ?? Date.now;
  }

  /** Startup reconciliation never reruns a recipe. Persisted incomplete intents become Unknown. */
  initialize(): Promise<void> {
    this.ready ??= (async () => {
      for (const record of await this.ports.store.list()) {
        if (inProgress.has(record.runtime.state)) {
          this.update(record, "unknown", "ENVIRONMENT_UNKNOWN");
          await this.ports.store.write(record);
        }
      }
    })().catch((error: unknown) => {
      this.ready = undefined;
      throw error;
    });
    return this.ready;
  }

  private async authorize(access: EnvironmentAccess, scope: EnvironmentScope) {
    if (this.disposed) throw new EnvironmentError("ENVIRONMENT_DISPOSED");
    await access.authorize(scope);
    access.assertCurrent(scope);
    await this.initialize();
    access.assertCurrent(scope);
  }

  private async lock<T>(scope: EnvironmentScope, run: () => Promise<T>): Promise<T> {
    const key = scopeKey(scope);
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(run);
    this.locks.set(key, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(key) === next) this.locks.delete(key);
    }
  }

  private operationFence(access: EnvironmentAccess, scope: EnvironmentScope): () => void {
    const key = scopeKey(scope);
    let scopes = this.lifetimes.get(access.sessionId);
    if (!scopes) {
      scopes = new Map();
      this.lifetimes.set(access.sessionId, scopes);
    }
    let generation = scopes.get(key);
    if (!generation) {
      generation = {};
      scopes.set(key, generation);
    }
    const admittedScopes = scopes;
    const admittedGeneration = generation;
    return () => {
      if (
        this.disposed ||
        this.lifetimes.get(access.sessionId) !== admittedScopes ||
        admittedScopes.get(key) !== admittedGeneration
      )
        throw new EnvironmentError("ENVIRONMENT_DISPOSED");
      access.assertCurrent(scope);
    };
  }

  private actions(record: PersistedEnvironment): EnvironmentAction[] {
    const { state } = record.runtime;
    if (inProgress.has(state) || state === "destroyed") return [];
    if (state === "unknown")
      return record.recipe.reconcile ? ["reconcile", "destroy"] : ["destroy"];
    return [state === "running" ? "suspend" : "resume", "destroy", "reconcile"].filter((action) =>
      Boolean(record.recipe[action as EnvironmentAction]),
    ) as EnvironmentAction[];
  }

  private publicRuntime(record: PersistedEnvironment): EnvironmentRuntime {
    return EnvironmentRuntimeSchema.parse({
      ...record.runtime,
      availableActions: this.actions(record),
    });
  }

  private update(
    record: PersistedEnvironment,
    state: EnvironmentRuntime["state"],
    diagnostic: EnvironmentRuntime["diagnostic"] = null,
  ) {
    record.runtime = {
      ...record.runtime,
      state,
      diagnostic,
      revision: record.runtime.revision + 1,
      updatedAt: this.now(),
      connectionType: record.result?.connection.type ?? null,
    };
    record.runtime.availableActions = this.actions(record);
  }

  async list(access: EnvironmentAccess, scope: EnvironmentScope): Promise<EnvironmentSnapshot> {
    await this.authorize(access, scope);
    const snapshot = await this.lock(scope, async () => {
      const contents = (await this.ports.repository.read(scope)) ?? EMPTY_CATALOG;
      if (Buffer.byteLength(contents) > ENVIRONMENT_MAX_RECIPE_BYTES)
        throw new EnvironmentError("ENVIRONMENT_INVALID");
      let catalog: EnvironmentSnapshot["catalog"] = null;
      try {
        catalog = parseEnvironmentCatalog(contents).catalog;
      } catch {
        /* Keep malformed source editable. */
      }
      const record = await this.ports.store.read(scope);
      if (record && inProgress.has(record.runtime.state) && !this.active.has(scopeKey(scope))) {
        this.update(record, "unknown", "ENVIRONMENT_UNKNOWN");
        await this.ports.store.write(record);
      }
      return {
        kind: "snapshot" as const,
        catalog,
        contents,
        catalogHash: environmentHash(contents),
        diagnostic: catalog ? null : ("ENVIRONMENT_INVALID" as const),
        runtime: record ? this.publicRuntime(record) : null,
      };
    });
    access.assertCurrent(scope);
    return snapshot;
  }

  async save(
    access: EnvironmentAccess,
    scope: EnvironmentScope,
    expectedHash: string,
    contents: string,
  ): Promise<EnvironmentSnapshot> {
    await this.authorize(access, scope);
    parseEnvironmentCatalog(contents);
    await this.lock(scope, async () => {
      const current = (await this.ports.repository.read(scope)) ?? EMPTY_CATALOG;
      if (environmentHash(current) !== expectedHash)
        throw new EnvironmentError("ENVIRONMENT_CONFLICT");
      access.assertCurrent(scope);
      const authorizeCurrent = Object.assign(
        async () => {
          try {
            await access.authorize(scope);
            access.assertCurrent(scope);
            return !this.disposed;
          } catch {
            return false;
          }
        },
        {
          current: () => {
            try {
              access.assertCurrent(scope);
              return !this.disposed;
            } catch {
              return false;
            }
          },
        },
      );
      await this.ports.repository.compareAndWrite(scope, expectedHash, contents, authorizeCurrent);
    });
    return this.list(access, scope);
  }

  async review(
    access: EnvironmentAccess,
    scope: EnvironmentScope,
    action: EnvironmentAction,
    recipeId?: string,
  ): Promise<EnvironmentReview> {
    await this.authorize(access, scope);
    return this.lock(scope, async () => {
      access.assertCurrent(scope);
      const source = (await this.ports.repository.read(scope)) ?? EMPTY_CATALOG;
      if (Buffer.byteLength(source) > ENVIRONMENT_MAX_RECIPE_BYTES)
        throw new EnvironmentError("ENVIRONMENT_INVALID");
      const record = await this.ports.store.read(scope);
      if (record && inProgress.has(record.runtime.state))
        throw new EnvironmentError("ENVIRONMENT_BUSY");
      let recipe: EnvironmentRecipe | undefined;
      if (action === "create") {
        if (record && record.runtime.state !== "destroyed")
          throw new EnvironmentError("ENVIRONMENT_CONFLICT");
        recipe = parseEnvironmentCatalog(source).catalog.recipes.find(
          (item) => item.id === recipeId,
        );
      } else {
        if (!record || !this.actions(record).includes(action))
          throw new EnvironmentError("ENVIRONMENT_UNSUPPORTED");
        recipe = record.recipe;
      }
      const command = recipe?.[action];
      if (!recipe || !command) throw new EnvironmentError("ENVIRONMENT_UNSUPPORTED");
      const review: EnvironmentReview = {
        reviewId: randomUUID(),
        scope,
        action,
        recipeId: recipe.id,
        recipeName: recipe.name,
        recipeHash: environmentHash(JSON.stringify(recipe)),
        catalogHash: environmentHash(source),
        runtimeRevision: record?.runtime.revision ?? 0,
        command,
        expiresAt: this.now() + 5 * 60_000,
      };
      for (const [id, entry] of this.reviews)
        if (entry.review.expiresAt <= this.now()) this.reviews.delete(id);
      if (this.reviews.size >= 256) throw new EnvironmentError("ENVIRONMENT_BUSY");
      this.reviews.set(review.reviewId, { review, recipe, sessionId: access.sessionId });
      access.assertCurrent(scope);
      return structuredClone(review);
    });
  }

  async execute(
    access: EnvironmentAccess,
    scope: EnvironmentScope,
    reviewId: string,
    operationId: string,
  ): Promise<EnvironmentRuntime> {
    await this.authorize(access, scope);
    const assertLifetime = this.operationFence(access, scope);
    return this.lock(scope, async () => {
      assertLifetime();
      const previous = await this.ports.store.read(scope);
      const replay = previous?.operations.find((operation) => operation.id === operationId);
      if (replay) {
        if (replay.reviewId !== reviewId) throw new EnvironmentError("ENVIRONMENT_CONFLICT");
        return this.publicRuntime(previous!);
      }
      const { review, recipe } = this.executionReview(access, scope, reviewId, previous);
      await this.assertReviewedAction(scope, review, previous);
      const cwd = await this.ports.repository.executionDirectory(scope);
      assertLifetime();
      const record: PersistedEnvironment =
        review.action === "create"
          ? {
              version: 1,
              recipe: structuredClone(recipe),
              result: null,
              operations: previous?.operations ?? [],
              runtime: {
                runtimeId: randomUUID(),
                scope,
                recipeId: recipe.id,
                recipeName: recipe.name,
                recipeHash: review.recipeHash,
                revision: previous?.runtime.revision ?? 0,
                state: "creating",
                updatedAt: this.now(),
                operationId,
                lastAction: review.action,
                availableActions: [],
                connectionType: null,
                diagnostic: null,
              },
            }
          : previous!;
      record.operations.push({ id: operationId, reviewId });
      record.runtime.operationId = operationId;
      record.runtime.lastAction = review.action;
      this.update(record, pendingState[review.action]);
      await this.ports.store.write(record); // Intent is durable before a process can run.
      this.reviews.delete(reviewId);
      const controller = new AbortController();
      const accepted = this.publicRuntime(record);
      const done = this.perform(
        access,
        record,
        review.action,
        cwd,
        controller.signal,
        assertLifetime,
      ).finally(() => {
        this.active.delete(scopeKey(scope));
      });
      this.active.set(scopeKey(scope), {
        controller,
        sessionId: access.sessionId,
        operationId,
        done,
      });
      return accepted;
    });
  }

  private executionReview(
    access: EnvironmentAccess,
    scope: EnvironmentScope,
    reviewId: string,
    previous: PersistedEnvironment | null,
  ): ReviewEntry {
    const entry = this.reviews.get(reviewId);
    if (!entry || entry.sessionId !== access.sessionId || entry.review.expiresAt <= this.now())
      throw new EnvironmentError("ENVIRONMENT_REVIEW_EXPIRED");
    if (
      scopeKey(entry.review.scope) !== scopeKey(scope) ||
      (previous?.runtime.revision ?? 0) !== entry.review.runtimeRevision
    )
      throw new EnvironmentError("ENVIRONMENT_CONFLICT");
    if (this.active.has(scopeKey(scope)) || (previous && inProgress.has(previous.runtime.state)))
      throw new EnvironmentError("ENVIRONMENT_BUSY");
    if ((previous?.operations.length ?? 0) >= 1024)
      throw new EnvironmentError("ENVIRONMENT_STORAGE");
    return entry;
  }

  private async assertReviewedAction(
    scope: EnvironmentScope,
    review: EnvironmentReview,
    previous: PersistedEnvironment | null,
  ): Promise<void> {
    if (review.action === "create") {
      const catalog = parseEnvironmentCatalog(await this.ports.repository.read(scope));
      if (
        catalog.catalogHash !== review.catalogHash ||
        (previous && previous.runtime.state !== "destroyed")
      )
        throw new EnvironmentError("ENVIRONMENT_CONFLICT");
    } else if (!previous || !this.actions(previous).includes(review.action))
      throw new EnvironmentError("ENVIRONMENT_CONFLICT");
  }

  private async perform(
    access: EnvironmentAccess,
    record: PersistedEnvironment,
    action: EnvironmentAction,
    cwd: string,
    signal: AbortSignal,
    assertLifetime: () => void,
  ): Promise<void> {
    const scope = record.runtime.scope;
    const intentRevision = record.runtime.revision;
    const assertOperationCurrent = () => {
      assertLifetime();
      if (signal.aborted) throw new EnvironmentError("ENVIRONMENT_DISPOSED");
    };
    try {
      assertOperationCurrent();
      await access.authorize(scope);
      assertOperationCurrent();
      const result = await this.ports.runner.run({
        command: record.recipe[action]!,
        cwd,
        signal,
        beforeSpawn: assertOperationCurrent,
        context: {
          schemaVersion: 1,
          scope,
          runtimeId: record.runtime.runtimeId,
          operationId: record.runtime.operationId,
          action,
          ...(record.result ? { resourceId: record.result.resourceId } : {}),
        },
      });
      if (result.uncertain || result.exitCode !== 0 || signal.aborted)
        throw new EnvironmentError("ENVIRONMENT_UNKNOWN");
      assertOperationCurrent();
      if (Buffer.byteLength(result.stdout) > 32 * 1024)
        throw new EnvironmentError("ENVIRONMENT_INVALID");
      await this.applyResult(access, record, action, result.stdout);
      assertOperationCurrent();
    } catch {
      // A process can provision a billable resource even if it fails or its response is lost.
      this.update(record, "unknown", "ENVIRONMENT_UNKNOWN");
    }
    try {
      await this.lock(scope, () =>
        this.writeTerminalResult(access, record, intentRevision, assertOperationCurrent),
      );
    } catch {
      // Keep the durable pending intent; initialize/reconnect will surface Unknown, never success.
    }
  }

  private async ownsPersistedIntent(
    record: PersistedEnvironment,
    intentRevision: number,
  ): Promise<boolean> {
    const current = await this.ports.store.read(record.runtime.scope);
    return Boolean(
      current &&
      current.runtime.runtimeId === record.runtime.runtimeId &&
      current.runtime.operationId === record.runtime.operationId &&
      current.runtime.revision === intentRevision,
    );
  }

  private assertOperationOwner(access: EnvironmentAccess, record: PersistedEnvironment): void {
    const operation = this.active.get(scopeKey(record.runtime.scope));
    if (
      operation?.sessionId !== access.sessionId ||
      operation.operationId !== record.runtime.operationId
    )
      throw new EnvironmentError("ENVIRONMENT_CONFLICT");
  }

  private async writeTerminalResult(
    access: EnvironmentAccess,
    record: PersistedEnvironment,
    intentRevision: number,
    assertCurrent: () => void,
  ): Promise<void> {
    if (!(await this.ownsPersistedIntent(record, intentRevision))) return;
    const assertOwner = () => this.assertOperationOwner(access, record);
    if (record.runtime.state === "unknown") {
      await this.ports.store.write(record, { assertCurrent: assertOwner });
      return;
    }
    let denied = false;
    const assertCommitCurrent = () => {
      assertOwner();
      try {
        assertCurrent();
      } catch (error) {
        denied = true;
        throw error;
      }
    };
    try {
      assertCommitCurrent();
      await this.ports.store.write(record, { assertCurrent: assertCommitCurrent });
    } catch (error) {
      if (!denied) throw error;
      // A known precommit denial leaves the prior durable intent intact. Own
      // recovery metadata may settle Unknown, never overwrite a newer operation.
      if (!(await this.ownsPersistedIntent(record, intentRevision))) return;
      this.update(record, "unknown", "ENVIRONMENT_UNKNOWN");
      await this.ports.store.write(record, { assertCurrent: assertOwner });
    }
  }

  private async applyResult(
    access: EnvironmentAccess,
    record: PersistedEnvironment,
    action: EnvironmentAction,
    stdout: string,
  ): Promise<void> {
    if (action === "create" || action === "resume") {
      const parsed = EnvironmentRecipeResultSchema.parse(JSON.parse(stdout));
      if (
        record.result &&
        (parsed.resourceId !== record.result.resourceId ||
          parsed.connection.projectRoot !== record.result.connection.projectRoot)
      )
        throw new EnvironmentError("ENVIRONMENT_INVALID");
      await this.validateConnection(access, record.runtime.scope, parsed.connection);
      record.result = parsed;
      this.update(record, "running");
      return;
    }
    if (action === "reconcile") {
      await this.applyReconciliation(access, record, stdout);
      return;
    }
    // Fixed acknowledgement avoids treating an arbitrary successful command as proof of deletion.
    const parsed = JSON.parse(stdout) as Record<string, unknown>;
    const expectedState = action === "destroy" ? "destroyed" : "suspended";
    if (
      parsed.schemaVersion !== 1 ||
      parsed.state !== expectedState ||
      Object.keys(parsed).length !== 2
    )
      throw new EnvironmentError("ENVIRONMENT_INVALID");
    this.update(record, expectedState);
  }

  private async applyReconciliation(
    access: EnvironmentAccess,
    record: PersistedEnvironment,
    stdout: string,
  ): Promise<void> {
    const parsed = EnvironmentReconcileResultSchema.parse(JSON.parse(stdout));
    if (record.result && parsed.resourceId && parsed.resourceId !== record.result.resourceId)
      throw new EnvironmentError("ENVIRONMENT_INVALID");
    if (parsed.state === "running" || parsed.state === "suspended") {
      const resourceId = parsed.resourceId ?? record.result?.resourceId;
      const connection = parsed.connection ?? record.result?.connection;
      if (!resourceId || !connection) throw new EnvironmentError("ENVIRONMENT_INVALID");
      if (record.result && connection.projectRoot !== record.result.connection.projectRoot)
        throw new EnvironmentError("ENVIRONMENT_INVALID");
      await this.validateConnection(access, record.runtime.scope, connection);
      record.result = { schemaVersion: 1, resourceId, connection };
    }
    this.update(record, parsed.state, parsed.state === "unknown" ? "ENVIRONMENT_UNKNOWN" : null);
  }

  private async validateConnection(
    access: EnvironmentAccess,
    scope: EnvironmentScope,
    connection: EnvironmentConnection,
  ) {
    await access.authorize(scope);
    access.assertCurrent(scope);
    await this.ports.connections.validate(scope, connection);
    access.assertCurrent(scope);
  }

  async cancel(
    access: EnvironmentAccess,
    scope: EnvironmentScope,
    operationId: string,
  ): Promise<EnvironmentRuntime> {
    await this.authorize(access, scope);
    const operation = this.active.get(scopeKey(scope));
    if (operation && operation.operationId === operationId) {
      operation.controller.abort();
      await operation.done;
    }
    const record = await this.ports.store.read(scope);
    if (!record || record.runtime.operationId !== operationId)
      throw new EnvironmentError("ENVIRONMENT_CONFLICT");
    access.assertCurrent(scope);
    return this.publicRuntime(record);
  }

  async connect(
    access: EnvironmentAccess,
    scope: EnvironmentScope,
  ): Promise<{ target: EnvironmentConnectTarget }> {
    await this.authorize(access, scope);
    return this.lock(scope, async () => {
      const record = await this.ports.store.read(scope);
      if (!record?.result || record.runtime.state !== "running")
        throw new EnvironmentError("ENVIRONMENT_CONFLICT");
      try {
        access.assertCurrent(scope);
        await this.ports.connections.validate(scope, record.result.connection);
        access.assertCurrent(scope);
        return {
          target: {
            scope: { ...scope },
            runtimeId: record.runtime.runtimeId,
            runtimeRevision: record.runtime.revision,
            connection: structuredClone(record.result.connection),
          },
        };
      } catch {
        throw new EnvironmentError("ENVIRONMENT_CONNECTION_FAILED");
      }
    });
  }

  async disposeSession(sessionId: string): Promise<void> {
    this.lifetimes.delete(sessionId);
    for (const [id, entry] of this.reviews)
      if (entry.sessionId === sessionId) this.reviews.delete(id);
    const tasks = [...this.active.values()].filter(
      (operation) => operation.sessionId === sessionId,
    );
    for (const task of tasks) task.controller.abort();
    await Promise.all(tasks.map((task) => task.done));
  }

  /** Revoke one caller's affected scope without stopping its other workspaces. */
  async disposeScope(sessionId: string, scope: EnvironmentScope): Promise<void> {
    const key = scopeKey(scope);
    this.lifetimes.get(sessionId)?.delete(key);
    for (const [id, entry] of this.reviews)
      if (entry.sessionId === sessionId && scopeKey(entry.review.scope) === key)
        this.reviews.delete(id);
    const operation = this.active.get(key);
    if (operation?.sessionId !== sessionId) return;
    operation.controller.abort();
    await operation.done;
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.lifetimes.clear();
    this.reviews.clear();
    const tasks = [...this.active.values()];
    for (const task of tasks) task.controller.abort();
    await Promise.all(tasks.map((task) => task.done));
  }
}
