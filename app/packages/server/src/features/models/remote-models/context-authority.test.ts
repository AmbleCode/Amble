import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";

import { createRemoteContextAuthority } from "./context-authority.js";
import type { RemoteContextIdentity } from "./context-store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
test("native execution admits only local or current device Owners", async () => {
  let permissions = ["daemon.manage"];
  const authority = createRemoteContextAuthority({
    getAgent: async () => null,
    getWorkspace: async () => null,
    getProject: async () => null,
    requirePrincipal: () => ({ permissions }),
  });
  const identity: RemoteContextIdentity = {
    agentId: "agent",
    workspaceId: "workspace",
    cwd: "/project",
    provider: "remote-opencode",
    owner: null,
  };
  await authority.authorizeNativeOwner!(identity);
  identity.owner = { kind: "device", principalId: "owner" };
  await authority.authorizeNativeOwner!(identity);
  permissions = ["workspace.write"];
  await expect(authority.authorizeNativeOwner!(identity)).rejects.toThrow(
    "REMOTE_CONTEXT_UNAVAILABLE",
  );
  identity.owner = { kind: "daemon", daemonId: "daemon", executionId: "execution" };
  await expect(authority.authorizeNativeOwner!(identity)).rejects.toThrow(
    "REMOTE_CONTEXT_UNAVAILABLE",
  );
});
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

test("rechecks current execution workspace and host record, while archived history stays read-only", async () => {
  const root = await createTempDir("amble-remote-authority-", { cleanup: "manual" });
  roots.push(root);
  const projectCwd = join(root, "project");
  await mkdir(projectCwd);
  const identity: RemoteContextIdentity = {
    agentId: "agent-1",
    provider: "remote-1234567890abcdef12345678",
    cwd: projectCwd,
    workspaceId: "workspace-1",
    owner: { kind: "device", principalId: "principal-1" },
  };
  let archived = false;
  let recordOwner = identity.owner;
  const authority = createRemoteContextAuthority({
    getAgent: async () =>
      ({
        id: identity.agentId,
        provider: identity.provider,
        cwd: identity.cwd,
        workspaceId: identity.workspaceId,
        owner: recordOwner,
      }) as never,
    getWorkspace: async () => ({
      cwd: projectCwd,
      projectId: "project-1",
      archivedAt: archived ? "now" : null,
    }),
    getProject: async () => ({ archivedAt: null }),
  });
  await authority.authorize(identity, true);
  archived = true;
  await expect(authority.authorize(identity, true)).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
  await authority.authorize(identity, true, "history");
  recordOwner = { kind: "device", principalId: "other" };
  await expect(authority.authorize(identity, true, "history")).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
});

test("rejects a realpath escape even when the stored directory is lexically beneath the workspace", async () => {
  const root = await createTempDir("amble-remote-authority-", { cleanup: "manual" });
  roots.push(root);
  const projectCwd = join(root, "project");
  const outside = join(root, "outside");
  await mkdir(projectCwd);
  await mkdir(outside);
  const identity: RemoteContextIdentity = {
    agentId: "agent-2",
    provider: "remote-1234567890abcdef12345678",
    cwd: outside,
    workspaceId: "workspace-1",
    owner: null,
  };
  const authority = createRemoteContextAuthority({
    getAgent: async () => null,
    getWorkspace: async () => ({ cwd: projectCwd, projectId: "project-1" }),
    getProject: async () => ({}),
  });
  await expect(authority.authorize(identity, false)).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
});
