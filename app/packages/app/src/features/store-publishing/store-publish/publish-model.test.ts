import { expect, test, vi } from "vitest";
import type { StoreReleaseInspectResponse } from "@getpaseo/protocol/store-submission";
import { createStorePublishModel, credentialError, identityError } from "./publish-model";
import { publishFailureMessage } from "./publish-errors";

const ready: StoreReleaseInspectResponse["payload"] = {
  platform: "android",
  status: "ready",
  reason: null,
  nextStep: null,
  confirmLabel: "Make release",
  steps: [{ id: "build", title: "Build", detail: "Build the signed bundle" }],
  source: {
    githubConnected: true,
    branch: "main",
    dirty: false,
    unpushed: 0,
    branches: ["main", "release"],
  },
  requestId: "inspect",
};
let project = 0;
function fixture() {
  project += 1;
  const cwd = `/project-${project}`;
  const client = {
    inspectStoreRelease: vi.fn().mockResolvedValue(ready),
    runStoreRelease: vi.fn().mockResolvedValue({
      platform: "android",
      status: "completed",
      message: "Uploaded",
      requestId: "run",
    }),
    installStoreTool: vi.fn().mockResolvedValue({
      recipeId: "fastlane-gem",
      status: "completed",
      message: "Installed",
      requestId: "install",
    }),
    saveStoreCredential: vi.fn().mockResolvedValue({
      platform: "android",
      status: "saved",
      message: "Saved",
      requestId: "key",
    }),
    saveStoreAppIdentity: vi.fn().mockResolvedValue({
      platform: "android",
      status: "saved",
      message: "Saved",
      requestId: "identity",
    }),
    grantStoreProjectCodeConsent: vi.fn().mockResolvedValue({
      status: "saved",
      configHash: "hash",
      message: "Saved",
      requestId: "consent",
    }),
  };
  const model = createStorePublishModel({ serverId: "host", cwd });
  model.connect(client);
  return { model, client, cwd };
}

test("synchronized current-tree lock ignores remembered/restored/edited branches and preserves ordinary preferences", async () => {
  const { model: ordinary, client, cwd } = fixture();
  ordinary.setSourceChoice("branch");
  ordinary.setBranch("release");
  const changed = vi.fn();
  const locked = createStorePublishModel({
    serverId: "host",
    cwd,
    sourceLock: "current-tree",
    onSourceChange: changed,
  });
  locked.connect(client);
  locked.restoreSource({ sourceChoice: "branch", branch: "other" });
  locked.setSourceChoice("push-uncommitted");
  locked.setSourceChoice("branch");
  locked.setBranch("another");
  locked.open();
  await vi.waitFor(() => expect(locked.getState().phase).toBe("ready"));
  expect(locked.getState()).toMatchObject({
    sourceLock: "current-tree",
    sourceChoice: "current-tree",
    branch: null,
  });
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
    allowProjectCode: true,
  });
  locked.review();
  await locked.publish();
  expect(client.runStoreRelease).toHaveBeenCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(changed).not.toHaveBeenCalled();
  const restored = createStorePublishModel({ serverId: "host", cwd });
  expect(restored.getState()).toMatchObject({ sourceChoice: "branch", branch: "release" });
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test("opening automatically checks current files without publishing", async () => {
  const { model, client, cwd } = fixture();
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(client.inspectStoreRelease).toHaveBeenCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
    allowProjectCode: true,
  });
  expect(client.runStoreRelease).not.toHaveBeenCalled();
});

test("opening evaluates configuration, visible refreshes evaluate, and hidden work stays static", async () => {
  const { model, client, cwd } = fixture();
  client.inspectStoreRelease.mockImplementation(async (input) =>
    input.allowProjectCode
      ? ready
      : { ...ready, status: "manual", configurationExecutionRequired: true },
  );
  model.prefetch();
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
  });
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
    allowProjectCode: true,
  });
  expect(model.getState().phase).toBe("ready");
  model.setDraft("identity", "com.example.draft");
  await model.check();
  expect(client.inspectStoreRelease.mock.calls.at(-1)?.[0].allowProjectCode).toBe(true);
  model.close();
  await model.check();
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
  });
  model.connect(null);
  model.connect(client);
  model.prefetch();
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
  });
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(model.getState().drafts.android.identity).toBe("com.example.draft");
  model.review();
  await model.publish();
  expect(client.runStoreRelease).toHaveBeenCalledOnce();
  const other = createStorePublishModel({ serverId: "another-host", cwd: "/another-project" });
  other.connect(client);
  await other.check();
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd: "/another-project",
    platform: "android",
    sourceChoice: "current-tree",
  });
});

test("each opening evaluates once and duplicate input notifications do not execute again", async () => {
  const { model, client } = fixture();
  client.inspectStoreRelease.mockResolvedValueOnce({
    ...ready,
    status: "manual",
    configurationExecutionRequired: true,
  });
  await model.check();
  const pending = deferred<typeof ready>();
  client.inspectStoreRelease.mockReturnValueOnce(pending.promise);
  model.open();
  model.open();
  model.setPlatform("android");
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(2);
  pending.resolve(ready);
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  model.open();
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(2);
  model.setPlatform("ios");
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(3);
  expect(client.inspectStoreRelease.mock.calls.at(-1)?.[0]).toMatchObject({
    platform: "ios",
    allowProjectCode: true,
  });
  model.close();
  model.open();
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(4);
});

test("opening asks the Owner before reading executable project configuration", async () => {
  const { model, client, cwd } = fixture();
  model.connect(client, true, true);
  client.inspectStoreRelease.mockImplementation(async (input) =>
    input.allowProjectCode
      ? { ...ready, projectCodeConsent: { status: "granted", configHash: "hash" } }
      : {
          ...ready,
          status: "manual",
          configurationExecutionRequired: true,
          projectCodeConsent: { status: "required", configHash: "hash" },
        },
  );
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(model.getState().projectCodeConsent).toEqual({
    status: "required",
    configHash: "hash",
  });
  await model.approveProjectCode();
  expect(client.grantStoreProjectCodeConsent).toHaveBeenCalledWith({
    cwd,
    configHash: "hash",
  });
  expect(client.inspectStoreRelease.mock.calls.at(-1)?.[0].allowProjectCode).toBe(true);
  expect(model.getState().phase).toBe("ready");
});

test("a stored consent for unchanged config reads it on opening without asking again", async () => {
  const { model, client } = fixture();
  model.connect(client, true, true);
  client.inspectStoreRelease.mockImplementation(async (input) =>
    input.allowProjectCode
      ? ready
      : {
          ...ready,
          status: "manual",
          configurationExecutionRequired: true,
          projectCodeConsent: { status: "granted", configHash: "hash" },
        },
  );
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(client.grantStoreProjectCodeConsent).not.toHaveBeenCalled();
  expect(client.inspectStoreRelease.mock.calls.map(([input]) => input.allowProjectCode)).toEqual([
    undefined,
    true,
  ]);
});

test("a changed config asks again and a stale approval does not read it", async () => {
  const { model, client, cwd } = fixture();
  model.connect(client, true, true);
  client.inspectStoreRelease.mockResolvedValue({
    ...ready,
    status: "manual",
    configurationExecutionRequired: true,
    projectCodeConsent: { status: "stale", configHash: "new-hash" },
  });
  client.grantStoreProjectCodeConsent.mockResolvedValue({
    status: "stale",
    configHash: "newer-hash",
    message: "Changed",
    requestId: "consent",
  });
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
  await model.approveProjectCode();
  expect(client.grantStoreProjectCodeConsent).toHaveBeenCalledWith({
    cwd,
    configHash: "new-hash",
  });
  expect(client.inspectStoreRelease.mock.calls.every(([input]) => !input.allowProjectCode)).toBe(
    true,
  );
  expect(model.getState().projectCodeConsent?.status).toBe("stale");
});

test("legacy hosts are checked on opening and never by hidden prefetch", async () => {
  const { model, client } = fixture();
  model.connect(client, false);
  model.prefetch();
  await model.check();
  expect(client.inspectStoreRelease).not.toHaveBeenCalled();
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(client.inspectStoreRelease).toHaveBeenCalledOnce();
  expect(client.inspectStoreRelease.mock.calls[0][0]).toHaveProperty("allowProjectCode", true);
  expect(model.getState().phase).toBe("ready");
  model.close();
  await model.check();
  expect(client.inspectStoreRelease).toHaveBeenCalledOnce();
  expect(model.getState().phase).toBe("blocked");
});

test("opening upgrades a completed background check to configuration evaluation", async () => {
  const { model, client } = fixture();
  model.prefetch();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  model.open();
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(2);
  expect(client.inspectStoreRelease.mock.calls[0][0].allowProjectCode).toBeUndefined();
  expect(client.inspectStoreRelease.mock.calls[1][0].allowProjectCode).toBe(true);
});

test("opening retains prepared setup while checking for changes and prevents stale publishing", async () => {
  const { model, client } = fixture();
  model.prefetch();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  const pending = deferred<typeof ready>();
  client.inspectStoreRelease.mockReturnValueOnce(pending.promise);
  model.open();
  expect(model.getState()).toMatchObject({ phase: "checking", plan: ready });
  model.review();
  await model.publish();
  expect(client.runStoreRelease).not.toHaveBeenCalled();
  pending.resolve({ ...ready, status: "manual", reason: "Signing has changed" });
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
  expect(model.getState().plan?.reason).toBe("Signing has changed");
});

test("equivalent refreshes and reopening share a pending inspection", async () => {
  const { model, client } = fixture();
  const pending = deferred<typeof ready>();
  client.inspectStoreRelease.mockReturnValueOnce(pending.promise);
  model.open();
  const refresh = model.check();
  model.close();
  model.open();
  expect(client.inspectStoreRelease).toHaveBeenCalledOnce();
  pending.resolve(ready);
  await refresh;
  expect(model.getState().phase).toBe("ready");
  model.close();
  model.open();
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(2);
});

test("opening supersedes an in-flight static check without accepting its late result", async () => {
  const { model, client } = fixture();
  const background = deferred<typeof ready>();
  client.inspectStoreRelease.mockReturnValueOnce(background.promise);
  model.prefetch();
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  background.resolve({ ...ready, status: "manual", configurationExecutionRequired: true });
  await Promise.resolve();
  expect(model.getState().phase).toBe("ready");
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(2);
});

test("failed opening waits for Check again rather than retrying on render", async () => {
  const { model, client } = fixture();
  client.inspectStoreRelease.mockRejectedValueOnce(new Error("offline"));
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("failed"));
  model.open();
  expect(client.inspectStoreRelease).toHaveBeenCalledOnce();
  await model.check();
  expect(model.getState().phase).toBe("ready");
  expect(client.inspectStoreRelease.mock.calls[1][0].allowProjectCode).toBe(true);
});

test("a saved branch becomes the source before background inspection", async () => {
  const { model, client, cwd } = fixture();
  model.restoreSource({ sourceChoice: "branch", branch: "release" });
  model.prefetch();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(client.inspectStoreRelease).toHaveBeenCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "branch",
    branch: "release",
  });
});

test("switching destination keeps the inspected page while it refreshes", async () => {
  const { model, client } = fixture();
  model.open();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  const refreshed = deferred<typeof ready>();
  client.inspectStoreRelease.mockReturnValueOnce(refreshed.promise);
  model.setTarget("web");
  expect(model.getState()).toMatchObject({ target: "web", phase: "ready", plan: ready });
  expect(client.inspectStoreRelease).toHaveBeenCalledOnce();
  model.setTarget("mobile");
  // The store page renders its previous plan instead of a loading skeleton.
  expect(model.getState()).toMatchObject({ target: "mobile", phase: "checking", plan: ready });
  expect(client.inspectStoreRelease).toHaveBeenCalledTimes(2);
  refreshed.resolve({ ...ready, status: "manual", reason: "Signing has changed" });
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
});

test("publishing requires entering the final review step", async () => {
  const { model, client } = fixture();
  await model.check();
  await model.publish();
  expect(client.runStoreRelease).not.toHaveBeenCalled();
});

test("replacing the connection invalidates the checked plan before publishing", async () => {
  const { model, client } = fixture();
  await model.check();
  model.review();
  const replacement = { ...client, runStoreRelease: vi.fn() };
  model.connect(replacement);
  await model.publish();
  expect(model.getState().plan).toBeNull();
  expect(model.getState().phase).toBe("source");
  expect(replacement.runStoreRelease).not.toHaveBeenCalled();
  await model.check();
  expect(model.getState().phase).toBe("ready");
});

test("a host that drops selected release options cannot authorize production", async () => {
  const { model, client } = fixture();
  client.inspectStoreRelease.mockResolvedValue({
    ...ready,
    release: {
      track: "internal",
      releaseStatus: "draft",
      appIdentifier: "net.example.app",
      versionName: null,
      versionCode: null,
      versionCodeWillIncrement: false,
    },
  });
  await model.check();
  model.review();
  model.setAndroidRelease({ track: "production", releaseStatus: "completed" });
  await vi.waitFor(() => expect(model.getState().phase).toBe("failed"));
  model.acknowledgePublicRelease(true);
  await model.publish();
  expect(client.runStoreRelease).not.toHaveBeenCalled();
});

test("production requires acknowledgment and a matching completed destination", async () => {
  const { model, client } = fixture();
  client.inspectStoreRelease.mockImplementation(async (input) => ({
    ...ready,
    release: {
      ...(input.androidRelease ?? { track: "internal", releaseStatus: "draft" }),
      appIdentifier: "net.example.app",
      versionName: null,
      versionCode: null,
      versionCodeWillIncrement: false,
    },
  }));
  await model.check();
  model.review();
  model.setAndroidRelease({ track: "production", releaseStatus: "completed" });
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  await model.publish();
  expect(client.runStoreRelease).not.toHaveBeenCalled();
  model.acknowledgePublicRelease(true);
  await model.publish();
  expect(client.runStoreRelease).toHaveBeenCalledTimes(1);
  expect(model.getState().phase).toBe("uncertain");
  expect(model.getState().message).toContain("did not confirm");
});

test("rechecks the current workspace when a selected branch is no longer offered", async () => {
  const { model, client, cwd } = fixture();
  await model.check();
  model.setSourceChoice("branch");
  await vi.waitFor(() => expect(model.getState().plan).not.toBeNull());
  model.setBranch("release");
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  client.inspectStoreRelease.mockResolvedValue({
    ...ready,
    source: { ...ready.source, githubConnected: false },
  });
  await model.check();
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  expect(model.getState().sourceChoice).toBe("current-tree");
  expect(model.getState().branch).toBeNull();
  expect(client.inspectStoreRelease).toHaveBeenLastCalledWith({
    cwd,
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(client.runStoreRelease).not.toHaveBeenCalled();
});

test("double submissions and edits are refused synchronously during publishing", async () => {
  const { model, client } = fixture();
  const run = deferred<Awaited<ReturnType<typeof client.runStoreRelease>>>();
  client.runStoreRelease.mockReturnValue(run.promise);
  await model.check();
  model.review();
  const first = model.publish();
  model.review();
  const second = model.publish();
  model.setPlatform("ios");
  model.setTarget("desktop");
  model.open();
  expect(model.getState().phase).toBe("running");
  expect(model.getState().platform).toBe("android");
  expect(model.getState().target).toBe("mobile");
  expect(client.runStoreRelease).toHaveBeenCalledTimes(1);
  run.resolve({ status: "completed", message: "Uploaded" });
  await Promise.all([first, second]);
  expect(model.getState().phase).toBe("done");
  model.open();
  expect(model.getState().phase).toBe("done");
});

test("late inspection cannot overwrite the newly selected store", async () => {
  const { model, client } = fixture();
  const old = deferred<typeof ready>();
  client.inspectStoreRelease.mockReturnValueOnce(old.promise).mockResolvedValueOnce({
    ...ready,
    platform: "ios",
    status: "manual",
    reason: "Use Apple cloud",
    nextStep: "Open the cloud process",
  });
  const check = model.check();
  model.setPlatform("ios");
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
  old.resolve(ready);
  await check;
  expect(model.getState().plan?.platform).toBe("ios");
  expect(model.getState().phase).toBe("blocked");
});

test("reconnecting invalidates an inspection from the previous host connection", async () => {
  const { model, client } = fixture();
  const stale = deferred<typeof ready>();
  client.inspectStoreRelease.mockReset();
  client.inspectStoreRelease
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce({ ...ready, requestId: "fresh" });
  const oldCheck = model.check();
  model.connect(null);
  model.connect(client);
  await model.check();
  expect(model.getState().plan?.requestId).toBe("fresh");
  stale.resolve(ready);
  await oldCheck;
  expect(model.getState().plan?.requestId).toBe("fresh");
});

test("drafts survive checks, errors and store changes without leaking between stores", async () => {
  const { model, client } = fixture();
  model.setDraft("identity", "com.example.demo");
  model.setDraft("credential", '{"client_email":"a@b","private_key":"secret"}');
  client.inspectStoreRelease.mockRejectedValueOnce(new Error("private /host/path secret"));
  await model.check();
  expect(model.getState().message).not.toContain("secret");
  expect(model.getState().drafts.android.identity).toBe("com.example.demo");
  model.setPlatform("ios");
  expect(model.getState().drafts.ios.credential).toBe("");
  model.setPlatform("android");
  expect(model.getState().drafts.android.credential).toContain("secret");
});

test("invalid values never reach the host and successful key saves clear the secret", async () => {
  const { model, client } = fixture();
  await model.saveIdentity("not an app id");
  await model.saveCredential("{wrong");
  expect(client.saveStoreAppIdentity).not.toHaveBeenCalled();
  expect(client.saveStoreCredential).not.toHaveBeenCalled();
  const credential = '{"client_email":"a@b","private_key":"key"}';
  model.setDraft("credential", credential);
  await model.saveCredential(credential);
  expect(model.getState().drafts.android.credential).toBe("");
  expect(model.getState().phase).toBe("ready");
});

test("failed saves retain drafts and duplicate saves are prevented", async () => {
  const { model, client } = fixture();
  const save = deferred<Awaited<ReturnType<typeof client.saveStoreAppIdentity>>>();
  client.saveStoreAppIdentity.mockReturnValue(save.promise);
  model.setDraft("identity", "com.example.demo");
  const first = model.saveIdentity("com.example.demo");
  await model.saveIdentity("com.example.demo");
  model.setPlatform("ios");
  expect(client.saveStoreAppIdentity).toHaveBeenCalledTimes(1);
  expect(model.getState().platform).toBe("android");
  save.resolve({ status: "invalid", message: "No app.json was found" });
  await first;
  expect(model.getState().drafts.android.identity).toBe("com.example.demo");
  expect(model.getState().operationMessage).toBe("No app.json was found");
});

test("known failure can be checked and explicitly retried; lost response stays uncertain", async () => {
  const { model, client } = fixture();
  client.runStoreRelease.mockResolvedValueOnce({ status: "failed", message: "Signing failed" });
  await model.check();
  model.review();
  await model.publish();
  expect(model.getState().phase).toBe("failed");
  model.review();
  await model.publish();
  expect(client.runStoreRelease).toHaveBeenCalledTimes(1);
  await model.check();
  client.runStoreRelease.mockRejectedValueOnce(new Error("timeout"));
  model.review();
  await model.publish();
  expect(model.getState().phase).toBe("uncertain");
  model.open();
  model.review();
  await model.publish();
  expect(model.getState().phase).toBe("uncertain");
  expect(client.runStoreRelease).toHaveBeenCalledTimes(2);
});

test("returning project recalls choices but a different project does not", async () => {
  const { model, client, cwd } = fixture();
  model.setSourceChoice("branch");
  await vi.waitFor(() => expect(model.getState().phase).toBe("blocked"));
  model.setBranch("release");
  await vi.waitFor(() => expect(model.getState().phase).toBe("ready"));
  model.review();
  await model.publish();
  const reopened = createStorePublishModel({ serverId: "host", cwd });
  reopened.connect(client);
  reopened.open();
  await vi.waitFor(() => expect(reopened.getState().phase).toBe("ready"));
  expect(reopened.getState()).toMatchObject({
    branch: "release",
    sourceChoice: "branch",
    published: true,
  });
  const other = fixture().model;
  expect(other.getState()).toMatchObject({
    branch: null,
    sourceChoice: "current-tree",
    published: false,
  });
});

test("only a recipe advertised by the current host plan can be installed", async () => {
  const { model, client } = fixture();
  await model.check();
  await model.install("fastlane-gem");
  expect(client.installStoreTool).not.toHaveBeenCalled();
  client.inspectStoreRelease.mockResolvedValueOnce({
    ...ready,
    status: "manual",
    prerequisites: [
      {
        id: "fastlane",
        label: "Upload tool",
        status: "missing",
        detail: "Missing",
        fix: "Install",
        docUrl: null,
        install: { recipeId: "fastlane-gem", label: "Install", command: "gem install fastlane" },
      },
    ],
  });
  await model.check();
  await model.install("fastlane-gem");
  expect(client.installStoreTool).toHaveBeenCalledTimes(1);
  expect(model.getState().phase).toBe("ready");
});

test("inline validation covers platform formats and required credential fields", () => {
  expect(identityError("android", "com.example.demo")).toBe("");
  expect(identityError("android", "com.example.my-app")).not.toBe("");
  expect(identityError("ios", "com.example.my-app")).toBe("");
  expect(credentialError("android", "[]")).not.toBe("");
  expect(credentialError("ios", '{"key_id":"id","issuer_id":"issuer","key":"key"}')).toBe("");
  expect(credentialError("android", '{"client_email":"a@b"}')).toContain("private_key");
});

test("a publishing completion survives reconnect without leaving the form busy", async () => {
  const { model, client } = fixture();
  const run = deferred<Awaited<ReturnType<typeof client.runStoreRelease>>>();
  client.runStoreRelease.mockReturnValue(run.promise);
  await model.check();
  model.review();
  const publishing = model.publish();
  model.connect(null);
  model.connect(client);
  model.open();
  expect(client.runStoreRelease).toHaveBeenCalledTimes(1);
  run.resolve({ status: "completed", message: "Uploaded" });
  await publishing;
  expect(model.getState().phase).toBe("done");
});

test("execution errors explain recovery without exposing host stderr", () => {
  const message = publishFailureMessage("Gradle build failed at C:/private/secrets key=abc");
  expect(message).toContain("Build failed");
  expect(message).not.toContain("private");
  expect(message).not.toContain("abc");
  expect(publishFailureMessage("token=secret")).not.toContain("secret");
});
