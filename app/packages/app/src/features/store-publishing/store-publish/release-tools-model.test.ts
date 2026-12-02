import { expect, test, vi } from "vitest";
import { createToolRecoveryStore } from "./release-tools-recovery";
import {
  createReleaseToolsModel,
  EMPTY_TOOL_DRAFT,
  toolParameters,
  type ReleaseToolsClient,
} from "./release-tools-model";

function client(): ReleaseToolsClient {
  return {
    listStoreActions: vi.fn(async () => ({ actions: [] })),
    inspectScreenshotScaffolds: vi.fn(async () => ({ items: [] })),
    runStoreAction: vi.fn(async () => ({ status: "completed", message: "ok" })),
    writeScreenshotScaffold: vi.fn(async () => ({ status: "written", message: "ok" })),
    saveStoreSigningCredential: vi.fn(async () => ({ status: "saved", message: "ok" })),
    grantStoreProjectCodeConsent: vi.fn(async () => ({
      status: "saved" as const,
      configHash: "hash",
      message: "ok",
    })),
  };
}

test("catalog evaluates configuration once on opening and keeps hidden refreshes static", async () => {
  const api = client();
  vi.mocked(api.listStoreActions).mockImplementation(async (input) => ({
    actions: [],
    configurationExecutionRequired: !input.allowProjectCode,
  }));
  const model = createReleaseToolsModel("/project");
  model.connect(api);
  await vi.waitFor(() => expect(model.getState().loading).toBe(false));
  expect(api.listStoreActions).toHaveBeenLastCalledWith({ cwd: "/project", catalogVersion: 2 });
  model.setVisible(true);
  model.setVisible(true);
  await vi.waitFor(() => expect(model.getState().loading).toBe(false));
  expect(api.listStoreActions).toHaveBeenLastCalledWith({
    cwd: "/project",
    catalogVersion: 2,
    allowProjectCode: true,
  });
  expect(api.listStoreActions).toHaveBeenCalledTimes(2);
  await model.refresh();
  expect(vi.mocked(api.listStoreActions).mock.calls.at(-1)?.[0].allowProjectCode).toBe(true);
  model.setVisible(false);
  await model.refresh();
  expect(api.listStoreActions).toHaveBeenLastCalledWith({ cwd: "/project", catalogVersion: 2 });
  model.connect(null);
  model.connect(api);
  await vi.waitFor(() => expect(model.getState().loading).toBe(false));
  expect(api.listStoreActions).toHaveBeenLastCalledWith({ cwd: "/project", catalogVersion: 2 });
});

test("legacy hosts receive catalog inspection only when the tools page is open", async () => {
  const api = client();
  const model = createReleaseToolsModel("/project");
  model.connect(api, false);
  await model.refresh();
  expect(api.listStoreActions).not.toHaveBeenCalled();
  model.setVisible(true);
  await vi.waitFor(() => expect(model.getState().loading).toBe(false));
  expect(api.listStoreActions).toHaveBeenCalledOnce();
  expect(api.listStoreActions).toHaveBeenCalledWith({
    cwd: "/project",
    catalogVersion: 2,
    allowProjectCode: true,
  });
  model.setVisible(false);
  await model.refresh();
  expect(api.listStoreActions).toHaveBeenCalledOnce();
});

test("reopening tools and replacing a visible connection each refresh once, retaining drafts", async () => {
  const api = client();
  const model = createReleaseToolsModel("/project");
  model.connect(api);
  model.setVisible(true);
  await vi.waitFor(() => expect(model.getState().loading).toBe(false));
  model.setDraft("android.supply", { track: "alpha" });
  model.setVisible(false);
  model.setVisible(true);
  model.setVisible(true);
  await vi.waitFor(() => expect(model.getState().loading).toBe(false));
  expect(api.listStoreActions).toHaveBeenCalledTimes(3);
  const replacement = client();
  model.connect(replacement);
  await vi.waitFor(() => expect(model.getState().loading).toBe(false));
  expect(replacement.listStoreActions).toHaveBeenCalledExactlyOnceWith({
    cwd: "/project",
    catalogVersion: 2,
    allowProjectCode: true,
  });
  expect(model.getState().drafts["android.supply"]?.track).toBe("alpha");
});

test("draft options and tracks belong to one action", () => {
  const model = createReleaseToolsModel("/project");
  model.setOption("ios.snapshot", "locales", ["fr-FR"]);
  model.setDraft("android.supply", { track: "production" });
  expect(model.getState().drafts["android.screengrab"]).toBeUndefined();
  expect(model.getState().drafts["android.track_version_codes"]).toBeUndefined();
  expect(model.getState().drafts["ios.snapshot"]?.options.locales).toEqual(["fr-FR"]);
});

test("unknown upload remains blocked until explicit destination recheck", async () => {
  const api = client();
  vi.mocked(api.runStoreAction).mockRejectedValue(new Error("lost response"));
  const model = createReleaseToolsModel("/project");
  model.connect(api);
  await model.refresh();
  await model.run("android.supply", { track: "internal", releaseStatus: "draft" });
  model.setGroup("Screenshots");
  model.setGroup("Upload");
  await model.run("android.supply", { track: "internal", releaseStatus: "draft" });
  expect(api.runStoreAction).toHaveBeenCalledTimes(1);
  expect(model.getState().results["android.supply"]?.status).toBe("unknown");
  model.recheck("android.supply");
  expect(model.getState().results["android.supply"]).toBeUndefined();
});

test("superseded inspection cannot show the previous connection's readiness", async () => {
  const old = client();
  const current = client();
  let resolve!: (value: { actions: [] }) => void;
  vi.mocked(old.listStoreActions).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const model = createReleaseToolsModel("/project");
  model.connect(old);
  model.connect(current);
  await model.refresh();
  resolve({ actions: [] });
  await Promise.resolve();
  await Promise.resolve();
  expect(model.getState().connected).toBe(true);
  expect(model.getState().loading).toBe(false);
  expect(model.getState().catalog).toEqual([]);
});

test("a connection change during an upload reports unknown and never echoes stderr", async () => {
  const api = client();
  let resolve!: (value: { status: string; message: string; value: string }) => void;
  vi.mocked(api.runStoreAction).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const model = createReleaseToolsModel("/project");
  model.connect(api);
  await model.refresh();
  const run = model.run("ios.deliver", {});
  model.connect(client());
  resolve({ status: "failed", message: "PRIVATE KEY", value: "secret" });
  await run;
  expect(model.getState().results["ios.deliver"]).toMatchObject({ status: "unknown", value: "" });
  expect(JSON.stringify(model.getState())).not.toContain("PRIVATE KEY");
});

test("mutations serialize synchronously and disposal ignores late updates", async () => {
  const api = client();
  let resolve!: (value: { status: string; message: string }) => void;
  vi.mocked(api.runStoreAction).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const model = createReleaseToolsModel("/project");
  model.connect(api);
  await model.refresh();
  const first = model.run("android.supply", {});
  await model.run("ios.deliver", {});
  expect(api.runStoreAction).toHaveBeenCalledTimes(1);
  model.dispose();
  resolve({ status: "completed", message: "ok" });
  await first;
  expect(model.getState().results).toEqual({});
});

test("schema bounds and locale traversal validate the current draft", () => {
  expect(
    toolParameters(
      ["locales"],
      { ...EMPTY_TOOL_DRAFT, options: { locales: ["../../../outside"] } },
      "android",
    ).error,
  ).toBeTruthy();
  expect(
    toolParameters(
      ["devices"],
      { ...EMPTY_TOOL_DRAFT, options: { devices: Array(21).fill("iPhone") } },
      "ios",
    ).error,
  ).toBeTruthy();
  expect(toolParameters(["screenshotPlatform"], EMPTY_TOOL_DRAFT, "android").parameters).toEqual({
    screenshotPlatform: "android",
  });
});

test("saved signing secrets clear while failed drafts remain", async () => {
  const api = client();
  const model = createReleaseToolsModel("/project");
  model.connect(api);
  await model.refresh();
  model.setSigningPassword("secret");
  await model.saveSigning("match-password");
  expect(model.getState().signingPassword).toBe("");
  vi.mocked(api.saveStoreSigningCredential).mockResolvedValue({
    status: "invalid",
    message: "raw",
  });
  model.setSigningRepo("invalid-json");
  await model.saveSigning("signing-repo");
  expect(model.getState().signingRepo).toBe("invalid-json");
});

test("unconfirmed runs survive switching host/project and contain no secret drafts", async () => {
  const store = createToolRecoveryStore();
  const api = client();
  vi.mocked(api.runStoreAction).mockRejectedValue(new Error("lost response"));
  const old = createReleaseToolsModel("/project", store.scope("host", "/project"));
  old.connect(api);
  await old.refresh();
  old.setSigningPassword("do-not-retain");
  await old.run("ios.deliver", {});
  old.dispose();
  const other = createReleaseToolsModel("/project", store.scope("different-host", "/project"));
  expect(other.getState().results).toEqual({});
  const reopened = createReleaseToolsModel("/project", store.scope("host", "/project"));
  reopened.connect(api);
  await reopened.refresh();
  expect(reopened.getState().results["ios.deliver"]?.status).toBe("unknown");
  expect(reopened.getState().signingPassword).toBe("");
  await reopened.run("ios.deliver", {});
  expect(api.runStoreAction).toHaveBeenCalledTimes(1);
  reopened.recheck("ios.deliver");
  expect(store.scope("host", "/project").pending()).toEqual([]);
});

test("switching projects during an in-flight run retains its uncertainty", async () => {
  const store = createToolRecoveryStore();
  const api = client();
  let resolve!: (value: { status: string; message: string }) => void;
  vi.mocked(api.runStoreAction).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const old = createReleaseToolsModel("/project", store.scope("host", "/project"));
  old.connect(api);
  await old.refresh();
  const run = old.run("android.supply", {});
  old.dispose();
  expect(
    createReleaseToolsModel("/project", store.scope("host", "/project")).getState().results[
      "android.supply"
    ]?.status,
  ).toBe("unknown");
  const reopened = createReleaseToolsModel("/project", store.scope("host", "/project"));
  reopened.connect(api);
  reopened.recheck("android.supply");
  expect(reopened.getState().pendingRuns["android.supply"]).toBe(true);
  expect(reopened.getState().results["android.supply"]?.status).toBe("unknown");
  resolve({ status: "completed", message: "completed" });
  await run;
  expect(store.scope("host", "/project").pending()).toEqual([]);
  expect(reopened.getState().results["android.supply"]).toBeUndefined();
});

test("fixed missing-input guidance is retained without displaying failure stderr", async () => {
  const api = client();
  vi.mocked(api.runStoreAction).mockResolvedValue({
    status: "failed",
    message: "SECRET stderr",
    code: "STORE_SUBMISSION_NOT_READY",
    nextStep: "Capture screenshots for iOS first.",
  });
  const model = createReleaseToolsModel("/project");
  model.connect(api);
  await model.refresh();
  await model.run("screenshots.frame", {});
  expect(model.getState().results["screenshots.frame"]?.message).toBe(
    "Capture screenshots for iOS first.",
  );
  expect(JSON.stringify(model.getState())).not.toContain("SECRET");
});

test("hidden tester drafts are preserved while only supported parameters are submitted", () => {
  const draft = {
    track: "internal" as const,
    releaseStatus: "draft" as const,
    options: { testers: ["one@example.com"], groups: ["QA"] },
  };
  expect(toolParameters(["groups", "changelog"], draft, "ios").error).toContain("What to Test");
  const ready = { ...draft, options: { ...draft.options, changelog: "Test the home screen" } };
  expect(toolParameters(["groups", "changelog"], ready, "ios").parameters).toEqual({
    groups: ["QA"],
    changelog: "Test the home screen",
  });
  expect(ready.options.testers).toEqual(["one@example.com"]);
});

test("two mounted models for the same host/project share the duplicate-run guard", async () => {
  const store = createToolRecoveryStore();
  const api = client();
  let resolve!: (value: { status: string; message: string }) => void;
  vi.mocked(api.runStoreAction).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const a = createReleaseToolsModel("/project", store.scope("host", "/project"));
  const b = createReleaseToolsModel("/project", store.scope("host", "/project"));
  a.connect(api);
  b.connect(api);
  await a.refresh();
  await b.refresh();
  const run = a.run("ios.deliver", {});
  expect(b.getState().pendingRuns["ios.deliver"]).toBe(true);
  expect(b.getState().results["ios.deliver"]?.status).toBe("unknown");
  await b.run("ios.deliver", {});
  expect(api.runStoreAction).toHaveBeenCalledTimes(1);
  b.recheck("ios.deliver");
  expect(store.scope("host", "/project").pending()).toEqual(["ios.deliver"]);
  resolve({ status: "completed", message: "done" });
  await run;
  expect(b.getState().results["ios.deliver"]).toBeUndefined();
  a.dispose();
  b.dispose();
});
