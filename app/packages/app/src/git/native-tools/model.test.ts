import { describe, expect, it, vi } from "vitest";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { openGitToolsModel, type GitToolsPort } from "./model";
import { emptyCommitDraft } from "./commit-model";
import { GitReplayStateSchema } from "@getpaseo/protocol/git-tools";

const snapshot: GitToolsSnapshot = {
  workspaceId: "workspace",
  head: "a".repeat(40),
  stateToken: "b".repeat(40),
  branch: "main",
  files: [],
  branches: [],
  stashes: [],
  tags: [],
  remotes: [],
  history: [],
  reflog: [],
  inProgress: null,
  stagedCount: 0,
};
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
it("retains only authored setting values across disconnect, isolates source and clears on close", () => {
  const model = openGitToolsModel();
  model.saveSettingDraft("computer/project/workspace", "user.name", {
    value: "Authored",
    remove: false,
  });
  model.configure({ active: false, connected: false, supported: false, port: null });
  expect(model.readSettingDraft("computer/project/workspace", "user.name")).toEqual({
    value: "Authored",
    remove: false,
  });
  expect(model.readSettingDraft("other/project/workspace", "user.name")).toBeNull();
  const draft = model.readSettingDraft("computer/project/workspace", "user.name")!;
  draft.value = "Changed copy";
  expect(model.readSettingDraft("computer/project/workspace", "user.name")?.value).toBe("Authored");
  model.close();
  expect(model.readSettingDraft("computer/project/workspace", "user.name")).toBeNull();
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function port(overrides: Partial<GitToolsPort> = {}): GitToolsPort {
  return {
    snapshot: vi.fn().mockResolvedValue(snapshot),
    diff: vi.fn(),
    execute: vi.fn().mockResolvedValue({ snapshot, outcome: "completed" }),
    changed: vi.fn(),
    ...overrides,
  };
}

describe("native Git view state", () => {
  it("shares a pending snapshot across repeated refreshes and permits a fresh read after settlement", async () => {
    const pending = deferred<GitToolsSnapshot>();
    const adapter = port({
      snapshot: vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(snapshot),
    });
    const model = openGitToolsModel();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    const refresh = model.refresh();
    const another = model.refresh();
    expect(adapter.snapshot).toHaveBeenCalledOnce();
    let settled = false;
    void refresh.then(() => {
      settled = true;
      return settled;
    });
    await flush();
    expect(settled).toBe(false);
    pending.resolve(snapshot);
    await Promise.all([refresh, another]);
    expect(model.getState()).toMatchObject({ load: "loaded", snapshot });
    await model.refresh();
    expect(adapter.snapshot).toHaveBeenCalledTimes(2);
    model.close();
  });
  it("shares a pending selected-file read when retry and refresh overlap", async () => {
    const pending = deferred<Awaited<ReturnType<GitToolsPort["diff"]>>>();
    const diff = {
      workspaceId: "workspace",
      path: "a.txt",
      side: "working" as const,
      text: "fresh",
      diffToken: "c".repeat(40),
      hunks: [],
    };
    const adapter = port({
      diff: vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(diff),
    });
    const model = openGitToolsModel(undefined, undefined, { path: "a.txt", side: "working" });
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    const retry = model.retryDiff();
    await model.refresh();
    expect(adapter.diff).toHaveBeenCalledOnce();
    pending.resolve(diff);
    await retry;
    expect(model.getState()).toMatchObject({ diffLoad: "loaded", diff });
    await model.retryDiff();
    expect(adapter.diff).toHaveBeenCalledTimes(2);
    model.close();
  });
  it("starts fresh reads after hiding even while a retired request is pending", async () => {
    const stale = deferred<GitToolsSnapshot>();
    const fresh = { ...snapshot, branch: "fresh" };
    const adapter = port({
      snapshot: vi.fn().mockReturnValueOnce(stale.promise).mockResolvedValue(fresh),
    });
    const model = openGitToolsModel();
    const config = { active: true, connected: true, supported: true, port: adapter };
    model.configure(config);
    model.configure({ ...config, active: false });
    model.configure(config);
    await flush();
    expect(adapter.snapshot).toHaveBeenCalledTimes(2);
    expect(model.getState().snapshot).toEqual(fresh);
    stale.resolve(snapshot);
    await flush();
    expect(model.getState().snapshot).toEqual(fresh);
    model.close();
  });
  it("requests a restored file diff before the full snapshot and does not request it again on delivery", async () => {
    const read = deferred<GitToolsSnapshot>();
    const diff = {
      workspaceId: "workspace",
      path: "a.txt",
      side: "staged" as const,
      text: "staged work",
      diffToken: "c".repeat(40),
      hunks: [],
    };
    const calls: string[] = [];
    const adapter = port({
      snapshot: vi.fn(() => {
        calls.push("snapshot");
        return read.promise;
      }),
      diff: vi.fn(async () => {
        calls.push("diff");
        return diff;
      }),
    });
    const model = openGitToolsModel(undefined, undefined, { path: "a.txt", side: "staged" });
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    expect(calls).toEqual(["diff", "snapshot"]);
    expect(model.getState()).toMatchObject({ load: "loading", diffLoad: "loaded", diff });
    read.resolve(snapshot);
    await flush();
    expect(adapter.diff).toHaveBeenCalledOnce();
    expect(model.getState()).toMatchObject({ load: "loaded", diffLoad: "loaded", diff });
    model.close();
  });
  it("ends a paused diff's loading state and rejects its late response before a fresh resume", async () => {
    const read = deferred<Awaited<ReturnType<GitToolsPort["diff"]>>>();
    const diff = {
      workspaceId: "workspace",
      path: "a.txt",
      side: "working" as const,
      text: "fresh work",
      diffToken: "c".repeat(40),
      hunks: [],
    };
    const adapter = port({
      diff: vi.fn().mockReturnValueOnce(read.promise).mockResolvedValue(diff),
    });
    const model = openGitToolsModel();
    const config = { active: true, connected: true, supported: true, port: adapter };
    model.configure(config);
    await flush();
    model.selectFile("a.txt", "working");
    expect(model.getState().diffLoad).toBe("loading");
    model.configure({ ...config, active: false });
    expect(model.getState().diffLoad).toBe("idle");
    read.resolve({ ...diff, text: "retired work" });
    await flush();
    expect(model.getState().diff).toBeNull();
    model.configure(config);
    await flush();
    expect(model.getState()).toMatchObject({ diff, diffLoad: "loaded" });
    model.close();
  });
  it("ignores an earlier file or side response and retries a failed diff without refreshing the repository", async () => {
    const read = deferred<Awaited<ReturnType<GitToolsPort["diff"]>>>();
    const diff = {
      workspaceId: "workspace",
      path: "b.txt",
      side: "staged" as const,
      text: "new selection",
      diffToken: "c".repeat(40),
      hunks: [],
    };
    const adapter = port({
      diff: vi
        .fn()
        .mockReturnValueOnce(read.promise)
        .mockRejectedValueOnce({ code: "GIT_TOOLS_OUTPUT_LIMIT" })
        .mockResolvedValue(diff),
    });
    const model = openGitToolsModel();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    model.selectFile("a.txt", "working");
    model.selectFile("b.txt", "staged");
    await flush();
    expect(model.getState()).toMatchObject({
      diffLoad: "error",
      diff: null,
      selectedPath: "b.txt",
      side: "staged",
    });
    read.resolve({ ...diff, path: "a.txt", side: "working", text: "retired work" });
    await flush();
    expect(model.getState().diff).toBeNull();
    await model.retryDiff();
    expect(adapter.snapshot).toHaveBeenCalledOnce();
    expect(adapter.diff).toHaveBeenLastCalledWith("b.txt", "staged");
    expect(model.getState()).toMatchObject({ diff, diffLoad: "loaded" });
    model.close();
  });
  it("retains only authored local policy fields across connection retirement and isolates project scopes", async () => {
    const model = openGitToolsModel();
    const adapter = port();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    const draft = { ref: "refs/heads/authored", status: "unprotected" as const };
    model.saveLocalPolicyDraft("project-one", draft);
    model.configure({ active: true, connected: false, supported: true, port: adapter });
    expect(model.readLocalPolicyDraft("project-one")).toEqual(draft);
    expect(model.readLocalPolicyDraft("project-two")).toEqual({
      ref: "refs/heads/",
      status: "protected",
    });
    model.close();
    expect(model.readLocalPolicyDraft("project-one")).toEqual({
      ref: "refs/heads/",
      status: "protected",
    });
  });
  it("delivers settings metadata refusal to its read owner without losing parent draft or refreshing source", async () => {
    const adapter = port({
      execute: vi.fn().mockRejectedValue({ code: "GIT_TOOLS_SETTINGS_METADATA_DENIED" }),
    });
    const model = openGitToolsModel();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    model.editDraft({ ...emptyCommitDraft, summary: "Authored parent draft" });
    const failure = vi.fn();
    expect(
      await model.execute(
        {
          kind: "repositorySettingSet",
          key: "user.name",
          value: "Name",
          settingsToken: "settings-token",
        },
        snapshot,
        false,
        undefined,
        undefined,
        failure,
      ),
    ).toBe(false);
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ settingsMetadataDenied: true }));
    expect(model.getState()).toMatchObject({
      snapshot,
      load: "loaded",
      pending: false,
      draft: { summary: "Authored parent draft" },
    });
    expect(adapter.snapshot).toHaveBeenCalledOnce();
    model.close();
  });
  it("delivers metadata denial only to the originating read owner while retaining unrelated parent source and draft", async () => {
    const diff = {
      workspaceId: "workspace",
      path: "parent.txt",
      side: "working",
      text: "parent work",
      diffToken: "c".repeat(40),
      hunks: [],
    };
    const adapter = port({
      diff: vi.fn().mockResolvedValue(diff),
      execute: vi.fn().mockRejectedValue({ code: "GIT_TOOLS_SUBMODULE_METADATA_DENIED" }),
    });
    const model = openGitToolsModel();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    model.selectFile("parent.txt", "working");
    await flush();
    model.editDraft({ ...emptyCommitDraft, summary: "Retain authored parent work" });
    const receiveFailure = vi.fn();
    expect(
      await model.execute(
        {
          kind: "submoduleCheckout",
          moduleId: "child",
          modulesToken: "token",
          target: "recorded",
          targetOid: "d".repeat(40),
          confirm: true,
        },
        undefined,
        false,
        undefined,
        undefined,
        receiveFailure,
      ),
    ).toBe(false);
    expect(receiveFailure).toHaveBeenCalledOnce();
    expect(receiveFailure).toHaveBeenCalledWith(
      expect.objectContaining({ submoduleMetadataDenied: true, deniedFile: false }),
    );
    expect(model.getState()).toMatchObject({
      load: "loaded",
      snapshot,
      diff,
      selectedPath: "parent.txt",
      deniedPath: null,
      draft: { summary: "Retain authored parent work" },
    });
    expect(adapter.snapshot).toHaveBeenCalledTimes(1);
    expect(adapter.execute).toHaveBeenCalledTimes(1);
    model.close();
  });
  it("keeps unknown checkout guidance with the acknowledged operation scope instead of stash recovery", async () => {
    const adapter = port({
      execute: vi.fn().mockRejectedValue({ code: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" }),
    });
    const model = openGitToolsModel();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    await model.execute({
      kind: "submoduleCheckout",
      moduleId: "child",
      modulesToken: "token",
      target: "index",
      targetOid: "d".repeat(40),
      confirm: true,
    });
    expect(model.getState().notice).toBe(
      "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED: The checkout result is unknown. Inspect the submodule before trying again.",
    );
    await flush();
    await model.execute({
      kind: "stashRecover",
      candidateId: "candidate",
      scanToken: "scan",
      confirm: true,
    });
    expect(model.getState().notice).toContain("inspect stash membership");
    model.close();
  });
  it("cannot publish an old checkout failure into replacement authority or its notice", async () => {
    let rejectOperation!: (error: unknown) => void;
    const pending = new Promise<never>((_, reject) => {
      rejectOperation = reject;
    });
    const adapter = port({ execute: vi.fn().mockReturnValue(pending) });
    const receiveFailure = vi.fn();
    const model = openGitToolsModel();
    model.configure({
      active: true,
      connected: true,
      supported: true,
      port: adapter,
      authorityKey: "old",
    });
    await flush();
    const operation = model.execute(
      {
        kind: "submoduleCheckout",
        moduleId: "child",
        modulesToken: "token",
        target: "recorded",
        targetOid: "d".repeat(40),
        confirm: true,
      },
      undefined,
      false,
      undefined,
      undefined,
      receiveFailure,
    );
    model.configure({
      active: true,
      connected: true,
      supported: true,
      port: port(),
      authorityKey: "new",
    });
    await flush();
    model.reportNotice("Current owner notice");
    rejectOperation({ code: "GIT_TOOLS_SUBMODULE_METADATA_DENIED" });
    expect(await operation).toBe(false);
    expect(model.getState().notice).toBe("Current owner notice");
    expect(receiveFailure).not.toHaveBeenCalled();
    model.close();
  });
  it("delivers authoritative stash recovery only to its current operation source", async () => {
    const recovery = {
      oid: "c".repeat(40),
      membership: { kind: "listed" as const, index: 2 },
      effect: "stored" as const,
    };
    const adapter = port({
      execute: vi
        .fn()
        .mockResolvedValue({ snapshot, outcome: "completed", stashRecovery: recovery }),
    });
    const model = openGitToolsModel();
    const config = {
      active: true,
      connected: true,
      supported: true,
      port: adapter,
      authorityKey: "Owner",
    };
    model.configure(config);
    await flush();
    const receive = vi.fn();
    const operation = {
      kind: "stashRecover" as const,
      candidateId: "candidate",
      scanToken: "signed-token",
      confirm: true as const,
    };
    expect(await model.execute(operation, snapshot, false, undefined, receive)).toBe(true);
    expect(receive).toHaveBeenCalledExactlyOnceWith(recovery);
    const late = deferred<Awaited<ReturnType<GitToolsPort["execute"]>>>();
    adapter.execute = vi.fn().mockReturnValue(late.promise);
    const pending = model.execute(operation, snapshot, false, undefined, receive);
    model.configure({ ...config, authorityKey: "Developer" });
    late.resolve({ snapshot, outcome: "completed", stashRecovery: recovery });
    expect(await pending).toBe(false);
    expect(receive).toHaveBeenCalledOnce();
    model.close();
  });

  it("settles acknowledged success while refresh remains deferred and fences its retired source", async () => {
    const refresh = deferred<GitToolsSnapshot>();
    const accepted = { ...snapshot, head: "c".repeat(40), stateToken: "d".repeat(40) };
    const adapter = port({
      snapshot: vi
        .fn()
        .mockResolvedValueOnce(snapshot)
        .mockReturnValueOnce(refresh.promise)
        .mockResolvedValue(snapshot),
      execute: vi.fn().mockResolvedValue({ snapshot: accepted, outcome: "completed" }),
    });
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Authored draft" });
    const config = {
      active: true,
      connected: true,
      supported: true,
      port: adapter,
      authorityKey: "Owner",
    };
    model.configure(config);
    await flush();
    expect(await model.execute({ kind: "stage", paths: ["selected.txt"] })).toBe(true);
    expect(model.getState().pending).toBe(false);
    expect(model.getState().snapshot).toBe(accepted);
    expect(model.getState().load).toBe("loading");
    expect(model.getState().draft.summary).toBe("Authored draft");
    model.configure({ ...config, authorityKey: "Developer" });
    await flush();
    refresh.resolve(accepted);
    await flush();
    expect(model.getState().snapshot).toBe(snapshot);
    expect(model.getState().draft.summary).toBe("Authored draft");
    model.close();
  });

  it("keeps acknowledged success distinct from a subsequent denied refresh and preserves the draft", async () => {
    let reject!: (error: Error) => void;
    const refresh = new Promise<GitToolsSnapshot>((_, failed) => {
      reject = failed;
    });
    const adapter = port({
      snapshot: vi.fn().mockResolvedValueOnce(snapshot).mockReturnValueOnce(refresh),
    });
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Authored draft" });
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    expect(await model.execute({ kind: "stage", paths: ["selected.txt"] })).toBe(true);
    reject(Object.assign(new Error("Permission denied"), { code: "PERMISSION_DENIED" }));
    await flush();
    expect(model.getState().load).toBe("denied");
    expect(model.getState().snapshot).toBeNull();
    expect(model.getState().draft.summary).toBe("Authored draft");
    model.close();
  });
  it("delivers authoritative replay pause and suppresses generic completion, fencing a retired callback", async () => {
    const replay = GitReplayStateSchema.parse({
      workspaceId: "workspace",
      managed: true,
      phase: "edit",
      operation: "rebase",
      head: snapshot.head,
      allowedActions: [],
      blockedActions: [],
      runtime: { available: false, kind: "unavailable" },
      savedPlans: [],
      retention: { maxPlans: 32, maxJournalBytes: 1048576, clearRequired: true },
    });
    const adapter = port({
      execute: vi.fn().mockResolvedValue({ snapshot, outcome: "completed", replay }),
    });
    const model = openGitToolsModel();
    const config = {
      active: true,
      connected: true,
      supported: true,
      port: adapter,
      authorityKey: "Owner",
    };
    model.configure(config);
    await flush();
    const receive = vi.fn();
    const operation = {
      kind: "replayContinue" as const,
      planId: "plan",
      revision: "1".repeat(64),
      operationId: "operation",
      operationRevision: "2".repeat(64),
    };
    expect(await model.execute(operation, snapshot, false, receive)).toBe(true);
    expect(receive).toHaveBeenCalledWith(replay);
    expect(model.getState().notice).toBeNull();
    const late = deferred<Awaited<ReturnType<GitToolsPort["execute"]>>>();
    adapter.execute = vi.fn().mockReturnValue(late.promise);
    const completion = model.execute(operation, snapshot, false, receive);
    model.configure({ ...config, authorityKey: "Developer" });
    late.resolve({ snapshot, outcome: "completed", replay });
    expect(await completion).toBe(false);
    expect(receive).toHaveBeenCalledOnce();
    model.close();
  });
  it("purges Owner source on rights narrowing even when workspace read/write remain allowed", async () => {
    const late = deferred<GitToolsSnapshot>();
    const restricted = { ...snapshot, branch: "restricted", canManageNetwork: false };
    const adapter = port({
      snapshot: vi
        .fn()
        .mockResolvedValueOnce(snapshot)
        .mockReturnValueOnce(late.promise)
        .mockResolvedValue(restricted),
      diff: vi.fn().mockResolvedValue({
        workspaceId: "workspace",
        path: ".env",
        side: "working",
        text: "OWNER_ONLY_SECRET",
        diffToken: "c".repeat(40),
        hunks: [],
      }),
    });
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "User draft" });
    model.configure({
      active: true,
      connected: true,
      supported: true,
      authorized: true,
      authorityKey: "owner-full-permissions",
      port: adapter,
    });
    await flush();
    model.selectFile(".env", "working");
    await flush();
    expect(model.getState().diff?.text).toBe("OWNER_ONLY_SECRET");
    const oldRead = model.refresh();
    model.configure({
      active: true,
      connected: true,
      supported: true,
      authorized: true,
      authorityKey: "developer-read-write-permissions",
      port: adapter,
    });
    expect(model.getState()).toMatchObject({ snapshot: null, diff: null, selectedPath: null });
    await flush();
    late.resolve(snapshot);
    await oldRead;
    expect(model.getState().snapshot).toEqual(restricted);
    expect(model.getState().draft.summary).toBe("User draft");
  });
  it("rejects delayed mutation delivery from older authority without overwriting new granted reads", async () => {
    const mutation = deferred<{ snapshot: GitToolsSnapshot; outcome: "completed" }>();
    const restricted = { ...snapshot, branch: "restricted", canManageNetwork: false };
    const adapter = port({
      execute: vi.fn().mockReturnValue(mutation.promise),
      snapshot: vi.fn().mockResolvedValueOnce(snapshot).mockResolvedValue(restricted),
    });
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Keep" });
    model.configure({
      active: true,
      connected: true,
      supported: true,
      authorityKey: "owner",
      port: adapter,
    });
    await flush();
    const operation = model.execute({ kind: "commit", summary: "Keep" });
    model.configure({
      active: true,
      connected: true,
      supported: true,
      authorized: true,
      authorityKey: "developer",
      port: adapter,
    });
    await flush();
    mutation.resolve({ snapshot, outcome: "completed" });
    expect(await operation).toBe(false);
    expect(model.getState().snapshot).toEqual(restricted);
    expect(model.getState().draft.summary).toBe("Keep");
  });
  it("retires authority during an in-flight mutation without delivering data or clearing the draft", async () => {
    const mutation = deferred<{ snapshot: GitToolsSnapshot; outcome: "completed" }>();
    const adapter = port({ execute: vi.fn().mockReturnValue(mutation.promise) });
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Retain" });
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    const operation = model.execute({ kind: "commit", summary: "Retain" });
    model.configure({
      active: true,
      connected: true,
      supported: true,
      authorized: false,
      port: adapter,
    });
    mutation.resolve({ snapshot, outcome: "completed" });
    expect(await operation).toBe(false);
    expect(model.getState()).toMatchObject({
      load: "denied",
      snapshot: null,
      diff: null,
      selectedPath: null,
      draft: { ...emptyCommitDraft, summary: "Retain" },
    });
    expect(await model.execute({ kind: "stage", paths: ["a"] })).toBe(false);
  });
  it("retires authority during an in-flight read and accepts no late snapshot", async () => {
    const read = deferred<GitToolsSnapshot>();
    const adapter = port({ snapshot: vi.fn().mockReturnValue(read.promise) });
    const model = openGitToolsModel();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    model.configure({
      active: true,
      connected: true,
      supported: true,
      authorized: false,
      port: adapter,
    });
    read.resolve(snapshot);
    await flush();
    expect(model.getState()).toMatchObject({ load: "denied", snapshot: null, diff: null });
  });
  it("does not query an older host or a hidden panel and preserves the draft", async () => {
    const adapter = port();
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Keep" });
    model.configure({ active: true, connected: true, supported: false, port: adapter });
    expect(model.getState().load).toBe("unsupported");
    expect(adapter.snapshot).not.toHaveBeenCalled();
    model.configure({ active: false, connected: true, supported: true, port: adapter });
    await model.refresh();
    expect(adapter.snapshot).not.toHaveBeenCalled();
    expect(model.getState().draft.summary).toBe("Keep");
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    expect(model.getState().snapshot).toEqual(snapshot);
  });
  it("rejects late reads after hiding and resumes with a fresh read", async () => {
    const read = deferred<GitToolsSnapshot>();
    const adapter = port({
      snapshot: vi
        .fn()
        .mockReturnValueOnce(read.promise)
        .mockResolvedValue({ ...snapshot, branch: "fresh" }),
    });
    const model = openGitToolsModel();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    model.configure({ active: false, connected: true, supported: true, port: adapter });
    read.resolve(snapshot);
    await flush();
    expect(model.getState().snapshot).toBeNull();
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    expect(model.getState().snapshot?.branch).toBe("fresh");
  });
  it("guards exact state, blocks duplicate mutation and preserves edits made during commit", async () => {
    const mutation = deferred<{ snapshot: GitToolsSnapshot; outcome: "completed" }>();
    const adapter = port({ execute: vi.fn().mockReturnValue(mutation.promise) });
    const saveDraft = vi.fn();
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Submitted" }, saveDraft);
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    const completion = model.execute({ kind: "commit", summary: "Submitted" });
    expect(await model.execute({ kind: "commit", summary: "Duplicate" })).toBe(false);
    expect(adapter.execute).toHaveBeenCalledWith(
      { kind: "commit", summary: "Submitted" },
      { expectedHead: snapshot.head, expectedState: snapshot.stateToken },
    );
    model.editDraft({ ...emptyCommitDraft, summary: "Next commit" });
    mutation.resolve({ snapshot, outcome: "completed" });
    expect(await completion).toBe(true);
    expect(model.getState().draft.summary).toBe("Next commit");
    expect(adapter.changed).toHaveBeenCalledOnce();
  });
  it("keeps a failed commit draft and reports unknown-result recovery", async () => {
    const adapter = port({ execute: vi.fn().mockRejectedValue(new Error("transport lost")) });
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Keep after failure" });
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    expect(await model.execute({ kind: "commit", summary: "Keep after failure" })).toBe(false);
    expect(model.getState().draft.summary).toBe("Keep after failure");
    expect(model.getState().notice).toContain("result is unknown");
  });
  it("cannot deliver a completed mutation to a retired scoped view", async () => {
    const mutation = deferred<{ snapshot: GitToolsSnapshot; outcome: "completed" }>();
    const adapter = port({ execute: vi.fn().mockReturnValue(mutation.promise) });
    const save = vi.fn();
    const model = openGitToolsModel({ ...emptyCommitDraft, summary: "Original" }, save);
    model.configure({ active: true, connected: true, supported: true, port: adapter });
    await flush();
    const completion = model.execute({ kind: "commit", summary: "Original" });
    model.close();
    mutation.resolve({ snapshot, outcome: "completed" });
    expect(await completion).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(adapter.changed).toHaveBeenCalledOnce();
  });
});
