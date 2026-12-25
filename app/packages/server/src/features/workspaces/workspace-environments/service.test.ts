import { readFile, writeFile, type FileHandle } from "node:fs/promises";
import { existsSync, promises as fs } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, test, vi } from "vitest";
import type {
  EnvironmentAction,
  EnvironmentRecipe,
  EnvironmentRuntime,
  EnvironmentScope,
} from "@amble/protocol/workspace-environments";
import { projectJobHelperPath } from "../../../utils/project-process.js";
import {
  createEnvironmentCommandRunner,
  createEnvironmentRepositoryPort,
  EnvironmentError,
  FileEnvironmentStore,
  WorkspaceEnvironmentsService,
  type EnvironmentAccess,
  type EnvironmentRunner,
} from "./index.js";
import { captureProcessIdentity } from "../../../test-utils/capture-process-identity.js";
import { waitForProcessExit } from "../../../test-utils/process-probe.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const scope = { projectId: "project-a", workspaceId: "workspace-a" };
const isTemporaryRuntimeFile = (file: string) => file.endsWith(".tmp");
const resources: Array<{ dir: string; service: WorkspaceEnvironmentsService }> = [];

function deferredGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

const successfulLifecycleRunner: EnvironmentRunner = {
  run: async (input) => {
    input.beforeSpawn();
    const action = input.context.action;
    const result = {
      schemaVersion: 1,
      resourceId: "lifetime-fixture-resource",
      connection: {
        type: "amble",
        connectionId: "lifetime-fixture-saved",
        projectRoot: "/workspace",
      },
    };
    if (action === "suspend" || action === "destroy") {
      return {
        exitCode: 0,
        uncertain: false,
        stdout: JSON.stringify({
          schemaVersion: 1,
          state: action === "destroy" ? "destroyed" : "suspended",
        }),
      };
    }
    const output = action === "reconcile" ? { ...result, state: "running" } : result;
    return { exitCode: 0, uncertain: false, stdout: JSON.stringify(output) };
  },
};
const fixtureScript = `
const fs = require('node:fs'); const {spawn} = require('node:child_process');
let input = ''; process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
 const c = JSON.parse(input); const action = process.argv[2];
 fs.appendFileSync('operations.jsonl', JSON.stringify(c) + '\\n');
 const connection = {type:'ssh',host:'fixture.invalid',port:22,username:'dev',projectRoot:'/workspace'};
 const result = {schemaVersion:1,resourceId:'fixture-resource',connection};
 if (action === 'hang') { const child = spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
   fs.writeFileSync('pids.json', JSON.stringify([process.pid,child.pid])); setInterval(()=>{},1000); return; }
 if (action === 'bad') { process.stderr.write('SECRET_PROVIDER_TOKEN'); process.stdout.write('SECRET_PROVIDER_TOKEN'); return; }
 const state = action === 'destroy' ? 'destroyed' : action === 'suspend' ? 'suspended' : 'running';
 if (action !== 'reconcile') fs.writeFileSync('provider-state.json',JSON.stringify({state}));
 if (action === 'create' || action === 'resume') console.log(JSON.stringify(result));
 else if (action === 'reconcile') console.log(JSON.stringify({...result,state:JSON.parse(fs.readFileSync('provider-state.json')).state}));
 else console.log(JSON.stringify({schemaVersion:1,state}));
});
`;

async function fixture(overrideRunner?: EnvironmentRunner) {
  if (!overrideRunner && process.platform === "win32" && !existsSync(projectJobHelperPath()))
    throw new Error(
      "ENVIRONMENT_FIXTURE_NATIVE_HELPER_UNAVAILABLE: prepare the existing owned-process helper in the isolated workspace.",
    );
  const dir = await createTempDir("amble-environment-", { cleanup: "manual" });
  const script = join(dir, "recipe.cjs");
  await writeFile(script, fixtureScript);
  const command = (action: string) => ({
    file: process.execPath,
    args: [script, action],
    timeoutSeconds: 10,
  });
  const recipe: EnvironmentRecipe = {
    id: "fixture",
    name: "Fixture recipe",
    create: command("create"),
    suspend: command("suspend"),
    resume: command("resume"),
    destroy: command("destroy"),
    reconcile: command("reconcile"),
  };
  let allowed = true;
  const assertAuthorized = () => {
    if (!allowed) throw new EnvironmentError("ENVIRONMENT_DENIED");
  };
  const access: EnvironmentAccess = {
    sessionId: "session-a",
    authorize: async () => assertAuthorized(),
    assertCurrent: assertAuthorized,
  };
  const repository = createEnvironmentRepositoryPort({
    resolve: async (value) => {
      assertAuthorized();
      if (value.projectId !== scope.projectId || value.workspaceId !== scope.workspaceId)
        throw new EnvironmentError("ENVIRONMENT_DENIED");
      return { repositoryRoot: dir, workspaceDirectory: dir };
    },
    authorizeWrite: async () => allowed,
  });
  const realRunner = createEnvironmentCommandRunner({
    environment: async () => ({ SystemRoot: process.env.SystemRoot, PATH: process.env.PATH }),
  });
  const run = vi.fn(overrideRunner?.run ?? realRunner.run);
  const store = new FileEnvironmentStore(join(dir, "private-runtime"));
  const connections = { validate: vi.fn(async () => undefined) };
  let now = Date.now();
  const service = new WorkspaceEnvironmentsService({
    repository,
    store,
    runner: { run },
    connections,
    now: () => now,
  });
  resources.push({ dir, service });
  const initial = await service.list(access, scope);
  await service.save(
    access,
    scope,
    initial.catalogHash,
    JSON.stringify({ version: 1, recipes: [recipe] }),
  );
  return {
    dir,
    recipe,
    command,
    service,
    repository,
    store,
    connections,
    access,
    run,
    revoke: () => {
      allowed = false;
    },
    advance: () => {
      now += 300001;
    },
    async perform(action: EnvironmentAction, id = `op-${action}`) {
      const review = await service.review(
        access,
        scope,
        action,
        action === "create" ? recipe.id : undefined,
      );
      return service.execute(access, scope, review.reviewId, id);
    },
    async settled() {
      let runtime: EnvironmentRuntime | null = null;
      await vi.waitFor(
        async () => {
          runtime = (await service.list(access, scope)).runtime;
          expect(
            runtime && ["running", "suspended", "destroyed", "unknown"].includes(runtime.state),
          ).toBe(true);
        },
        { timeout: 14000, interval: 30 },
      );
      return runtime! as EnvironmentRuntime;
    },
  };
}

afterEach(async () => {
  for (const resource of resources.splice(0)) {
    await resource.service.dispose();
    // Only the resolved, explicitly created temporary fixture root is removed.
    expect(resource.dir.startsWith(join(tmpdir(), "amble-environment-"))).toBe(true);
    await removeTempDir(resource.dir);
  }
  vi.restoreAllMocks();
});

describe("reviewed workspace environment lifecycle", () => {
  test("runs real local fixture processes through create/suspend/resume/destroy and persists state", async () => {
    const f = await fixture();
    expect((await f.perform("create")).state).toBe("creating");
    expect((await f.settled()).state).toBe("running");
    expect(await f.service.connect(f.access, scope)).toMatchObject({
      target: { scope, connection: { type: "ssh", host: "fixture.invalid" } },
    });
    for (const [action, expected] of [
      ["suspend", "suspended"],
      ["resume", "running"],
      ["destroy", "destroyed"],
    ] as const) {
      await f.perform(action);
      expect((await f.settled()).state).toBe(expected);
    }
    const persisted = await f.store.read(scope);
    expect(persisted?.runtime.state).toBe("destroyed");
    expect(persisted?.operations).toHaveLength(4);
    expect(f.run).toHaveBeenCalledTimes(4);
    const contexts = (await readFile(join(f.dir, "operations.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(contexts.map((context) => context.action)).toEqual([
      "create",
      "suspend",
      "resume",
      "destroy",
    ]);
    expect(contexts[1].resourceId).toBe("fixture-resource");
    expect(new Set(contexts.map((context) => context.runtimeId)).size).toBe(1);
  });

  test("denies execution without review, changed files, expired review and another session", async () => {
    const f = await fixture();
    await expect(
      f.service.execute(f.access, scope, "missing-review", "no-review"),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_REVIEW_EXPIRED" });
    const review = await f.service.review(f.access, scope, "create", f.recipe.id);
    await expect(
      f.service.execute(
        { ...f.access, sessionId: "other" },
        scope,
        review.reviewId,
        "other-session",
      ),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_REVIEW_EXPIRED" });
    const snapshot = await f.service.list(f.access, scope);
    await f.service.save(
      f.access,
      scope,
      snapshot.catalogHash,
      JSON.stringify({ version: 1, recipes: [{ ...f.recipe, name: "Changed" }] }),
    );
    await expect(
      f.service.execute(f.access, scope, review.reviewId, "changed-file"),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_CONFLICT" });
    const expired = await f.service.review(f.access, scope, "create", f.recipe.id);
    f.advance();
    await expect(
      f.service.execute(f.access, scope, expired.reviewId, "expired"),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_REVIEW_EXPIRED" });
    expect(f.run).not.toHaveBeenCalled();
  });

  test("retains operation idempotency across reconnect and rejects changed review replay", async () => {
    const f = await fixture();
    const review = await f.service.review(f.access, scope, "create", f.recipe.id);
    await f.service.execute(f.access, scope, review.reviewId, "durable-op");
    await f.settled();
    const reconnect = new WorkspaceEnvironmentsService({
      repository: f.repository,
      store: f.store,
      runner: { run: f.run },
      connections: f.connections,
    });
    expect(
      (
        await reconnect.execute(
          { ...f.access, sessionId: "reconnected" },
          scope,
          review.reviewId,
          "durable-op",
        )
      ).state,
    ).toBe("running");
    await expect(
      reconnect.execute(f.access, scope, "different-review", "durable-op"),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_CONFLICT" });
    expect(f.run).toHaveBeenCalledTimes(1);
    await reconnect.dispose();
  });

  test("turns incomplete startup intents into Unknown and explicitly reconciles with a fresh review", async () => {
    const f = await fixture();
    await f.perform("create");
    await f.settled();
    const record = (await f.store.read(scope))!;
    record.runtime.state = "resuming";
    await f.store.write(record);
    const restart = new WorkspaceEnvironmentsService({
      repository: f.repository,
      store: f.store,
      runner: { run: f.run },
      connections: f.connections,
    });
    const recovered = await restart.list(f.access, scope);
    expect(recovered.runtime?.state).toBe("unknown");
    expect(recovered.runtime?.availableActions).toEqual(["reconcile", "destroy"]);
    expect(f.run).toHaveBeenCalledTimes(1);
    const review = await restart.review(f.access, scope, "reconcile");
    await restart.execute(f.access, scope, review.reviewId, "explicit-check");
    await vi.waitFor(
      async () => expect((await restart.list(f.access, scope)).runtime?.state).toBe("running"),
      { timeout: 14000 },
    );
    expect(f.run).toHaveBeenCalledTimes(2);
    await restart.dispose();
  });

  test("invalid recipe output becomes Unknown without exposing stdout/stderr or auto-cleaning", async () => {
    const f = await fixture();
    const before = await f.service.list(f.access, scope);
    await f.service.save(
      f.access,
      scope,
      before.catalogHash,
      JSON.stringify({ version: 1, recipes: [{ ...f.recipe, create: f.command("bad") }] }),
    );
    await f.perform("create");
    const runtime = await f.settled();
    expect(runtime.state).toBe("unknown");
    expect(runtime.diagnostic).toBe("ENVIRONMENT_UNKNOWN");
    expect(JSON.stringify(await f.service.list(f.access, scope))).not.toContain(
      "SECRET_PROVIDER_TOKEN",
    );
    expect(f.run).toHaveBeenCalledTimes(1);
  });

  test("keeps lifecycle commands pinned when repository recipes change or become invalid", async () => {
    const f = await fixture();
    await f.perform("create");
    await f.settled();
    await writeFile(join(f.dir, ".amble", "environments.json"), "{invalid");
    const review = await f.service.review(f.access, scope, "destroy");
    expect(review.command.args).toEqual(f.recipe.destroy.args);
    await f.service.execute(f.access, scope, review.reviewId, "pinned-destroy");
    expect((await f.settled()).state).toBe("destroyed");
  });

  test("rejects changed resource identity on resume and does not expose the changed target", async () => {
    let call = 0;
    const f = await fixture({
      run: async () => {
        ++call;
        const connection = { type: "amble", connectionId: "saved", projectRoot: "/workspace" };
        return {
          exitCode: 0,
          uncertain: false,
          stdout: JSON.stringify(
            call === 2
              ? { schemaVersion: 1, state: "suspended" }
              : {
                  schemaVersion: 1,
                  resourceId: call === 1 ? "original" : "other-resource",
                  connection,
                },
          ),
        };
      },
    });
    await f.perform("create");
    await f.settled();
    await f.perform("suspend");
    await f.settled();
    await f.perform("resume");
    expect((await f.settled()).state).toBe("unknown");
    expect((await f.store.read(scope))?.result?.resourceId).toBe("original");
    await expect(f.service.connect(f.access, scope)).rejects.toMatchObject({
      code: "ENVIRONMENT_CONFLICT",
    });
  });

  test("retains malformed repository recipes for repair and prevents a stale save", async () => {
    const f = await fixture();
    await writeFile(join(f.dir, ".amble", "environments.json"), "{broken");
    const broken = await f.service.list(f.access, scope);
    expect(broken.contents).toBe("{broken");
    expect(broken.catalog).toBeNull();
    await f.service.save(
      f.access,
      scope,
      broken.catalogHash,
      JSON.stringify({ version: 1, recipes: [f.recipe] }),
    );
    await expect(
      f.service.save(
        f.access,
        scope,
        broken.catalogHash,
        JSON.stringify({ version: 1, recipes: [] }),
      ),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_CONFLICT" });
  });

  test("checks authority before any repository/process operation and again after review", async () => {
    const f = await fixture();
    const review = await f.service.review(f.access, scope, "create", f.recipe.id);
    const spy = vi.spyOn(f.repository, "read");
    f.revoke();
    await expect(
      f.service.execute(f.access, scope, review.reviewId, "revoked-op"),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_DENIED" });
    await expect(f.service.list(f.access, scope)).rejects.toMatchObject({
      code: "ENVIRONMENT_DENIED",
    });
    expect(spy).not.toHaveBeenCalled();
    expect(f.run).not.toHaveBeenCalled();
  });

  test("cancels the actual owned process tree and keeps the runtime for provider recovery", async () => {
    const f = await fixture();
    const snapshot = await f.service.list(f.access, scope);
    await f.service.save(
      f.access,
      scope,
      snapshot.catalogHash,
      JSON.stringify({ version: 1, recipes: [{ ...f.recipe, create: f.command("hang") }] }),
    );
    await f.perform("create", "cancel-me");
    let pids: number[] = [];
    await vi.waitFor(
      async () => {
        pids = JSON.parse(await readFile(join(f.dir, "pids.json"), "utf8"));
        expect(pids).toHaveLength(2);
      },
      { timeout: 14000 },
    );
    const recipeProcesses = await Promise.all(pids.map(captureProcessIdentity));
    expect((await f.service.cancel(f.access, scope, "cancel-me")).state).toBe("unknown");
    for (const target of recipeProcesses) await waitForProcessExit(target, { timeoutMs: 5_000 });
    expect((await f.store.read(scope))?.runtime.operationId).toBe("cancel-me");
  });

  test("session disposal cancels owned commands and invalidates its reviews", async () => {
    const f = await fixture({
      run: async (input) =>
        new Promise((resolve) =>
          input.signal.addEventListener(
            "abort",
            () => resolve({ exitCode: null, stdout: "", uncertain: true }),
            { once: true },
          ),
        ),
    });
    const review = await f.service.review(f.access, scope, "create", f.recipe.id);
    await f.service.execute(f.access, scope, review.reviewId, "dispose-me");
    await vi.waitFor(() => expect(f.run).toHaveBeenCalledTimes(1));
    await f.service.disposeSession(f.access.sessionId);
    expect((await f.service.list(f.access, scope)).runtime?.state).toBe("unknown");
  });
});

describe("scope-owned environment disposal", () => {
  test("aborts and awaits only the matching Session and workspace operation", async () => {
    type Input = Parameters<EnvironmentRunner["run"]>[0];
    const controls = new Map<string, { input: Input; finish(uncertain?: boolean): void }>();
    const f = await fixture({
      run: async (input) => {
        input.beforeSpawn();
        return new Promise((resolve) => {
          const finish = (uncertain = false) =>
            resolve({
              exitCode: uncertain ? null : 0,
              uncertain,
              stdout: uncertain
                ? ""
                : JSON.stringify({
                    schemaVersion: 1,
                    resourceId: input.context.runtimeId,
                    connection: {
                      type: "amble",
                      connectionId: "fixture-saved",
                      projectRoot: "/workspace",
                    },
                  }),
            });
          controls.set(input.context.scope.workspaceId, { input, finish });
          // Hold the first cleanup so disposal must await the runner, not merely send abort.
          input.signal.addEventListener(
            "abort",
            () => {
              if (input.context.scope.workspaceId !== scope.workspaceId) finish(true);
            },
            { once: true },
          );
        });
      },
    });
    const sibling = { ...scope, workspaceId: "workspace-b" };
    const other = { projectId: "project-b", workspaceId: "workspace-c" };
    const otherAccess = { ...f.access, sessionId: "session-b" };
    vi.spyOn(f.repository, "read").mockResolvedValue(
      JSON.stringify({ version: 1, recipes: [f.recipe] }),
    );
    vi.spyOn(f.repository, "executionDirectory").mockResolvedValue(f.dir);
    try {
      for (const [access, target] of [
        [f.access, scope],
        [f.access, sibling],
        [otherAccess, other],
      ] as const) {
        const review = await f.service.review(access, target, "create", f.recipe.id);
        await f.service.execute(access, target, review.reviewId, `create-${target.workspaceId}`);
      }
      await vi.waitFor(() => expect(controls.size).toBe(3));
      await f.service.disposeScope(otherAccess.sessionId, scope);
      await f.service.disposeScope(f.access.sessionId, other);
      expect([...controls.values()].some(({ input }) => input.signal.aborted)).toBe(false);
      let disposed = false;
      const disposal = f.service.disposeScope(f.access.sessionId, scope).then(() => {
        disposed = true;
        return undefined;
      });
      expect(controls.get(scope.workspaceId)!.input.signal.aborted).toBe(true);
      await Promise.resolve();
      expect(disposed).toBe(false);
      controls.get(scope.workspaceId)!.finish(true);
      await disposal;
      expect((await f.store.read(scope))?.runtime.state).toBe("unknown");
      for (const target of [sibling, other]) {
        expect(controls.get(target.workspaceId)!.input.signal.aborted).toBe(false);
        controls.get(target.workspaceId)!.finish();
      }
      await vi.waitFor(async () => {
        expect((await f.store.read(sibling))?.runtime.state).toBe("running");
        expect((await f.store.read(other))?.runtime.state).toBe("running");
      });
      expect(f.run).toHaveBeenCalledTimes(3);
    } finally {
      for (const control of controls.values()) control.finish(true);
    }
  });

  test("invalidates only the affected caller's reviews, preserving sibling and other-Session reviews", async () => {
    const f = await fixture({
      run: async (input) => {
        input.beforeSpawn();
        return {
          exitCode: 0,
          uncertain: false,
          stdout: JSON.stringify({
            schemaVersion: 1,
            resourceId: input.context.runtimeId,
            connection: { type: "amble", connectionId: "fixture-saved", projectRoot: "/workspace" },
          }),
        };
      },
    });
    const sibling = { ...scope, workspaceId: "workspace-b" };
    const writes: Array<{ workspaceId: string; state: string; phase: string; code?: string }> = [];
    const currentChecks = new Map<string, number>();
    const traceWrite = (entry: (typeof writes)[number]) => {
      if (writes.length < 16) writes.push(entry);
    };
    const write = f.store.write.bind(f.store);
    vi.spyOn(f.store, "write").mockImplementation(async (record, options) => {
      const target = { workspaceId: record.runtime.scope.workspaceId, state: record.runtime.state };
      traceWrite({ ...target, phase: "started" });
      try {
        await write(record, options);
        traceWrite({ ...target, phase: "committed" });
      } catch (error) {
        traceWrite({
          ...target,
          phase: "failed",
          code: error instanceof EnvironmentError ? error.code : "OTHER",
        });
        throw error;
      }
    });
    const observe = (sessionId: string): EnvironmentAccess => ({
      ...f.access,
      sessionId,
      assertCurrent(target: EnvironmentScope) {
        const key = `${sessionId}:${target.workspaceId}`;
        currentChecks.set(key, (currentChecks.get(key) ?? 0) + 1);
        f.access.assertCurrent(target);
      },
    });
    const ownerAccess = observe(f.access.sessionId);
    const otherAccess = observe("session-b");
    vi.spyOn(f.repository, "read").mockResolvedValue(
      JSON.stringify({ version: 1, recipes: [f.recipe] }),
    );
    vi.spyOn(f.repository, "executionDirectory").mockResolvedValue(f.dir);
    const revoked = await f.service.review(ownerAccess, scope, "create", f.recipe.id);
    const unaffected = await f.service.review(ownerAccess, sibling, "create", f.recipe.id);
    const otherSession = await f.service.review(otherAccess, scope, "create", f.recipe.id);
    await f.service.disposeScope(ownerAccess.sessionId, scope);
    await expect(
      f.service.execute(ownerAccess, scope, revoked.reviewId, "revoked-review"),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_REVIEW_EXPIRED" });
    await f.service.execute(ownerAccess, sibling, unaffected.reviewId, "sibling-review");
    await f.service.execute(otherAccess, scope, otherSession.reviewId, "other-session-review");
    const states = { sibling: "unread", otherSession: "unread" };
    try {
      await vi.waitFor(
        async () => {
          // Public reads participate in the same scope lock as terminal persistence.
          states.sibling = (await f.service.list(ownerAccess, sibling)).runtime?.state ?? "missing";
          states.otherSession =
            (await f.service.list(otherAccess, scope)).runtime?.state ?? "missing";
          expect(states.sibling).toBe("running");
          expect(states.otherSession).toBe("running");
        },
        { timeout: 14000, interval: 30 },
      );
    } catch (error) {
      // Test-only, bounded fixture identifiers/states/codes; never print runtime payloads or commands.
      console.error("ENVIRONMENT_REVIEW_ISOLATION_FIXTURE", {
        states,
        writes,
        currentChecks: Object.fromEntries(currentChecks),
        runner: f.run.mock.calls.map(([input]) => ({
          workspaceId: input.context.scope.workspaceId,
          action: input.context.action,
          aborted: input.signal.aborted,
        })),
      });
      throw error;
    }
    expect(f.run).toHaveBeenCalledTimes(2);
  });
});

describe("environment lifetime fences across awaited owner ports", () => {
  test("scope disposal during the first durable intent prevents old-cwd dispatch while other scopes continue", async () => {
    const f = await fixture(successfulLifecycleRunner);
    const sibling = { ...scope, workspaceId: "lifetime-sibling" };
    const other = { ...scope, workspaceId: "lifetime-other-session" };
    const otherAccess = { ...f.access, sessionId: "lifetime-session-b" };
    vi.spyOn(f.repository, "read").mockResolvedValue(
      JSON.stringify({ version: 1, recipes: [f.recipe] }),
    );
    vi.spyOn(f.repository, "executionDirectory").mockResolvedValue(f.dir);
    const reviewed = await f.service.review(f.access, scope, "create", f.recipe.id);
    const siblingReview = await f.service.review(f.access, sibling, "create", f.recipe.id);
    const otherReview = await f.service.review(otherAccess, other, "create", f.recipe.id);
    const entered = deferredGate();
    const release = deferredGate();
    const write = f.store.write.bind(f.store);
    let held = false;
    vi.spyOn(f.store, "write").mockImplementation(async (record, options) => {
      if (
        !held &&
        record.runtime.scope.workspaceId === scope.workspaceId &&
        record.runtime.state === "creating"
      ) {
        held = true;
        entered.release();
        await release.promise;
      }
      await write(record, options);
    });
    const pending = f.service.execute(f.access, scope, reviewed.reviewId, "lifetime-old-intent");
    try {
      await entered.promise;
      await f.service.disposeScope(otherAccess.sessionId, scope);
      await f.service.disposeScope(f.access.sessionId, scope);
      // Caller authority deliberately remains live, as when IDs are reused by a
      // new canonical workspace identity. Only the captured lifetime is retired.
      await f.access.authorize(scope);
      await f.service.execute(f.access, sibling, siblingReview.reviewId, "lifetime-sibling-intent");
      await f.service.execute(otherAccess, other, otherReview.reviewId, "lifetime-other-intent");
      await vi.waitFor(async () => {
        expect((await f.service.list(f.access, sibling)).runtime?.state).toBe("running");
        expect((await f.service.list(otherAccess, other)).runtime?.state).toBe("running");
      });
    } finally {
      release.release();
      await pending.catch(() => undefined);
    }
    const accepted = await pending;
    expect((await f.settled()).state).toBe("unknown");
    expect(f.run.mock.calls.map(([input]) => input.context.scope.workspaceId).sort()).toEqual(
      [sibling.workspaceId, other.workspaceId].sort(),
    );
    const saved = await f.store.read(scope);
    expect(saved?.runtime).toMatchObject({
      runtimeId: accepted.runtimeId,
      operationId: "lifetime-old-intent",
      diagnostic: "ENVIRONMENT_UNKNOWN",
    });
    expect(saved?.operations).toContainEqual({
      id: "lifetime-old-intent",
      reviewId: reviewed.reviewId,
    });
    await expect(f.service.connect(f.access, scope)).rejects.toMatchObject({
      code: "ENVIRONMENT_CONFLICT",
    });
  });

  const validatorCases = (["create", "resume", "reconcile"] as const).flatMap((action) =>
    (["cancel", "scope", "host"] as const).map((disposal) => ({ action, disposal })),
  );
  test.each(validatorCases)(
    "$action held in connection validation cannot publish success after $disposal",
    async ({ action, disposal }) => {
      const f = await fixture(successfulLifecycleRunner);
      if (action !== "create") {
        await f.perform("create", "lifetime-prepare-create");
        expect((await f.settled()).state).toBe("running");
      }
      if (action === "resume") {
        await f.perform("suspend", "lifetime-prepare-suspend");
        expect((await f.settled()).state).toBe("suspended");
      }
      f.run.mockClear();
      f.connections.validate.mockClear();
      const entered = deferredGate();
      const release = deferredGate();
      f.connections.validate.mockImplementationOnce(async () => {
        entered.release();
        await release.promise;
        return undefined;
      });
      const operationId = `lifetime-${action}-${disposal}`;
      const accepted = await f.perform(action, operationId);
      let stopping: Promise<unknown> | undefined;
      try {
        await entered.promise;
        if (disposal === "cancel") stopping = f.service.cancel(f.access, scope, operationId);
        else if (disposal === "scope") stopping = f.service.disposeScope(f.access.sessionId, scope);
        else stopping = f.service.dispose();
        // cancel authorizes asynchronously; scope/host disposal abort synchronously.
        await vi.waitFor(() => expect(f.run.mock.calls[0][0].signal.aborted).toBe(true));
      } finally {
        release.release();
      }
      await stopping;
      const saved = await f.store.read(scope);
      expect(saved?.runtime).toMatchObject({
        runtimeId: accepted.runtimeId,
        operationId,
        state: "unknown",
        diagnostic: "ENVIRONMENT_UNKNOWN",
      });
      expect(saved?.result).toMatchObject({
        resourceId: "lifetime-fixture-resource",
        connection: { connectionId: "lifetime-fixture-saved", projectRoot: "/workspace" },
      });
      expect(f.run).toHaveBeenCalledTimes(1);
      const code = disposal === "host" ? "ENVIRONMENT_DISPOSED" : "ENVIRONMENT_CONFLICT";
      await expect(f.service.connect(f.access, scope)).rejects.toMatchObject({ code });
      expect(f.connections.validate).toHaveBeenCalledTimes(1);
    },
  );

  test("scope disposal while terminal persistence is queued writes Unknown before any connection handoff", async () => {
    const f = await fixture(successfulLifecycleRunner);
    const validationEntered = deferredGate();
    const validationRelease = deferredGate();
    const lockEntered = deferredGate();
    const lockRelease = deferredGate();
    const writes: string[] = [];
    const write = f.store.write.bind(f.store);
    vi.spyOn(f.store, "write").mockImplementation(async (record, options) => {
      writes.push(record.runtime.state);
      await write(record, options);
    });
    let validationReleased = false;
    let completionChecks = 0;
    const assertCurrent = f.access.assertCurrent;
    vi.spyOn(f.access, "assertCurrent").mockImplementation((target) => {
      assertCurrent(target);
      if (validationReleased) completionChecks += 1;
    });
    f.connections.validate.mockImplementationOnce(async () => {
      validationEntered.release();
      await validationRelease.promise;
      return undefined;
    });
    await f.perform("create", "lifetime-queued-terminal");
    let listing: ReturnType<typeof f.service.list> | undefined;
    let stopping: Promise<void> | undefined;
    try {
      await validationEntered.promise;
      vi.spyOn(f.repository, "read").mockImplementationOnce(async () => {
        lockEntered.release();
        await lockRelease.promise;
        return JSON.stringify({ version: 1, recipes: [f.recipe] });
      });
      listing = f.service.list(f.access, scope);
      await lockEntered.promise;
      validationReleased = true;
      validationRelease.release();
      // One current check follows the validator, the second follows applyResult.
      // The public list still owns the scope lock, so terminal commit is queued.
      await vi.waitFor(() => expect(completionChecks).toBeGreaterThanOrEqual(2));
      stopping = f.service.disposeScope(f.access.sessionId, scope);
    } finally {
      validationRelease.release();
      lockRelease.release();
    }
    await listing;
    await stopping;
    expect(writes).toEqual(["creating", "unknown"]);
    expect((await f.store.read(scope))?.runtime.state).toBe("unknown");
    await expect(f.service.connect(f.access, scope)).rejects.toMatchObject({
      code: "ENVIRONMENT_CONFLICT",
    });
  });

  test("scope disposal after actual success temp staging denies Running rename and settles owned Unknown", async () => {
    const f = await fixture(successfulLifecycleRunner);
    const entered = deferredGate();
    const release = deferredGate();
    const directory = join(f.dir, "private-runtime");
    const probePath = join(f.dir, "sync-probe.tmp");
    const probe = await fs.open(probePath, "wx", 0o600);
    const prototype: Pick<FileHandle, "sync"> = Object.getPrototypeOf(probe);
    const sync = prototype.sync;
    await probe.close();
    await fs.rm(probePath);
    const write = f.store.write.bind(f.store);
    const committedStates: string[] = [];
    vi.spyOn(f.store, "write").mockImplementation(async (record, options) => {
      await write(record, options);
      committedStates.push(record.runtime.state);
    });
    let held = false;
    vi.spyOn(prototype, "sync").mockImplementation(async function (this: FileHandle) {
      await sync.call(this);
      const temporary = (await fs.readdir(directory)).find(isTemporaryRuntimeFile);
      if (!held && temporary) {
        const staged = JSON.parse(await fs.readFile(join(directory, temporary), "utf8"));
        if (staged.runtime.state === "running") {
          held = true;
          entered.release();
          await release.promise;
        }
      }
    });
    const accepted = await f.perform("create", "lifetime-held-terminal");
    let stopping: Promise<void> | undefined;
    let denied: Promise<void> | undefined;
    try {
      await entered.promise;
      expect((await f.store.read(scope))?.runtime.state).toBe("creating");
      stopping = f.service.disposeScope(f.access.sessionId, scope);
      denied = expect(f.service.connect(f.access, scope)).rejects.toMatchObject({
        code: "ENVIRONMENT_CONFLICT",
      });
    } finally {
      release.release();
    }
    await stopping;
    await denied;
    const saved = await f.store.read(scope);
    expect(saved?.runtime).toMatchObject({
      runtimeId: accepted.runtimeId,
      state: "unknown",
      diagnostic: "ENVIRONMENT_UNKNOWN",
    });
    expect(saved?.result?.resourceId).toBe("lifetime-fixture-resource");
    expect(committedStates).toEqual(["creating", "unknown"]);
    expect((await fs.readdir(directory)).filter((file) => file.endsWith(".tmp"))).toEqual([]);
  });

  test.each(["runtime", "operation", "revision"] as const)(
    "a retired result never overwrites a newer persisted %s identity",
    async (changed) => {
      const f = await fixture(successfulLifecycleRunner);
      const entered = deferredGate();
      const release = deferredGate();
      f.connections.validate.mockImplementationOnce(async () => {
        entered.release();
        await release.promise;
        return undefined;
      });
      await f.perform("create", `lifetime-replaced-${changed}`);
      let replacement: Awaited<ReturnType<typeof f.store.read>> = null;
      let stopping: Promise<void> | undefined;
      try {
        await entered.promise;
        const previous = await f.store.read(scope);
        if (!previous) throw new Error("Expected durable fixture intent");
        replacement = structuredClone(previous);
        if (changed === "runtime") replacement.runtime.runtimeId = "newer-runtime";
        else if (changed === "operation") {
          replacement.runtime.operationId = "newer-operation";
          replacement.operations.push({ id: "newer-operation", reviewId: "newer-review" });
        } else replacement.runtime.revision += 1;
        await f.store.write(replacement);
        stopping = f.service.disposeScope(f.access.sessionId, scope);
      } finally {
        release.release();
      }
      await stopping;
      expect(await f.store.read(scope)).toEqual(replacement);
    },
  );
});
