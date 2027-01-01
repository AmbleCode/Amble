import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { ACPAgentClient } from "../acp-agent.js";
import { AgentManager } from "../../agent-manager.js";
import { CopilotACPAgentClient } from "../copilot-acp-agent.js";
import * as launchConfig from "../../provider-launch-config.js";
import type {
  AgentSession,
  AgentSessionConfig,
  AgentPersistenceHandle,
  AgentStreamEvent,
} from "../../agent-sdk-types.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import {
  copilotAccountEnv,
  copilotCliIdentity,
  copilotHomeKey,
  createCopilotContinuationResolver,
  copilotNativeFailure,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

test("Copilot account failures distinguish usage exhaustion from rate limits without exposing native details", () => {
  expect(copilotNativeFailure("429 rate limit private-secret").message).toContain("rate limit");
  expect(copilotNativeFailure("usage_limit_reached private-secret").message).toContain(
    "usage limit",
  );
  expect(copilotNativeFailure("401 unauthorized private-secret").message).toContain(
    "authentication failed",
  );
  expect(copilotNativeFailure("429 rate limit private-secret").message).not.toContain(
    "private-secret",
  );
});

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await realpath(await createTempDir("amble-copilot-account-", { cleanup: "manual" }));
  roots.push(root);
  const home = path.join(root, "origin"),
    selected = path.join(root, "selected"),
    cwd = path.join(root, "project");
  const sessionId = randomUUID();
  const directory = path.join(home, "session-state", sessionId),
    filename = path.join(directory, "events.jsonl");
  await Promise.all([mkdir(directory, { recursive: true }), mkdir(selected), mkdir(cwd)]);
  const record = { type: "session.start", data: { sessionId, context: { cwd } } };
  await writeFile(
    filename,
    JSON.stringify(record) +
      "\n" +
      JSON.stringify({ type: "user.message", data: { content: "retained original history" } }) +
      "\n",
  );
  await writeFile(path.join(directory, "workspace.yaml"), JSON.stringify({ id: sessionId, cwd }));
  return {
    root,
    home,
    selected,
    cwd,
    sessionId,
    directory,
    filename,
    record,
    resolve: createCopilotContinuationResolver(() => [home, selected]),
    input: { homeKey: copilotHomeKey(home), sessionId, cwd, selectedHome: home },
  };
}

test("native same-home reopen checks exact identity/project and leaves original events unchanged", async () => {
  const f = await fixture();
  const before = await readFile(f.filename, "utf8");
  expect(await f.resolve(f.input)).toEqual({ home: f.home, path: f.filename });
  expect(await readFile(f.filename, "utf8")).toBe(before);
  for (const input of [
    { ...f.input, homeKey: "f".repeat(64) },
    { ...f.input, sessionId: "../../outside" },
    { ...f.input, cwd: f.selected },
    { ...f.input, selectedHome: f.root },
  ]) {
    await expect(f.resolve(input)).rejects.toThrow("COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE");
  }
});
test("selected account links exactly the checked original session without copying or replay", async () => {
  const f = await fixture();
  const before = await readFile(f.filename, "utf8");
  expect(await f.resolve({ ...f.input, selectedHome: f.selected })).toEqual({
    home: f.home,
    path: f.filename,
  });
  expect(await readFile(f.filename, "utf8")).toBe(before);
  expect(await realpath(path.join(f.selected, "session-state", f.sessionId))).toBe(
    await realpath(f.directory),
  );
  expect(await f.resolve({ ...f.input, selectedHome: f.selected })).toEqual({
    home: f.home,
    path: f.filename,
  });
  expect(await f.resolve(f.input)).toEqual({ home: f.home, path: f.filename });
});

test("existing native destination is never overwritten and original account still reopens", async () => {
  const f = await fixture();
  const destination = path.join(f.selected, "session-state", f.sessionId);
  await mkdir(destination, { recursive: true });
  await writeFile(path.join(destination, "events.jsonl"), "selected native state remains");
  await expect(f.resolve({ ...f.input, selectedHome: f.selected })).rejects.toThrow(
    "COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
  expect(await readFile(path.join(destination, "events.jsonl"), "utf8")).toBe(
    "selected native state remains",
  );
  expect(await f.resolve(f.input)).toEqual({ home: f.home, path: f.filename });
});

test("selected state root and per-session links cannot escape or target a different session", async () => {
  const f = await fixture();
  const outside = path.join(f.root, "outside");
  await mkdir(outside);
  const selectedRoot = path.join(f.selected, "session-state");
  await symlink(outside, selectedRoot, process.platform === "win32" ? "junction" : "dir");
  await expect(f.resolve({ ...f.input, selectedHome: f.selected })).rejects.toThrow(
    "COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
  await rm(selectedRoot);
  await mkdir(selectedRoot);
  await symlink(
    outside,
    path.join(selectedRoot, f.sessionId),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(f.resolve({ ...f.input, selectedHome: f.selected })).rejects.toThrow(
    "COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
});

test("native persisted workspace cannot override the approved project or exact session", async () => {
  const f = await fixture();
  const filename = path.join(f.directory, "workspace.yaml");
  for (const record of [
    { id: f.sessionId, cwd: f.selected },
    { id: randomUUID(), cwd: f.cwd },
    { id: f.sessionId, cwd: "relative" },
  ]) {
    await writeFile(filename, JSON.stringify(record));
    await expect(f.resolve({ ...f.input, selectedHome: f.selected })).rejects.toThrow(
      "COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
  }
  await writeFile(filename, "x".repeat(65537));
  await expect(f.resolve(f.input)).rejects.toThrow("COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE");
});
test("mismatched native session, malformed state, relative project and missing history fail redacted", async () => {
  const f = await fixture();
  for (const record of [
    { ...f.record, data: { ...f.record.data, sessionId: randomUUID() } },
    { ...f.record, data: { ...f.record.data, context: { cwd: "relative" } } },
    { type: "user.message", data: { content: "private contents" } },
  ]) {
    await writeFile(f.filename, JSON.stringify(record) + "\n");
    await expect(f.resolve(f.input)).rejects.toThrow("COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE");
  }
  await writeFile(f.filename, "private corrupt stderr token");
  await expect(f.resolve(f.input)).rejects.not.toThrow(f.root);
  await rm(f.filename);
  await expect(f.resolve(f.input)).rejects.toThrow("COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE");
});
test("session directory junction cannot escape the canonical native home", async () => {
  const f = await fixture();
  const outside = path.join(f.root, "outside");
  await mkdir(outside);
  await writeFile(path.join(outside, "events.jsonl"), JSON.stringify(f.record) + "\n");
  await rm(f.directory, { recursive: true });
  await symlink(outside, f.directory, process.platform === "win32" ? "junction" : "dir");
  await expect(f.resolve(f.input)).rejects.toThrow("COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE");
});
test("managed directory junction outside approved account root is never admitted", async () => {
  const f = await fixture();
  const managed = path.join(f.root, "managed");
  await mkdir(managed);
  const candidate = path.join(managed, `cli-account-${randomUUID()}`);
  await symlink(f.home, candidate, process.platform === "win32" ? "junction" : "dir");
  const resolve = createCopilotContinuationResolver(() => [f.selected], managed);
  await expect(
    resolve({ ...f.input, homeKey: copilotHomeKey(candidate), selectedHome: candidate }),
  ).rejects.toThrow("COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE");
});
test("account identity excludes inherited tokens and selected-login overlay wins", () => {
  const home = path.resolve("copilot-fixture");
  const inherited = {
    COPILOT_HOME: "other",
    COPILOT_GITHUB_TOKEN: "fixture",
    GH_TOKEN: "fixture",
    GITHUB_TOKEN: "fixture",
    COPILOT_PROVIDER_API_KEY_COMMAND: "unsafe inherited command",
  };
  expect(copilotCliIdentity(inherited)).toBeUndefined();
  const selected = { ...inherited, ...copilotAccountEnv(home) };
  expect(copilotCliIdentity(selected)).toEqual({
    cliAccountSource: "copilot",
    cliAccountKey: copilotHomeKey(home),
  });
  expect(selected.GH_TOKEN).toBe("");
  expect(selected.COPILOT_PROVIDER_API_KEY_COMMAND).toBe("");
  expect(selected.GH_CONFIG_DIR).toBe(path.join(home, "gh"));
});

function fakeSession(config: AgentSessionConfig, emit?: AgentStreamEvent): AgentSession {
  return {
    describePersistence: () => ({
      provider: "copilot",
      sessionId: "native-session",
      nativeHandle: "native-session",
      metadata: config,
    }),
    subscribe: (callback: (event: AgentStreamEvent) => void) => {
      if (emit) callback(emit);
      return () => {};
    },
  } as AgentSession;
}
test("adapter forces selected login after launch overlays and stamps original storage digest", async () => {
  const f = await fixture();
  const config = { provider: "copilot", cwd: f.cwd };
  const create = vi
    .spyOn(ACPAgentClient.prototype, "createSession")
    .mockResolvedValue(fakeSession(config));
  const client = new CopilotACPAgentClient({
    logger: createTestLogger(),
    selectedAccountHome: f.home,
    runtimeSettings: { env: { GH_TOKEN: "fixture", COPILOT_HOME: f.selected } },
  });
  const session = await client.createSession(config, {
    env: { COPILOT_HOME: f.selected, COPILOT_GITHUB_TOKEN: "fixture" },
  });
  expect(create.mock.calls[0]?.[1]?.env).toMatchObject({
    COPILOT_HOME: f.home,
    GH_TOKEN: "",
    COPILOT_GITHUB_TOKEN: "",
  });
  expect(session.describePersistence()?.metadata?.copilotHomeKey).toBe(copilotHomeKey(f.home));
});

test("client exposes lazy setup for actual managed settings and omits service variants", async () => {
  const f = await fixture();
  const client = new CopilotACPAgentClient({
    logger: createTestLogger(),
    selectedAccountHome: f.home,
    runtimeSettings: {
      env: { COPILOT_HOME: f.home, GH_TOKEN: "fixture-key" },
    },
  });
  expect(client.createNativeAccountSetup({ cwd: f.cwd })).toBeDefined();
  expect(client.createNativeAccountSetup({ service: "unknown", cwd: f.cwd })).toBeUndefined();
  const unsafe = new CopilotACPAgentClient({
    logger: createTestLogger(),
    runtimeSettings: { env: { GH_TOKEN: "fixture-key" } },
  });
  expect(unsafe.createNativeAccountSetup({})).toBeUndefined();
});
test("checked resume retains origin identity across account switch and denies unknown origin before native spawn", async () => {
  const f = await fixture();
  const config = { provider: "copilot", cwd: f.cwd };
  const handle: AgentPersistenceHandle = {
    provider: "copilot",
    sessionId: f.sessionId,
    nativeHandle: f.sessionId,
    metadata: { ...config, copilotHomeKey: copilotHomeKey(f.home) },
  };
  const resume = vi
    .spyOn(ACPAgentClient.prototype, "resumeSession")
    .mockResolvedValue(fakeSession(config));
  const client = new CopilotACPAgentClient({
    logger: createTestLogger(),
    selectedAccountHome: f.home,
    continuationResolver: f.resolve,
  });
  const session = await client.resumeSession(handle);
  expect(resume).toHaveBeenCalledWith(
    handle,
    undefined,
    expect.objectContaining({ env: expect.objectContaining({ COPILOT_HOME: f.home }) }),
    undefined,
  );
  expect(session.describePersistence()?.metadata?.copilotHomeKey).toBe(copilotHomeKey(f.home));
  resume.mockClear();
  await expect(client.resumeSession({ ...handle, metadata: config })).rejects.toThrow(
    "COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
  expect(resume).not.toHaveBeenCalled();
  const other = new CopilotACPAgentClient({
    logger: createTestLogger(),
    selectedAccountHome: f.selected,
    continuationResolver: f.resolve,
  });
  const switched = await other.resumeSession(handle);
  expect(switched.describePersistence()?.metadata?.copilotHomeKey).toBe(copilotHomeKey(f.home));
  expect(resume).toHaveBeenCalledOnce();
  resume.mockClear();
  await client.resumeSession(handle);
  expect(resume).toHaveBeenCalledOnce();
});

test("ordinary legacy startup and archived reopen retain same-home ACP resume with an injected resolver", async () => {
  const f = await fixture();
  const config = { provider: "copilot", cwd: f.cwd };
  const resolver = vi.fn(f.resolve);
  const resume = vi
    .spyOn(ACPAgentClient.prototype, "resumeSession")
    .mockImplementation(async () => fakeSession(config));
  const client = new CopilotACPAgentClient({
    logger: createTestLogger(),
    runtimeSettings: { env: { COPILOT_HOME: f.home } },
    continuationResolver: resolver,
  });
  for (const metadata of [undefined, config]) {
    const legacy: AgentPersistenceHandle = {
      provider: "copilot",
      sessionId: f.sessionId,
      nativeHandle: f.sessionId,
      metadata,
    };
    const context = { env: { RETAINED_SETTING: "fixture" } };
    const reopened = await client.resumeSession(legacy, { cwd: f.cwd }, context);
    expect(resume).toHaveBeenLastCalledWith(legacy, { cwd: f.cwd }, context, undefined);
    expect(reopened.describePersistence()?.metadata?.copilotHomeKey).toBe(copilotHomeKey(f.home));
  }
  expect(resolver).not.toHaveBeenCalled();
  expect(resume).toHaveBeenCalledTimes(2);
});

test("managed failures preserve only fixed quota/auth reasons recognized by the actual Auto predicate", async () => {
  const config = { provider: "copilot", cwd: path.resolve("project") };
  const create = vi.spyOn(ACPAgentClient.prototype, "createSession");
  const client = new CopilotACPAgentClient({
    logger: createTestLogger(),
    selectedAccountHome: path.resolve("selected"),
  });
  const predicate = (
    AgentManager.prototype as unknown as {
      shouldFailoverDirectKey: (
        agent: { provider: string; labels: Record<string, string> },
        error: string,
      ) => boolean;
    }
  ).shouldFailoverDirectKey;
  const manager = {
    providerDefinitions: new Map([["copilot-fixture", { cliAccountSource: "copilot" }]]),
  };
  const agent = { provider: "copilot-fixture", labels: { "amble.keys.autoFailover": "true" } };
  for (const [reason, expected] of [
    ["429 rate limit", true],
    ["quota exceeded", true],
    ["usage_limit_reached", true],
    ["401 unauthorized", true],
    ["authentication failed", true],
    ["403 forbidden", true],
    ["Bad credentials", true],
    ["Insufficient credits", true],
    ["The model is overloaded", false],
    ["Country, region, or territory not supported", false],
    ["unrelated transport failure", false],
  ] as const) {
    create.mockResolvedValue(
      fakeSession(config, {
        type: "turn_failed",
        provider: "copilot",
        turnId: "retained-turn",
        error: `${reason} private-token private-path`,
        diagnostic: "private-stderr",
      }),
    );
    let failure: Extract<AgentStreamEvent, { type: "turn_failed" }> | undefined;
    (await client.createSession(config)).subscribe((event) => {
      if (event.type === "turn_failed") failure = event;
    });
    expect(failure?.turnId).toBe("retained-turn");
    expect(failure?.error).toContain("COPILOT_ACCOUNT_NATIVE_FAILURE");
    expect(JSON.stringify(failure)).not.toMatch(/private|stderr/);
    expect(predicate.call(manager, agent, failure!.error)).toBe(expected);
    expect(predicate.call(manager, { ...agent, labels: {} }, failure!.error)).toBe(false);
  }
});
test("managed native failures and stderr are redacted; conflicting CLI auth flags reject", async () => {
  const config = { provider: "copilot", cwd: path.resolve("project") };
  const create = vi
    .spyOn(ACPAgentClient.prototype, "createSession")
    .mockRejectedValue(new Error("private-path private-token stderr"));
  const client = new CopilotACPAgentClient({
    logger: createTestLogger(),
    selectedAccountHome: path.resolve("selected"),
  });
  await expect(client.createSession(config)).rejects.toThrow("COPILOT_ACCOUNT_NATIVE_FAILURE");
  let event: AgentStreamEvent | undefined;
  create.mockResolvedValue(
    fakeSession(config, {
      type: "turn_failed",
      provider: "copilot",
      turnId: "fixture",
      error: "private-token",
      diagnostic: "private-path stderr",
    }),
  );
  (await client.createSession(config)).subscribe((value) => {
    event = value;
  });
  expect(JSON.stringify(event)).not.toMatch(/private|stderr/);
  expect(
    () =>
      new CopilotACPAgentClient({
        logger: createTestLogger(),
        selectedAccountHome: "selected",
        runtimeSettings: { command: { mode: "append", args: ["--config-dir=other"] } },
      }),
  ).toThrow("COPILOT_ACCOUNT_COMMAND_CONFLICT");
});

test("managed account diagnostic reports availability without native paths or login claims", async () => {
  vi.spyOn(launchConfig, "resolveProviderLaunch").mockResolvedValue({
    command: "private-path",
    args: [],
    source: "default",
  });
  vi.spyOn(launchConfig, "checkProviderLaunchAvailable").mockResolvedValue({
    available: true,
    resolvedPath: "private-install-path",
  });
  const client = new CopilotACPAgentClient({
    logger: createTestLogger(),
    selectedAccountHome: "private-account-path",
  });
  const result = await client.getDiagnostic();
  expect(result.diagnostic).toContain("Check the selected account");
  expect(result.diagnostic).not.toMatch(/private|authenticated/);
});
