import { expect, test, vi } from "vitest";
import type pino from "pino";
import type { SessionOutboundMessage } from "../../messages.js";
import type { StoreReleaseEnvironment } from "../../features/store-publishing/store-submission/index.js";
import {
  PROBE_TIMEOUT_MS,
  StoreSubmissionError,
} from "../../features/store-publishing/store-submission/index.js";
import { StoreSubmissionSession } from "./session.js";

interface Emitted {
  messages: SessionOutboundMessage[];
}

const appJson = JSON.stringify({ expo: { android: { package: "net.example.app" } } });
const signingGradle = "signingConfigs { release { storeFile file('upload.keystore') } }";

function fakeEnvironment(
  failCommand?: string,
  extraExisting: string[] = [],
  observed?: { command: string; args: string[] }[],
  defaultStdout = "ok",
  platform?: NodeJS.Platform,
): StoreReleaseEnvironment {
  const files = new Map<string, string>([
    ["/proj/app.json", appJson],
    ["/proj/android/app/build.gradle", signingGradle],
  ]);
  const existing = new Set([
    "/proj/android",
    "/proj/android/gradlew",
    "/proj/android/app/build/outputs/bundle/release/app-release.aab",
    "/proj/.amble/store/play-service-account.json",
    ...extraExisting,
  ]);
  return {
    ...(platform ? { platform } : {}),
    async run(command, args) {
      observed?.push({ command, args });
      const isRequestedFailure =
        failCommand &&
        (command.includes(failCommand) ||
          (failCommand === "gradlew" && args.includes("org.gradle.wrapper.GradleWrapperMain")));
      if (isRequestedFailure) {
        return { ok: false, stdout: "", stderr: `${command} exited 1` };
      }
      if (command === "git" && args[0] === "rev-parse") {
        return { ok: true, stdout: "main\n", stderr: "" };
      }
      if (command === "git" && args[0] === "status") {
        return { ok: true, stdout: "", stderr: "" };
      }
      if (command === "git" && args[0] === "rev-list") {
        return { ok: true, stdout: "0\n", stderr: "" };
      }
      return { ok: true, stdout: defaultStdout, stderr: "" };
    },
    readTextFile: (path) => files.get(path) ?? null,
    exists: (path) => existing.has(path),
    env: { ANDROID_HOME: "/sdk" },
    join: (...parts) => parts.join("/"),
    ensureDir: () => {},
    writeTextFile: () => {},
    writeStoreCredential: () => {},
    createTextFile: () => {},
  };
}

function createConsent(granted = false) {
  let allowed = granted;
  return {
    status: vi.fn(async () => ({
      status: allowed ? ("granted" as const) : ("required" as const),
      configHash: "hash",
    })),
    grant: vi.fn(async () => {
      allowed = true;
      return { status: "saved" as const, configHash: "hash" };
    }),
    allows: vi.fn(async () => allowed),
  };
}

function harness(
  failCommand?: string,
  extraExisting: string[] = [],
  defaultStdout?: string,
  platform?: NodeJS.Platform,
) {
  const emitted: Emitted = { messages: [] };
  const observed: { command: string; args: string[] }[] = [];
  const logger = { error: vi.fn() } as unknown as pino.Logger;
  const consent = createConsent();
  const session = new StoreSubmissionSession({
    host: { emit: (message) => emitted.messages.push(message) },
    logger,
    environment: fakeEnvironment(failCommand, extraExisting, observed, defaultStdout, platform),
    projectCodeConsent: consent,
  });
  return { session, emitted, observed, consent };
}

function ownerHarness(isOwner: boolean) {
  const environment = fakeEnvironment();
  const run = vi.fn(environment.run);
  environment.run = run;
  environment.readTextFile = (file) =>
    file === "/proj/amble.publish.json"
      ? JSON.stringify({ scripts: [{ id: "agent", command: "node", args: ["x.mjs"] }] })
      : null;
  const update = vi.fn(async () => {
    if (!isOwner)
      throw new StoreSubmissionError("STORE_SCRIPT_OWNER_REQUIRED", "Only an Owner can.");
  });
  const messages: SessionOutboundMessage[] = [];
  const session = new StoreSubmissionSession({
    environment,
    host: { emit: (message) => messages.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
    ownerScripts: {
      read: async () => ({ version: 1, projectRoot: "/proj", scripts: [], versionBump: null }),
      update,
      isOwner: () => isOwner,
    },
  });
  return { session, messages, run };
}

test("a connection that is not an Owner is refused a script change with a diagnostic", async () => {
  const { session, messages } = ownerHarness(false);
  await session.handleScriptChangeRequest({
    type: "publish.script.save.request",
    requestId: "save",
    cwd: "/proj",
    label: "Mine",
    program: "node",
    args: [],
    desktop: false,
    confirm: true,
  });
  expect(messages).toEqual([
    {
      type: "publish.script.save.response",
      payload: expect.objectContaining({
        status: "failed",
        diagnosticCode: "STORE_SCRIPT_OWNER_REQUIRED",
      }),
    },
  ]);
});

test("a script a project file declares cannot be run by id", async () => {
  const { session, messages, run } = ownerHarness(true);
  await session.handleScriptRunRequest({
    type: "publish.script.run.request",
    requestId: "run",
    cwd: "/proj",
    scriptId: "agent",
    confirm: true,
  });
  expect(run).not.toHaveBeenCalled();
  expect(messages[0]).toMatchObject({
    payload: { status: "failed", diagnosticCode: "STORE_SCRIPT_NOT_ADDED" },
  });
});

test("an older client sees an update notice in place of unadded project scripts", async () => {
  const { session, messages, run } = ownerHarness(true);
  await session.handleScriptListRequest({
    type: "publish.script.list.request",
    requestId: "old",
    cwd: "/proj",
  });
  await session.handleScriptListRequest({
    type: "publish.script.list.request",
    requestId: "new",
    cwd: "/proj",
    includeOwnerScripts: true,
  });
  expect(messages[0]).toMatchObject({
    payload: { scripts: [{ id: "amble-update-required", label: "Update Amble on this device" }] },
  });
  expect(messages[1]).toMatchObject({
    payload: { scripts: [], owner: { canEdit: true, suggestions: [{ id: "agent" }] } },
  });
  await session.handleScriptRunRequest({
    type: "publish.script.run.request",
    requestId: "notice",
    cwd: "/proj",
    scriptId: "amble-update-required",
    confirm: true,
  });
  expect(run).not.toHaveBeenCalled();
});

test("revoked publishing authority prevents project credential writes", async () => {
  const environment = fakeEnvironment();
  const write = vi.fn();
  environment.writeTextFile = write;
  const messages: SessionOutboundMessage[] = [];
  const session = new StoreSubmissionSession({
    environment,
    allowed: () => false,
    host: { emit: (message) => messages.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
  });
  await session.handleIdentityRequest({
    type: "publish.store.identity.request",
    requestId: "identity",
    cwd: "/proj",
    platform: "android",
    identifier: "net.example.changed",
  });
  expect(write).not.toHaveBeenCalled();
  expect(messages).toContainEqual(expect.objectContaining({ type: "rpc_error" }));
});

test("each publishing command rechecks project authority before spawning", async () => {
  const environment = fakeEnvironment();
  const run = vi.fn(environment.run);
  environment.run = run;
  let authorized = true;
  const messages: SessionOutboundMessage[] = [];
  const session = new StoreSubmissionSession({
    environment,
    allowed: () => true,
    host: { emit: (message) => messages.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
  });
  await session.runAuthorized(
    async () => {
      if (!authorized) throw new Error("access_denied");
      authorized = false;
    },
    () =>
      session.handleReleaseRequest({
        type: "publish.store.release.request",
        requestId: "release",
        cwd: "/proj",
        platform: "android",
        sourceChoice: "current-tree",
        confirm: true,
      }),
  );
  expect(run).not.toHaveBeenCalled();
  expect(
    messages.some(
      (message) =>
        message.type === "publish.store.release.response" && message.payload.status === "completed",
    ),
  ).toBe(false);
});

test("runs the planned steps and reports completion", async () => {
  const { session, emitted } = harness();
  await session.handleReleaseRequest({
    type: "publish.store.release.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    confirm: true,
    requestId: "r1",
  });
  expect(emitted.messages).toHaveLength(1);
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.release.response",
    payload: { status: "completed", requestId: "r1" },
  });
});

test("inspection and catalog never execute config until the Owner grants consent", async () => {
  const { session, emitted, observed, consent } = harness(
    undefined,
    ["/proj/app.config.js"],
    appJson,
  );
  const inspect = {
    type: "publish.store.inspect.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    requestId: "inspect",
  } as const;
  const catalog = {
    type: "publish.store.actions.list.request",
    cwd: "/proj",
    requestId: "catalog",
  } as const;
  await session.handleInspectRequest(inspect);
  await session.handleActionsListRequest(catalog);
  expect(observed.some(({ command }) => command === "npx")).toBe(false);
  expect(emitted.messages[0]).toMatchObject({
    payload: {
      status: "manual",
      configurationExecutionRequired: true,
      projectCodeConsent: { status: "required", configHash: "hash" },
    },
  });
  expect(emitted.messages[1]).toMatchObject({
    payload: { configurationExecutionRequired: true },
  });
  // A request carrying `allowProjectCode` is refused at the host without a grant.
  await session.handleInspectRequest({ ...inspect, allowProjectCode: true });
  await session.handleActionsListRequest({ ...catalog, allowProjectCode: true });
  expect(observed.filter(({ command }) => command === "npx")).toHaveLength(0);
  expect(emitted.messages[2]).toMatchObject({
    type: "rpc_error",
    payload: { code: "STORE_PROJECT_CODE_CONSENT_REQUIRED" },
  });
  expect(emitted.messages[3]).toMatchObject({
    type: "rpc_error",
    payload: { code: "STORE_PROJECT_CODE_CONSENT_REQUIRED" },
  });
  await session.handleProjectCodeConsentRequest({
    type: "publish.store.project_code.consent.request",
    cwd: "/proj",
    configHash: "hash",
    confirm: true,
    requestId: "consent",
  });
  expect(consent.grant).toHaveBeenCalledWith("/proj", "hash");
  await session.handleInspectRequest({ ...inspect, allowProjectCode: true });
  await session.handleActionsListRequest({ ...catalog, allowProjectCode: true });
  expect(observed.filter(({ command }) => command === "npx")).toHaveLength(2);
  expect(emitted.messages[5]).toMatchObject({ payload: { status: "ready" } });
  await session.handleInspectRequest(inspect);
  await session.handleActionsListRequest(catalog);
  expect(observed.filter(({ command }) => command === "npx")).toHaveLength(2);
});

test("a changed configuration hash asks again and is refused until re-approved", async () => {
  const { session, emitted, observed, consent } = harness(
    undefined,
    ["/proj/app.config.js"],
    appJson,
  );
  consent.status.mockResolvedValue({ status: "stale", configHash: "new-hash" });
  await session.handleInspectRequest({
    type: "publish.store.inspect.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    allowProjectCode: true,
    requestId: "inspect",
  });
  expect(observed.some(({ command }) => command === "npx")).toBe(false);
  expect(emitted.messages[0]).toMatchObject({
    type: "rpc_error",
    payload: { code: "STORE_PROJECT_CODE_CONSENT_REQUIRED" },
  });
});

test("a non-Owner cannot grant configuration consent", async () => {
  const messages: SessionOutboundMessage[] = [];
  const session = new StoreSubmissionSession({
    host: { emit: (message) => messages.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
    environment: fakeEnvironment(),
    projectCodeConsent: {
      status: async () => ({ status: "required", configHash: "hash" }),
      grant: async () => {
        throw new StoreSubmissionError(
          "STORE_PROJECT_CODE_CONSENT_OWNER_REQUIRED",
          "Only an Owner can.",
        );
      },
      allows: async () => false,
    },
  });
  await session.handleProjectCodeConsentRequest({
    type: "publish.store.project_code.consent.request",
    cwd: "/proj",
    configHash: "hash",
    confirm: true,
    requestId: "consent",
  });
  expect(messages[0]).toMatchObject({
    type: "rpc_error",
    payload: { code: "STORE_PROJECT_CODE_CONSENT_OWNER_REQUIRED" },
  });
});

test("an inspection bounds its probes without bounding the release it then runs", async () => {
  const calls: Array<{ command: string; args: string[]; timeoutMs: number | undefined }> = [];
  const emitted: SessionOutboundMessage[] = [];
  const base = fakeEnvironment();
  const session = new StoreSubmissionSession({
    host: { emit: (message) => emitted.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
    environment: {
      ...base,
      async run(command, args, cwd, envOverlay, timeoutMs) {
        calls.push({ command, args, timeoutMs });
        return base.run(command, args, cwd, envOverlay);
      },
    },
  });

  await session.handleInspectRequest({
    type: "publish.store.inspect.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    requestId: "r1",
  });
  // Git state, the Expo identity, fastlane and the Android toolchain are all probes.
  expect(calls.length).toBeGreaterThanOrEqual(4);
  for (const call of calls) {
    expect(call.timeoutMs).toBe(PROBE_TIMEOUT_MS);
  }

  calls.length = 0;
  emitted.length = 0;
  await session.handleReleaseRequest({
    type: "publish.store.release.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    confirm: true,
    requestId: "r2",
  });
  expect(emitted[0]).toMatchObject({
    type: "publish.store.release.response",
    payload: { status: "completed" },
  });
  // The Gradle build and the upload are work, not probes: they keep the full release
  // budget, which the environment supplies when no timeout is passed.
  const buildSteps = calls.filter(
    (call) =>
      call.command === "./gradlew" ||
      call.args.some((arg) => arg.includes("GradleWrapperMain") || arg === "supply"),
  );
  expect(buildSteps).toHaveLength(2);
  for (const call of buildSteps) {
    expect(call.timeoutMs).toBeUndefined();
  }
});

test("forwards the selected Android track and release status through run", async () => {
  const { session, emitted, observed } = harness();
  await session.handleReleaseRequest({
    type: "publish.store.release.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    androidRelease: { track: "production", releaseStatus: "completed" },
    confirm: true,
    requestId: "r1-track",
  });
  const upload = observed.find((entry) => entry.args[0] === "supply");
  expect(upload?.args).toContain("production");
  expect(upload?.args).toContain("completed");
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.release.response",
    payload: { androidRelease: { track: "production", releaseStatus: "completed" } },
  });
});

test("reports a blocker instead of running any step", async () => {
  const { session, emitted } = harness("fastlane");
  await session.handleReleaseRequest({
    type: "publish.store.release.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    confirm: true,
    requestId: "r2",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.release.response",
    payload: { status: "failed", requestId: "r2" },
  });
  const payload = (emitted.messages[0] as { payload: { message: string } }).payload;
  expect(payload.message).toContain("fastlane");
});

test("names the failing step when a command fails", async () => {
  const { session, emitted } = harness("gradlew");
  await session.handleReleaseRequest({
    type: "publish.store.release.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    confirm: true,
    requestId: "r3",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; message: string } }).payload;
  expect(payload.status).toBe("failed");
  expect(payload.message).toContain("Build a signed Android release");
});

test("rejects a request without a project folder", async () => {
  const { session, emitted } = harness();
  await session.handleInspectRequest({
    type: "publish.store.inspect.request",
    platform: "android",
    sourceChoice: "current-tree",
    requestId: "r4",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "rpc_error",
    payload: { code: "store_submission_failed", requestId: "r4" },
  });
});

test("returns the ready plan for inspection", async () => {
  const { session, emitted } = harness();
  await session.handleInspectRequest({
    type: "publish.store.inspect.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    requestId: "r5",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; steps: unknown[] } })
    .payload;
  expect(payload.status).toBe("ready");
  expect(payload.steps.length).toBeGreaterThan(0);
});

test("installs a whitelisted tool and reports completion", async () => {
  const { session, emitted } = harness();
  await session.handleInstallRequest({
    type: "publish.store.install.request",
    cwd: "/proj",
    recipeId: "fastlane-gem",
    confirm: true,
    requestId: "r6",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.install.response",
    payload: { recipeId: "fastlane-gem", status: "completed", requestId: "r6" },
  });
});

test("reports a failed install with the command output", async () => {
  const { session, emitted } = harness("gem");
  await session.handleInstallRequest({
    type: "publish.store.install.request",
    cwd: "/proj",
    recipeId: "fastlane-gem",
    confirm: true,
    requestId: "r7",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; message: string } }).payload;
  expect(payload.status).toBe("failed");
  expect(payload.message).toContain("gem exited 1");
});

test("saves a pasted credential to the project and reports it", async () => {
  const { session, emitted } = harness();
  await session.handleCredentialRequest({
    type: "publish.store.credential.request",
    cwd: "/proj",
    platform: "android",
    credential: JSON.stringify({ client_email: "a@b", private_key: "k" }),
    requestId: "r8",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.credential.response",
    payload: { platform: "android", status: "saved", requestId: "r8" },
  });
  const payload = (emitted.messages[0] as { payload: { message: string } }).payload;
  expect(payload.message).toContain("never uploaded");
});

test("revoked publishing authority never reaches private credential storage", async () => {
  const environment = fakeEnvironment();
  const write = vi.fn();
  environment.writeStoreCredential = write;
  const messages: SessionOutboundMessage[] = [];
  const session = new StoreSubmissionSession({
    environment,
    allowed: () => false,
    host: { emit: (message) => messages.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
  });
  await session.handleCredentialRequest({
    type: "publish.store.credential.request",
    requestId: "revoked-secret",
    cwd: "/proj",
    platform: "android",
    credential: JSON.stringify({
      client_email: "synthetic@example.test",
      private_key: "synthetic",
    }),
  });
  expect(write).not.toHaveBeenCalled();
  expect(messages).toContainEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "access_denied" }),
    }),
  );
});

test("writes a requested app identity to app.json", async () => {
  const { session, emitted } = harness();
  await session.handleIdentityRequest({
    type: "publish.store.identity.request",
    cwd: "/proj",
    platform: "android",
    identifier: "com.example.demo",
    requestId: "r9",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.identity.response",
    payload: { platform: "android", status: "saved", requestId: "r9" },
  });
  const payload = (emitted.messages[0] as { payload: { message: string } }).payload;
  expect(payload.message).toContain("expo.android.package");
});

test("rejects an app identity that is not a reverse-DNS name", async () => {
  const { session, emitted } = harness();
  await session.handleIdentityRequest({
    type: "publish.store.identity.request",
    cwd: "/proj",
    platform: "ios",
    identifier: "demo",
    requestId: "r10",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.identity.response",
    payload: { platform: "ios", status: "invalid", requestId: "r10" },
  });
});

test("runs a curated fastlane action and reports the registry version", async () => {
  const { session, emitted } = harness();
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "android.supply",
    parameters: { track: "internal", releaseStatus: "draft" },
    confirm: true,
    requestId: "a1",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.action.response",
    payload: { actionId: "android.supply", status: "completed", requestId: "a1" },
  });
  const payload = (emitted.messages[0] as { payload: { registryVersion: number } }).payload;
  expect(payload.registryVersion).toBeGreaterThan(0);
});

test("a read-only action reports the value it read, not just that it finished", async () => {
  const { session, emitted } = harness(undefined, [], "Reading version codes\n\n[41, 42, 43]\n");
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "android.track_version_codes",
    parameters: { track: "internal" },
    confirm: true,
    requestId: "a5",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; value?: string } }).payload;
  expect(payload.status).toBe("completed");
  expect(payload.value).toBe("[41, 42, 43]");
});

test("an upload reports no value, so its output is never mistaken for one", async () => {
  const { session, emitted } = harness();
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "android.supply",
    parameters: { track: "internal", releaseStatus: "draft" },
    confirm: true,
    requestId: "a6",
  });
  const payload = (emitted.messages[0] as { payload: { value?: string } }).payload;
  expect(payload.value).toBeUndefined();
});

test("the catalog names what this project still needs before an action can run", async () => {
  // match is only ready on a Mac.
  const { session, emitted } = harness(undefined, [], undefined, "darwin");
  await session.handleActionsListRequest({
    type: "publish.store.actions.list.request",
    cwd: "/proj",
    requestId: "c2",
  });
  const payload = (
    emitted.messages[0] as { payload: { actions: { id: string; unmet?: string }[] } }
  ).payload;
  const unmet = new Map(payload.actions.map((entry) => [entry.id, entry.unmet]));
  // The bundle, the Play key and the native project are all present here.
  expect(unmet.get("android.supply")).toBeUndefined();
  // Nothing in this project has an App Store Connect key.
  expect(unmet.get("ios.deliver")).toMatch(/App Store Connect API key/);
  // match has no certificates repository and no match password here.
  expect(unmet.get("ios.match")).toMatch(/certificates repository|match password/);
});

test("the catalog carries no readiness for a request without a project", async () => {
  const { session, emitted } = harness();
  await session.handleActionsListRequest({
    type: "publish.store.actions.list.request",
    requestId: "c3",
  });
  const payload = (emitted.messages[0] as { payload: { actions: { unmet?: string }[] } }).payload;
  expect(payload.actions.every((entry) => entry.unmet === undefined)).toBe(true);
});

test("refuses a publish target this host has not wired", async () => {
  const { session, emitted } = harness();
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "desktop",
    actionId: "android.supply",
    parameters: { track: "internal", releaseStatus: "draft" },
    confirm: true,
    requestId: "a2",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.action.response",
    payload: { status: "failed", requestId: "a2" },
  });
});

test("refuses a parameter the action does not declare", async () => {
  const { session, emitted } = harness();
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "android.track_version_codes",
    parameters: { track: "internal", submitForReview: true },
    confirm: true,
    requestId: "a3",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; message: string } }).payload;
  expect(payload.status).toBe("failed");
  expect(payload.message).toContain("does not accept");
});

test("refuses a release in a project that ships a fastlane lane", async () => {
  const { session, emitted } = harness(undefined, ["/proj/Fastfile"]);
  await session.handleReleaseRequest({
    type: "publish.store.release.request",
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    confirm: true,
    requestId: "lane2",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "rpc_error",
    payload: { code: "store_submission_failed", requestId: "lane2" },
  });
  const payload = (emitted.messages[0] as { payload: { error: string } }).payload;
  expect(payload.error).toContain("fastlane lane");
});

test("refuses an action in a project that ships a fastlane lane", async () => {
  const { session, emitted } = harness(undefined, ["/proj/Fastfile"]);
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "android.supply",
    parameters: { track: "internal", releaseStatus: "draft" },
    confirm: true,
    requestId: "lane1",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; message: string } }).payload;
  expect(payload.status).toBe("failed");
  expect(payload.message).toContain("fastlane lane");
});

test("reports a missing signing repository for match", async () => {
  const { session, emitted } = harness(undefined, [], undefined, "darwin");
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "ios.match",
    confirm: true,
    requestId: "a4",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; message: string } }).payload;
  expect(payload.status).toBe("failed");
  expect(payload.message).toContain("signing repository");
});

test("lists the curated action catalog with its required parameters", async () => {
  const { session, emitted } = harness();
  await session.handleActionsListRequest({
    type: "publish.store.actions.list.request",
    requestId: "c1",
  });
  const payload = (
    emitted.messages[0] as {
      payload: {
        registryVersion: number;
        actions: {
          id: string;
          requiredParameters: string[];
          group: string;
          platform?: string;
        }[];
      };
    }
  ).payload;
  expect(payload.registryVersion).toBeGreaterThan(0);
  const supply = payload.actions.find((action) => action.id === "android.supply");
  expect(supply?.requiredParameters).toEqual(["track", "releaseStatus"]);
  expect(supply?.group).toBe("Upload");
  expect(supply?.platform).toBe("android");
  expect(payload.actions.find((action) => action.id === "screenshots.frame")?.platform).toBe("any");
});

test("saves a signing credential", async () => {
  const { session, emitted } = harness();
  await session.handleSigningCredentialRequest({
    type: "publish.store.signing_credential.request",
    cwd: "/proj",
    kind: "match-password",
    credential: "secret",
    requestId: "s1",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.store.signing_credential.response",
    payload: { kind: "match-password", status: "saved", requestId: "s1" },
  });
});

test("lists no scripts when the project declares none", async () => {
  const { session, emitted } = harness();
  await session.handleScriptListRequest({
    type: "publish.script.list.request",
    cwd: "/proj",
    requestId: "s2",
  });
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.script.list.response",
    payload: { scripts: [], requestId: "s2" },
  });
});

test("explains a project with no desktop configuration", async () => {
  const { session, emitted } = harness();
  await session.handleDesktopInspectRequest({
    type: "publish.desktop.inspect.request",
    cwd: "/proj",
    requestId: "s3",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; reason: string } }).payload;
  expect(payload.status).toBe("manual");
  expect(payload.reason).toContain("electron-builder");
});

test("passes desktop build options to the runner", async () => {
  const { session, emitted, observed } = harness(undefined, ["/proj/electron-builder.yml"]);
  await session.handleDesktopRunRequest({
    type: "publish.desktop.run.request",
    cwd: "/proj",
    targets: ["win"],
    signing: "skip",
    destination: "local",
    confirm: true,
    requestId: "d1",
  });
  const call = observed.find((item) => item.command === "npx");
  expect(call?.args).toEqual([
    "--no-install",
    "electron-builder",
    "--win",
    "--publish",
    "never",
    "-c.forceCodeSigning=false",
  ]);
  expect(emitted.messages[0]).toMatchObject({
    type: "publish.desktop.run.response",
    payload: { status: "completed" },
  });
});

test("reports web providers and refuses a deploy without a token", async () => {
  const { session, emitted } = harness();
  await session.handleWebInspectRequest({
    type: "publish.web.inspect.request",
    cwd: "/proj",
    requestId: "w1",
  });
  const payload = (
    emitted.messages[0] as { payload: { providers: { id: string; canDeploy: boolean }[] } }
  ).payload;
  expect(payload.providers.map((provider) => provider.id)).toEqual([
    "vercel",
    "netlify",
    "railway",
    "replit",
  ]);
  expect(payload.providers.every((provider) => !provider.canDeploy)).toBe(true);

  await session.handleWebRunRequest({
    type: "publish.web.run.request",
    cwd: "/proj",
    provider: "vercel",
    confirm: true,
    requestId: "w2",
  });
  expect(emitted.messages[1]).toMatchObject({
    type: "publish.web.run.response",
    payload: {
      provider: "vercel",
      status: "failed",
      url: null,
      diagnosticCode: "STORE_SUBMISSION_NOT_READY",
    },
  });
});

test("CLI-account deployment and setup fail closed when the host has no account authority", async () => {
  const { session, emitted, observed } = harness();
  await session.handleWebRunRequest({
    type: "publish.web.run.request",
    cwd: "/proj",
    provider: "vercel",
    useCliConnection: true,
    confirm: true,
    requestId: "native-denied",
  });
  await session.handleWebSetupRequest({
    type: "publish.web.setup.request",
    cwd: "/proj",
    provider: "vercel",
    action: "login",
    confirm: true,
    requestId: "setup-unavailable",
  });
  expect(observed).toEqual([]);
  expect(emitted.messages[0]).toMatchObject({
    payload: { status: "failed", diagnosticCode: "STORE_WEB_SETUP_DENIED" },
  });
  expect(emitted.messages[1]).toMatchObject({
    payload: { status: "failed", terminalId: null, diagnosticCode: "STORE_SUBMISSION_NOT_READY" },
  });
});

test("account inspection does not deliver new facts when access is revoked during its probe", async () => {
  let allowed = true;
  const emitted: SessionOutboundMessage[] = [];
  const environment = fakeEnvironment();
  environment.homeDir = "/host-home";
  environment.run = vi.fn(async () => {
    allowed = false;
    return { ok: true, stdout: "owner", stderr: "" };
  });
  const session = new StoreSubmissionSession({
    host: { emit: (message) => emitted.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
    environment,
    webSetup: {
      allowed: () => allowed,
      workspaceForCwd: async () => "workspace",
      terminals: { createTerminal: vi.fn(), killTerminal: vi.fn() },
    },
  });
  await session.handleWebInspectRequest({
    type: "publish.web.inspect.request",
    cwd: "/proj",
    includeCliConnection: true,
    requestId: "revoked-inspect",
  });
  expect(emitted).toHaveLength(1);
  expect(emitted[0].type).not.toBe("publish.web.inspect.response");
  expect(JSON.stringify(emitted[0])).toContain("STORE_WEB_SETUP_DENIED");
  session.dispose();
});

test("lists the screenshot scaffolding and writes one file", async () => {
  const { session, emitted } = harness();
  await session.handleScaffoldInspectRequest({
    type: "publish.scaffold.inspect.request",
    cwd: "/proj",
    requestId: "s4",
  });
  const inspectPayload = (emitted.messages[0] as { payload: { items: { id: string }[] } }).payload;
  expect(inspectPayload.items.map((item) => item.id)).toContain("ios-snapfile");

  await session.handleScaffoldWriteRequest({
    type: "publish.scaffold.write.request",
    cwd: "/proj",
    scaffoldId: "ios-snapfile",
    confirm: true,
    requestId: "s5",
  });
  expect(emitted.messages[1]).toMatchObject({
    type: "publish.scaffold.write.response",
    payload: { scaffoldId: "ios-snapfile", status: "written", requestId: "s5" },
  });
});

test("reports a safe failed action without command output", async () => {
  const { session, emitted } = harness("fastlane");
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "android.supply",
    parameters: { track: "internal", releaseStatus: "draft" },
    confirm: true,
    requestId: "a5",
  });
  const payload = (emitted.messages[0] as { payload: { status: string; message: string } }).payload;
  expect(payload.status).toBe("failed");
  expect(payload.message).not.toContain("fastlane exited 1");
  expect(emitted.messages[0]).toMatchObject({ payload: { code: "STORE_FASTLANE_FAILED" } });
});
