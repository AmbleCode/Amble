import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ManagerStore, ManagerError, managerDigest, type ManagerAuthority } from "./index.js";
import { proposal, task, fixtureTime } from "./test-fixtures.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let directory: string;
let store: ManagerStore;
let revoked: boolean;
const principal = {
  principalKey: "owner",
  principalId: "approver-B",
  authorityKey: "grant-B",
  durable: true as const,
};
const authority = (requestId = "plan"): ManagerAuthority => ({
  requestId,
  principalKey: "owner",
  origin: "user",
  durablePrincipal: principal,
  assertCurrent: () => {
    if (revoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
  },
  recheck: async () => {},
  assertScope: () => {},
});
function manager() {
  const reserved = store.reserveResolution({ kind: "host" }, "owner");
  return store.bindResolution(store.beginResolution(reserved.record), {
    agentId: "anchor",
    workspaceId: "chats",
  });
}
function edit() {
  const { revision: _revision, digest: _digest, ...draft } = proposal();
  const output = {
    hostId: "host",
    projectId: "future-project",
    workspaceId: "future-workspace",
    path: draft.output.path,
  };
  return {
    ...draft,
    projects: [
      ...draft.projects,
      {
        hostId: output.hostId,
        projectId: output.projectId,
        workspaceId: output.workspaceId,
        name: "Reports",
        hostName: "Computer",
      },
    ],
    output,
    steps: draft.steps.map((step) =>
      Object.assign({}, step, {
        projectId: output.projectId,
        workspaceId: output.workspaceId,
      }),
    ),
    newProject: { name: "Reports", purpose: "Approved result project" },
  };
}
function associate(managerId: string, reservationId: string) {
  const draft = edit();
  const approved = { ...draft, revision: 0, digest: managerDigest({ ...draft, revision: 0 }) };
  const value = {
    ...task(managerId),
    proposal: approved,
    state: "queued" as const,
    approved: {
      proposalRevision: 0,
      proposalDigest: approved.digest,
      approvedAt: fixtureTime,
      requestId: "human-goahead",
    },
  };
  store.mutateTask(
    { managerId, principalKey: "owner", requestId: "associate" },
    { taskId: value.id },
    () => ({
      version: 1,
      principalKey: "owner",
      task: value,
      projectReservationId: reservationId,
      approvedEnvelope: approved,
      durablePrincipal: principal,
      authorityKey: principal.authorityKey,
    }),
  );
  return store.getTask(value.id, "owner")!;
}
beforeEach(async () => {
  directory = await createTempDir("amble-manager-project-", { cleanup: "manual" });
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "host");
  revoked = false;
});
afterEach(async () => {
  store.close();
  if (
    path.dirname(directory) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("amble-manager-project-")
  )
    throw new Error("Invalid cleanup target");
  await removeTempDir(directory);
});
test("future IDs and approval issuer survive reopen; exactly one creation CAS wins", () => {
  const identity = manager();
  const planned = store.projects.reserve(
    identity,
    edit(),
    { proposal: edit(), reservationId: "native-owner-plan" },
    authority(),
  );
  expect(store.projects.find(identity.id, "owner", "plan")).toEqual(planned);
  const associated = associate(identity.id, planned.id);
  const creation = store.projects.reserveCreation(associated);
  store.close();
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "host");
  expect(store.projects.getCreation(creation.id)?.principal).toEqual(principal);
  expect(store.projects.begin(creation.id, authority().assertCurrent)).toBe(true);
  expect(store.projects.begin(creation.id, authority().assertCurrent)).toBe(false);
  expect(store.projects.getCreation(creation.id)?.state).toBe("creating");
  store.projects.finish(creation.id, "uncertain");
  expect(store.projects.begin(creation.id, authority().assertCurrent)).toBe(false);
  store.projects.finish(creation.id, "created", authority().assertCurrent);
  store.projects.finish(creation.id, "uncertain");
  expect(store.projects.getCreation(creation.id)?.state).toBe("created");
});
test("planning replay cannot retarget IDs or reuse the request for a different draft", () => {
  const identity = manager();
  const plan = { proposal: edit(), reservationId: "native-owner-plan" };
  const saved = store.projects.reserve(identity, edit(), plan, authority());
  expect(store.projects.reserve(identity, edit(), plan, authority())).toEqual(saved);
  expect(() =>
    store.projects.reserve(identity, { ...edit(), title: "Different request" }, plan, authority()),
  ).toThrow("MANAGER_REVISION_CONFLICT");
  const target = { ...proposal(), ...edit() };
  expect(() =>
    store.projects.require(saved.id, identity.id, "owner", {
      ...target,
      output: { ...target.output, workspaceId: "forged" },
    }),
  ).toThrow("MANAGER_SCOPE_INVALID");
  expect(() => store.projects.require(saved.id, identity.id, "device:developer", target)).toThrow(
    "MANAGER_SCOPE_INVALID",
  );
});
test("no creation reservation without actual human approval; revoked CAS stays reserved", () => {
  const identity = manager();
  const planned = store.projects.reserve(
    identity,
    edit(),
    { proposal: edit(), reservationId: "native-owner-plan" },
    authority(),
  );
  const associated = associate(identity.id, planned.id);
  expect(() =>
    store.projects.reserveCreation({ ...associated, approvedEnvelope: undefined }),
  ).toThrow("MANAGER_APPROVAL_REQUIRED");
  const creation = store.projects.reserveCreation(associated);
  revoked = true;
  expect(() => store.projects.begin(creation.id, authority().assertCurrent)).toThrow(
    "MANAGER_ACCESS_DENIED",
  );
  expect(store.projects.getCreation(creation.id)?.state).toBe("reserved");
});
test("project-scoped and nonlocal creation cannot reserve a prospective placement", () => {
  const identity = manager();
  expect(() =>
    store.projects.reserve(
      {
        ...identity,
        scope: {
          kind: "project",
          projectId: "project",
          workspaceId: "workspace",
          agentId: "existing",
        },
      },
      edit(),
      { proposal: edit(), reservationId: "bad" },
      authority(),
    ),
  ).toThrow("MANAGER_SCOPE_INVALID");
  const remote = { ...edit(), output: { ...edit().output, hostId: "foreign" } };
  expect(() =>
    store.projects.reserve(
      identity,
      remote,
      { proposal: remote, reservationId: "bad" },
      authority(),
    ),
  ).toThrow("MANAGER_SCOPE_INVALID");
});

test("background lifetime inventory retains exact unfinished local approval and uncertainty without resolving or allocating execution", () => {
  const identity = manager();
  const approved = associate(identity.id, "a".repeat(64));
  expect(store.listApprovedBackgroundTasks()).toEqual([approved]);
  expect(store.listApprovedPeerTasks()).toEqual([]);
  expect(store.execution.list()).toEqual([]);
  store.mutateTask(
    { managerId: identity.id, principalKey: "owner", requestId: "uncertain-background" },
    { state: "uncertain" },
    () => ({ ...approved, task: { ...approved.task, state: "uncertain", revision: 1 } }),
  );
  expect(store.listApprovedBackgroundTasks()[0].task.state).toBe("uncertain");
  const current = store.getTask(approved.task.id, "owner")!;
  store.mutateTask(
    { managerId: identity.id, principalKey: "owner", requestId: "retired-background" },
    { state: "cancelled" },
    () => ({ ...current, task: { ...current.task, state: "cancelled", revision: 2 } }),
  );
  expect(store.listApprovedBackgroundTasks()).toEqual([]);
});

test.each(["issuer", "envelope", "realm", "digest"] as const)(
  "unknown approved background %s refuses inventory rather than authorizing or silently reporting empty",
  (invalid) => {
    const identity = manager();
    const approved = associate(identity.id, "a".repeat(64));
    const changes = { ...approved };
    if (invalid === "issuer") changes.durablePrincipal = undefined;
    if (invalid === "envelope") changes.approvedEnvelope = undefined;
    if (invalid === "realm")
      changes.durablePrincipal = { ...principal, principalKey: "device:other" };
    if (invalid === "digest")
      changes.approvedEnvelope = { ...approved.approvedEnvelope!, title: "Unbound change" };
    store.mutateTask(
      { managerId: identity.id, principalKey: "owner", requestId: "unknown-background" },
      { invalid },
      () => changes,
    );
    expect(() => store.listApprovedBackgroundTasks()).toThrow("MANAGER_STORAGE_FAILED");
    expect(store.execution.list()).toEqual([]);
  },
);

test("peer enrollment inventory reads exact approvals before remote journals, retaining original principal realm", () => {
  const identity = manager();
  const add = (id: string, realm = "owner", changes: Record<string, unknown> = {}) => {
    const draft = proposal();
    draft.steps[0].hostId = "foreign-host";
    draft.digest = managerDigest({ ...draft, digest: undefined });
    const value = {
      ...task(identity.id, id),
      proposal: draft,
      state: "queued" as const,
      approved: {
        proposalRevision: draft.revision,
        proposalDigest: draft.digest,
        approvedAt: fixtureTime,
        requestId: "human-" + id,
      },
    };
    store.mutateTask(
      { managerId: identity.id, principalKey: "owner", requestId: "peer-" + id },
      { id },
      () => ({
        version: 1,
        principalKey: "owner",
        task: value,
        approvedEnvelope: draft,
        durablePrincipal: { ...principal, principalKey: realm },
        authorityKey: principal.authorityKey,
        ...changes,
      }),
    );
  };
  add("approved-owner");
  add("issuer-realm-mismatch", "device:developer");
  add("no-private-issuer", "owner", { durablePrincipal: undefined });
  add("no-human-envelope", "owner", { approvedEnvelope: undefined });
  const resolution = store.reserveResolution(
    { kind: "project", projectId: "project", workspaceId: "workspace", agentId: "developer-chat" },
    "device:developer",
  );
  const developer = store.bindResolution(store.beginResolution(resolution.record), {
    agentId: "developer-chat",
    workspaceId: "workspace",
  });
  const developerProposal = proposal();
  developerProposal.reviewer.hostId = "foreign-host";
  developerProposal.digest = managerDigest({ ...developerProposal, digest: undefined });
  const developerTask = {
    ...task(developer.id, "developer-approval"),
    proposal: developerProposal,
    state: "queued" as const,
    approved: {
      proposalRevision: developerProposal.revision,
      proposalDigest: developerProposal.digest,
      approvedAt: fixtureTime,
      requestId: "original-developer-human",
    },
  };
  store.mutateTask(
    { managerId: developer.id, principalKey: "device:developer", requestId: "developer-metadata" },
    { action: "trusted-metadata" },
    () => ({
      version: 1,
      principalKey: "device:developer",
      task: developerTask,
      approvedEnvelope: developerProposal,
      durablePrincipal: {
        ...principal,
        principalKey: "device:developer",
        principalId: "developer",
        authorityKey: "developer-grant",
      },
      authorityKey: "developer-grant",
    }),
  );
  const local = {
    ...task(identity.id, "local-only"),
    state: "queued" as const,
    approved: {
      proposalRevision: 0,
      proposalDigest: proposal().digest,
      approvedAt: fixtureTime,
      requestId: "human-local",
    },
  };
  store.mutateTask(
    { managerId: identity.id, principalKey: "owner", requestId: "local-metadata" },
    { id: local.id },
    () => ({
      version: 1,
      principalKey: "owner",
      task: local,
      approvedEnvelope: local.proposal,
      durablePrincipal: principal,
      authorityKey: principal.authorityKey,
    }),
  );
  const list = store.listApprovedPeerTasks();
  expect(list.map((record) => record.task.id).sort()).toEqual([
    "approved-owner",
    "developer-approval",
  ]);
  expect(list.find((record) => record.task.id === "approved-owner")!.durablePrincipal).toEqual(
    principal,
  );
  expect(list.find((record) => record.task.id === "developer-approval")).toMatchObject({
    principalKey: "device:developer",
    durablePrincipal: {
      principalKey: "device:developer",
      principalId: "developer",
      authorityKey: "developer-grant",
    },
  });
  expect(store.remote.list()).toHaveLength(0);
  expect(store.projects.listCreations()).toHaveLength(0);
  expect(store.execution.list()).toHaveLength(0);
});

test("knowledge-only approved foreign selection appears before peer journals without worker/task allocation", () => {
  const identity = manager();
  const draft = proposal();
  draft.sources = [
    {
      id: "actual-selected",
      kind: "local",
      hostId: "foreign-host",
      projectId: "source-project",
      workspaceId: "source-workspace",
      path: "annual.csv",
      title: "Annual evidence",
      format: "csv",
      selectionRevision: 4,
    },
  ];
  draft.digest = managerDigest({ ...draft, digest: undefined });
  const value = {
    ...task(identity.id),
    proposal: draft,
    state: "queued" as const,
    approved: {
      proposalRevision: draft.revision,
      proposalDigest: draft.digest,
      approvedAt: fixtureTime,
      requestId: "actual-human",
    },
  };
  store.mutateTask(
    { managerId: identity.id, principalKey: "owner", requestId: "source-only" },
    { action: "approved-selection" },
    () => ({
      version: 1,
      principalKey: "owner",
      task: value,
      approvedEnvelope: draft,
      durablePrincipal: principal,
      authorityKey: principal.authorityKey,
    }),
  );
  expect(store.listApprovedPeerTasks()).toHaveLength(1);
  expect(store.listApprovedPeerTasks()[0].approvedEnvelope!.sources).toEqual(draft.sources);
  expect(store.remote.list()).toHaveLength(0);
  expect(store.execution.list()).toHaveLength(0);
  expect(
    store.getResolution({
      kind: "project",
      projectId: "source-project",
      workspaceId: "source-workspace",
      agentId: "invented",
    }),
  ).toBeNull();
});

test.each(["cancelled", "failed", "complete"] as const)(
  "retired %s approvals cannot request initial peer enrollment",
  (state) => {
    const identity = manager();
    const draft = proposal();
    draft.reviewer.hostId = "foreign-host";
    draft.digest = managerDigest({ ...draft, digest: undefined });
    const value = {
      ...task(identity.id),
      proposal: draft,
      state,
      approved: {
        proposalRevision: draft.revision,
        proposalDigest: draft.digest,
        approvedAt: fixtureTime,
        requestId: "human",
      },
    };
    store.mutateTask(
      { managerId: identity.id, principalKey: "owner", requestId: "retired" },
      { state },
      () => ({
        version: 1,
        principalKey: "owner",
        task: value,
        approvedEnvelope: draft,
        durablePrincipal: principal,
        authorityKey: principal.authorityKey,
      }),
    );
    expect(store.listApprovedPeerTasks()).toEqual([]);
  },
);
