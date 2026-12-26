import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, afterEach, expect, test } from "vitest";
import { ManagerStore, managerDigest } from "./index.js";
import { fixtureTime } from "./test-fixtures.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let directory: string;
let store: ManagerStore;
const context = {
  hostId: "host",
  projectId: "project",
  workspaceId: "workspace",
  name: "Finance",
  revision: 0,
  description: "Annual evidence",
  sources: [
    {
      id: "annual",
      kind: "local" as const,
      hostId: "host",
      projectId: "project",
      workspaceId: "workspace",
      path: "annual.csv",
      format: "csv",
      title: "Annual",
      selectionRevision: 999,
    },
  ],
};
function bind(principalKey = "owner", agentId = "project-anchor", host = false) {
  const scope = host
    ? { kind: "host" as const }
    : { kind: "project" as const, projectId: "project", workspaceId: "workspace", agentId };
  const reserved = store.beginResolution(store.reserveResolution(scope, principalKey).record);
  return store.bindResolution(reserved, { agentId, workspaceId: host ? "chats" : "workspace" });
}
beforeEach(async () => {
  directory = await createTempDir("amble-manager-context-", { cleanup: "manual" });
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "host", () => fixtureTime);
});

test("native metadata discovery of an unconfigured placement allocates no Manager or task", () => {
  expect(store.getExistingProjectContext(context, "owner")).toBeNull();
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const database = new DatabaseSync(path.join(directory, "manager.sqlite"), { readOnly: true });
  try {
    expect(
      database
        .prepare(
          "SELECT count(*) AS n FROM manager_records WHERE kind IN ('manager','task','context')",
        )
        .get().n,
    ).toBe(0);
    expect(database.prepare("SELECT count(*) AS n FROM manager_resolutions").get().n).toBe(0);
  } finally {
    database.close();
  }
});

test("native metadata getter reads the existing canonical selection without host Manager allocation or realm inheritance", () => {
  const project = bind();
  const saved = store.contexts.save({
    managerId: project.id,
    principalKey: "owner",
    requestId: "selected",
    context,
    expectedRevision: 0,
  });
  const revision = store.requireManager(project.id, "owner").revision;
  expect(store.getExistingProjectContext(context, "owner")).toEqual(saved);
  expect(store.getExistingProjectContext(context, "device:developer")).toBeNull();
  expect(
    store.getExistingProjectContext({ ...context, workspaceId: "another-workspace" }, "owner"),
  ).toBeNull();
  expect(store.requireManager(project.id, "owner").revision).toBe(revision);
  expect(store.findManagerForAgent("host-anchor", "owner")).toBeNull();
});
afterEach(async () => {
  store.close();
  if (
    path.dirname(directory) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("amble-manager-context-")
  )
    throw new Error("Invalid temporary target");
  await removeTempDir(directory);
});

test("project selections and description are shared with host Manager; host CAS edits and removal propagate back without changing tasks", () => {
  const project = bind();
  const host = bind("owner", "host-anchor", true);
  const saved = store.contexts.save({
    managerId: project.id,
    principalKey: "owner",
    requestId: "project-selection",
    context,
    expectedRevision: 0,
  });
  expect(store.listProjectContexts(host.id, "owner")).toEqual([saved]);
  const taskRevision = store.requireManager(project.id, "owner").revision;
  const changed = store.contexts.save({
    managerId: host.id,
    principalKey: "owner",
    requestId: "host-edit",
    context: { ...saved, description: "Updated evidence", sources: [] },
    expectedRevision: 1,
  });
  expect(store.getProjectContext(project.id, context, "owner")).toEqual(changed);
  expect(store.requireManager(project.id, "owner").revision).toBe(taskRevision);
  expect(() =>
    store.contexts.save({
      managerId: project.id,
      principalKey: "owner",
      requestId: "stale",
      context,
      expectedRevision: 1,
    }),
  ).toThrow("MANAGER_REVISION_CONFLICT");
  const reselected = store.contexts.save({
    managerId: project.id,
    principalKey: "owner",
    requestId: "reselect",
    context,
    expectedRevision: 2,
  });
  expect(reselected.sources[0].selectionRevision).toBe(1);
});

test("Developer project context never inherits the Owner realm's sources or description", () => {
  const owner = bind();
  const developer = bind("device:developer", "developer-anchor");
  store.contexts.save({
    managerId: owner.id,
    principalKey: "owner",
    requestId: "owner-selection",
    context,
    expectedRevision: 0,
  });
  expect(store.listProjectContexts(developer.id, "device:developer")).toEqual([]);
  const saved = store.contexts.save({
    managerId: developer.id,
    principalKey: "device:developer",
    requestId: "developer-selection",
    context: { ...context, description: "Developer evidence", sources: [] },
    expectedRevision: 0,
  });
  expect(store.getProjectContext(owner.id, context, "owner")?.description).toBe("Annual evidence");
  expect(store.getProjectContext(developer.id, context, "device:developer")).toEqual(saved);
  expect(() => store.listProjectContexts(owner.id, "device:developer")).toThrow(
    "MANAGER_ACCESS_DENIED",
  );
});

test("legacy Manager-key selection migrates without union and retains removed-source history", () => {
  const project = bind();
  const host = bind("owner", "host-anchor", true);
  const saved = store.contexts.save({
    managerId: project.id,
    principalKey: "owner",
    requestId: "selection",
    context,
    expectedRevision: 0,
  });
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const raw = new DatabaseSync(path.join(directory, "manager.sqlite"));
  const place = managerDigest([context.hostId, context.projectId, context.workspaceId]);
  const current = managerDigest(["owner", place]);
  const legacy = managerDigest([project.id, "owner", place]);
  raw.prepare("UPDATE manager_records SET id=? WHERE kind='context' AND id=?").run(legacy, current);
  raw
    .prepare("UPDATE manager_records SET id=? WHERE kind='context-source' AND id=?")
    .run(managerDigest([legacy, "annual"]), managerDigest([current, "annual"]));
  raw.close();
  expect(store.listProjectContexts(host.id, "owner")).toEqual([saved]);
  store.contexts.save({
    managerId: host.id,
    principalKey: "owner",
    requestId: "remove",
    context: { ...saved, sources: [] },
    expectedRevision: 1,
  });
  const reselected = store.contexts.save({
    managerId: project.id,
    principalKey: "owner",
    requestId: "restore",
    context,
    expectedRevision: 2,
  });
  expect(reselected.sources[0].selectionRevision).toBe(1);
});

test("ambiguous legacy selections remain unavailable and preserve both records", () => {
  const project = bind();
  const host = bind("owner", "host-anchor", true);
  const saved = store.contexts.save({
    managerId: project.id,
    principalKey: "owner",
    requestId: "selection",
    context,
    expectedRevision: 0,
  });
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const raw = new DatabaseSync(path.join(directory, "manager.sqlite"));
  const place = managerDigest([context.hostId, context.projectId, context.workspaceId]);
  raw.prepare("INSERT INTO manager_records(kind,id,body) VALUES('context',?,?)").run(
    managerDigest([host.id, "owner", place]),
    JSON.stringify({
      version: 1,
      principalKey: "owner",
      context: { ...saved, description: "Different chosen context", sources: [] },
    }),
  );
  expect(() => store.listProjectContexts(host.id, "owner")).toThrow("MANAGER_REVISION_CONFLICT");
  expect(raw.prepare("SELECT id FROM manager_records WHERE kind='context'").all()).toHaveLength(2);
  raw.close();
});
