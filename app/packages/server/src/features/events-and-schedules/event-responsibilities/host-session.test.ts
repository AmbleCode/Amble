import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import {
  EventResponsibilityHostSession,
  createResponsibilityPersistence,
  type EventResponsibilityHostSessionOptions,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});
async function fixture() {
  const directory = createTempDirSync("amble-event-session-", { cleanup: "manual" });
  mkdirSync(join(directory, "project"));
  const projects = new FileBackedProjectRegistry(
    join(directory, "projects.json"),
    createTestLogger(),
  );
  const workspaces = new FileBackedWorkspaceRegistry(
    join(directory, "workspaces.json"),
    createTestLogger(),
  );
  await Promise.all([projects.initialize(), workspaces.initialize()]);
  await projects.upsert(
    createPersistedProjectRecord({
      projectId: "registered-project",
      rootPath: join(directory, "project"),
      kind: "non_git",
      displayName: "Registered directory",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
  );
  await workspaces.upsert(
    createPersistedWorkspaceRecord({
      workspaceId: "registered-workspace",
      projectId: "registered-project",
      cwd: join(directory, "project"),
      kind: "directory",
      displayName: "Local workspace",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
  );
  const scope = {
    projectId: "registered-project",
    workspaceId: "registered-workspace",
    scriptName: "tests",
  };
  const source = new WorkspaceScriptRuntimeStore();
  const authority = new Set<() => void>();
  const configuration = new Set<() => void>();
  let granted = true;
  const persistence = createResponsibilityPersistence(
    join(directory, "private-responsibility.json"),
  );
  const options: EventResponsibilityHostSessionOptions = {
    actor: { id: "authenticated-fixture-device", role: "developer" },
    projects,
    workspaces,
    source,
    currentGrant: (target) => granted && target.projectId === scope.projectId,
    subscribeAuthority: (listener) => {
      authority.add(listener);
      return () => {
        authority.delete(listener);
      };
    },
    subscribeSourceConfiguration: (listener) => {
      configuration.add(listener);
      return () => {
        configuration.delete(listener);
      };
    },
    configuredSource: async (_workspace, scriptName) => scriptName === scope.scriptName,
    persistenceForScope: vi.fn(() => persistence),
  };
  const session = new EventResponsibilityHostSession(options);
  const fail = (terminalId: string) => {
    source.set({
      workspaceId: scope.workspaceId,
      scriptName: scope.scriptName,
      type: "script",
      terminalId,
      lifecycle: "running",
      exitCode: null,
    });
    source.set({
      workspaceId: scope.workspaceId,
      scriptName: scope.scriptName,
      type: "script",
      terminalId,
      lifecycle: "stopped",
      exitCode: 1,
    });
  };
  cleanups.push(() => {
    session.dispose();
    source.dispose();
    removeTempDirSync(directory);
  });
  return {
    session,
    options,
    projects,
    workspaces,
    source,
    scope,
    fail,
    authority,
    configuration,
    revoke: () => {
      granted = false;
      authority.forEach((listener) => listener());
    },
  };
}
it("actual registered directory and source are connected-session owned, opt-in and deduplicated", async () => {
  const f = await fixture();
  await Promise.all(Array.from({ length: 6 }, () => f.session.snapshot(f.scope)));
  expect(f.options.persistenceForScope).toHaveBeenCalledTimes(1);
  f.fail("before-opt-in");
  expect((await f.session.snapshot(f.scope)).proposals).toEqual([]);
  await f.session.setEnabled(f.scope, true);
  f.fail("real-execution");
  const snapshot = await f.session.snapshot(f.scope);
  expect(snapshot.monitoring).toBe("connected_session");
  expect(snapshot.proposals).toHaveLength(1);
  expect(snapshot.proposals[0].executionId).toBe(f.source.get(f.scope)?.executionId);
  const claims = await Promise.allSettled([
    f.session.claim(f.scope, snapshot.proposals[0].id),
    f.session.claim(f.scope, snapshot.proposals[0].id),
  ]);
  expect(claims.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect((await f.session.snapshot(f.scope)).proposals[0].state).toBe("handed_off");
});
it("denies app-only and unregistered/foreign project before projection", async () => {
  const f = await fixture();
  expect(
    () =>
      new EventResponsibilityHostSession({
        ...f.options,
        actor: { id: "viewer-fixture", role: "app_only" },
      }),
  ).toThrow("denied");
  await expect(f.session.snapshot({ ...f.scope, projectId: "foreign" })).rejects.toThrow("denied");
  await expect(f.session.snapshot({ ...f.scope, workspaceId: "missing" })).rejects.toThrow(
    "denied",
  );
});
it("live revocation disposes capture and denies reads/claims", async () => {
  const f = await fixture();
  await f.session.setEnabled(f.scope, true);
  f.fail("first");
  const id = (await f.session.snapshot(f.scope)).proposals[0].id;
  f.revoke();
  f.fail("after-revoke");
  await expect(f.session.snapshot(f.scope)).rejects.toThrow("denied");
  await expect(f.session.claim(f.scope, id)).rejects.toThrow("denied");
  f.session.dispose();
  expect(f.authority.size).toBe(0);
  expect(f.configuration.size).toBe(0);
});
it("registered project removal immediately invalidates capture", async () => {
  const f = await fixture();
  await f.session.setEnabled(f.scope, true);
  await f.projects.remove(f.scope.projectId);
  f.fail("removed-project");
  await expect(f.session.snapshot(f.scope)).rejects.toThrow("denied");
});
it("configuration and registry changes fence async eligibility races", async () => {
  const f = await fixture();
  f.session.dispose();
  let release: (configured: boolean) => void = () => undefined;
  let started = false;
  const session = new EventResponsibilityHostSession({
    ...f.options,
    configuredSource: () =>
      new Promise((resolve) => {
        started = true;
        release = resolve;
      }),
  });
  cleanups.push(() => session.dispose());
  const pending = session.snapshot(f.scope);
  await vi.waitFor(() => expect(started).toBe(true));
  f.configuration.forEach((listener) => listener());
  release(true);
  await expect(pending).rejects.toThrow("denied");
});
it("unsupported actual producer and untrusted workspace stay explicitly unavailable", async () => {
  const f = await fixture();
  const missing = new EventResponsibilityHostSession({ ...f.options, source: null });
  cleanups.push(() => missing.dispose());
  await expect(missing.snapshot(f.scope)).rejects.toThrow("unavailable");
  await expect(f.session.snapshot({ ...f.scope, scriptName: "not-configured" })).rejects.toThrow(
    "unavailable",
  );
  await f.workspaces.update(f.scope.workspaceId, (workspace) => ({
    ...workspace,
    untrustedSource: {
      kind: "change_request",
      forge: "github",
      number: 1,
      headRepository: "untrusted-fixture",
    },
  }));
  await expect(f.session.snapshot(f.scope)).rejects.toThrow("unavailable");
});
it("disconnect stops capture, restart retains identities without replaying disconnected runs", async () => {
  const f = await fixture();
  await f.session.setEnabled(f.scope, true);
  f.fail("observed");
  const original = (await f.session.snapshot(f.scope)).proposals[0];
  f.session.dispose();
  f.fail("disconnected");
  const resumed = new EventResponsibilityHostSession(f.options);
  cleanups.push(() => resumed.dispose());
  expect((await resumed.snapshot(f.scope)).proposals.map((item) => item.id)).toEqual([original.id]);
  f.fail("reconnected");
  expect((await resumed.snapshot(f.scope)).proposals).toHaveLength(2);
});
