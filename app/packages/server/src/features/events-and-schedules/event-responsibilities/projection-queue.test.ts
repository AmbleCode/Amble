// Held: tests the Developer-role output budget (Session.authorizeDeveloperMessage); there is no Developer role.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { Session } from "../../../server/session.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { createEventResponsibilitySessionHandler } from "./session-handler.js";

const cleanup: Array<() => void> = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});
async function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "amble-event-queue-"));
  const projects = new FileBackedProjectRegistry(
    join(directory, "projects.json"),
    createTestLogger(),
  );
  const workspaces = new FileBackedWorkspaceRegistry(
    join(directory, "workspaces.json"),
    createTestLogger(),
  );
  await projects.initialize();
  await workspaces.initialize();
  await projects.upsert(
    createPersistedProjectRecord({
      projectId: "registered-project",
      rootPath: directory,
      kind: "non_git",
      displayName: "Queue fixture",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
  );
  await workspaces.upsert(
    createPersistedWorkspaceRecord({
      workspaceId: "registered-workspace",
      projectId: "registered-project",
      cwd: directory,
      kind: "directory",
      displayName: "Queue fixture",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
  );
  const scope = {
    projectId: "registered-project",
    workspaceId: "registered-workspace",
    scriptName: "configured",
  };
  const source = new WorkspaceScriptRuntimeStore();
  let granted = true;
  const messages: SessionOutboundMessage[] = [];
  const handler = createEventResponsibilitySessionHandler({
    actor: { id: "authenticated-queue-fixture", role: "developer" },
    source,
    projects,
    workspaces,
    currentGrant: (requested) => granted && requested.projectId === scope.projectId,
    configuredSource: async (_workspace, scriptName) => scriptName === scope.scriptName,
    subscribeAuthority: () => () => undefined,
    subscribeSourceConfiguration: () => () => undefined,
    persistenceForScope: () => ({ load: () => null, save: () => undefined }),
    emit: (message) => messages.push(message),
    disposeConfiguration: () => undefined,
  });
  cleanup.push(() => {
    handler.dispose();
    source.dispose();
    rmSync(directory, { recursive: true, force: true });
  });
  const request = {
    type: "workspace.event.responsibility.snapshot.request" as const,
    requestId: "first",
    scope,
  };
  await handler.handle(request);
  const reply = messages[0];
  expect(reply.type).toBe("workspace.event.responsibility.snapshot.response");
  const projection = vi.spyOn(handler, "authorizeProjection");
  const session = Object.create(Session.prototype);
  Object.assign(session, {
    developerPolicy: { resources: { active: true }, filter: vi.fn() },
    eventResponsibilitySession: handler,
    developerQueuedBytes: 0,
    developerOutbound: Promise.resolve(),
    isCleanedUp: false,
    sessionLogger: { warn: vi.fn(), error: vi.fn() },
    failDeveloperPolicy: vi.fn(),
  });
  return {
    session,
    handler,
    request,
    reply,
    projection,
    revoke: () => {
      granted = false;
    },
  };
}

test.skip("event replies and errors are suppressed before projection when the existing developer budget is full", async () => {
  const f = await fixture();
  f.session.developerQueuedBytes = 1024 * 1024;
  for (const message of [
    f.reply,
    {
      type: "rpc_error" as const,
      payload: {
        requestId: f.request.requestId,
        requestType: f.request.type,
        code: "event_responsibility_denied",
        error: "event_responsibility_denied",
      },
    },
  ]) {
    expect(await f.session.authorizeDeveloperMessage(message, {}, f.request)).toBeNull();
  }
  expect(f.projection).not.toHaveBeenCalled();
  expect(f.session.failDeveloperPolicy).toHaveBeenCalledTimes(2);
  expect(f.session.developerQueuedBytes).toBe(1024 * 1024);
});

test.skip("event projection waits for prior developer output, accounts bytes, and rechecks live scope authority", async () => {
  const f = await fixture();
  let release: () => void = () => undefined;
  f.session.developerOutbound = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = f.session.authorizeDeveloperMessage(f.reply, {}, f.request);
  const secondRequest = { ...f.request, requestId: "second" };
  if (f.reply.type !== "workspace.event.responsibility.snapshot.response")
    throw new Error("Missing actual snapshot");
  const secondReply = { ...f.reply, payload: { ...f.reply.payload, requestId: "second" } };
  const second = f.session.authorizeDeveloperMessage(secondReply, {}, secondRequest);
  await Promise.resolve();
  expect(f.projection).not.toHaveBeenCalled();
  expect(f.session.developerQueuedBytes).toBe(
    Buffer.byteLength(JSON.stringify(f.reply)) + Buffer.byteLength(JSON.stringify(secondReply)),
  );
  release();
  expect(await first).toEqual(f.reply);
  expect(await second).toEqual(secondReply);
  expect(
    f.projection.mock.calls.map((call) => ("requestId" in call[1] ? call[1].requestId : null)),
  ).toEqual(["first", "second"]);
  expect(f.session.developerQueuedBytes).toBe(0);
  expect(f.session.developerPolicy.filter).not.toHaveBeenCalled();
  const foreignRequest = {
    ...f.request,
    scope: { ...f.request.scope, workspaceId: "different-workspace" },
  };
  expect(await f.session.authorizeDeveloperMessage(f.reply, {}, foreignRequest)).toBeNull();
  let releaseRevoked: () => void = () => undefined;
  f.session.developerOutbound = new Promise<void>((resolve) => {
    releaseRevoked = resolve;
  });
  const revoked = f.session.authorizeDeveloperMessage(f.reply, {}, f.request);
  f.revoke();
  releaseRevoked();
  expect(await revoked).toBeNull();
  expect(f.session.developerQueuedBytes).toBe(0);
});

test.skip("event projection retains final active-policy/cleanup checks and releases bytes after rejection", async () => {
  const f = await fixture();
  f.projection.mockImplementationOnce(async (message) => {
    f.session.developerPolicy.resources.active = false;
    return message;
  });
  expect(await f.session.authorizeDeveloperMessage(f.reply, {}, f.request)).toBeNull();
  expect(f.session.developerQueuedBytes).toBe(0);
  f.session.developerPolicy.resources.active = true;
  f.projection.mockImplementationOnce(async (message) => {
    f.session.isCleanedUp = true;
    return message;
  });
  expect(await f.session.authorizeDeveloperMessage(f.reply, {}, f.request)).toBeNull();
  expect(f.session.developerQueuedBytes).toBe(0);
  f.session.isCleanedUp = false;
  f.projection.mockRejectedValueOnce(new Error("projection failed"));
  expect(await f.session.authorizeDeveloperMessage(f.reply, {}, f.request)).toBeNull();
  expect(f.session.failDeveloperPolicy).toHaveBeenCalledTimes(1);
  expect(f.session.developerQueuedBytes).toBe(0);
});
