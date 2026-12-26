import { mkdirSync, writeFileSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PiRpcAgentClient } from "./agent.js";
import { FakePi } from "./test-utils/fake-pi.js";
import { piAccountEnvironment, piHomeKey, createPiContinuationResolver } from "./continuation.js";
import { piAccountRuntimeError } from "./continuation.js";
import type { AgentPersistenceHandle } from "../../agent-sdk-types.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

describe("pi account session recovery", () => {
  let root: string, original: string, selected: string, project: string, file: string;
  const service = "anthropic",
    sessionId = "native-session";
  beforeEach(() => {
    root = realpathSync(createTempDirSync("amble-pi-switch-fixture-", { cleanup: "manual" }));
    original = path.join(root, "origin");
    selected = path.join(root, "selected");
    project = path.join(root, "project");
    mkdirSync(path.join(original, "sessions"), { recursive: true });
    mkdirSync(selected);
    mkdirSync(project);
    file = path.join(original, "sessions", "fixture.jsonl");
    writeFileSync(
      file,
      [
        { type: "session", id: sessionId, cwd: project },
        {
          type: "message",
          id: "user-1",
          parentId: null,
          timestamp: "2026-09-30T00:00:00.000Z",
          message: { role: "user", content: "Retained fixture history", timestamp: 1 },
        },
      ]
        .map((record) => JSON.stringify(record))
        .join("\n") + "\n",
    );
  });
  afterEach(() => removeTempDirSync(root));
  function handle(): AgentPersistenceHandle {
    return {
      provider: "pi",
      sessionId,
      nativeHandle: file,
      metadata: { cwd: project, model: service + "/fixture-model", piHomeKey: piHomeKey(original) },
    };
  }
  function fixture() {
    const native = new FakePi();
    const startSession = vi.fn(async (input: Parameters<FakePi["startSession"]>[0]) => {
      const session = await native.startSession(input);
      session.state.sessionId = sessionId;
      session.state.model = { provider: service, id: "fixture-model" };
      session.messages = [{ role: "user", content: "Retained fixture history", timestamp: 1 }];
      return session;
    });
    const client = new PiRpcAgentClient({
      logger: pino({ level: "silent" }),
      runtime: { startSession },
      runtimeSettings: { env: piAccountEnvironment(selected, service, {}) },
      resolveContinuation: createPiContinuationResolver(() => [original, selected]),
    });
    return { client, native, startSession };
  }
  test("switch keeps native identity, original file, history and origin through reopen without replay", async () => {
    const f = fixture();
    const bytes = readFileSync(file, "utf8");
    const saved = handle();
    const session = await f.client.resumeSession(
      saved,
      { cwd: project },
      { env: { PI_CODING_AGENT_DIR: original, ANTHROPIC_API_KEY: "fixture-key" } },
    );
    try {
      const launch = f.native.recordedLaunches.at(-1)!;
      expect(launch.session).toBe(file);
      expect(launch.env?.PI_CODING_AGENT_DIR).toBe(selected);
      expect(launch.env?.ANTHROPIC_API_KEY).toBe("");
      expect(launch.env?.PI_CODING_AGENT_SESSION_DIR).toBe(path.dirname(file));
      expect(session.describePersistence()).toMatchObject({
        sessionId,
        nativeHandle: file,
        metadata: { piHomeKey: piHomeKey(original) },
      });
      expect(f.native.latestSession().prompts).toEqual([]);
      const events = [];
      for await (const event of session.streamHistory()) events.push(event);
      expect(JSON.stringify(events)).toContain("Retained fixture history");
      await expect(session.setModel("openai/other-service")).rejects.toThrow(
        "PI_ACCOUNT_CONTINUATION_UNAVAILABLE",
      );
      expect(readFileSync(file, "utf8")).toBe(bytes);
      f.native.latestSession().treeUserEntries = [
        { id: "user-1", parentId: null, text: "Retained fixture history" },
      ];
      f.native.latestSession().contextUserEntries = f.native.latestSession().treeUserEntries;
      await session.revertConversation?.({ messageId: "user-1" });
      expect(session.describePersistence()?.nativeHandle).toBe(file);
      await session.close();
      const reopened = await f.client.resumeSession(session.describePersistence()!, {
        cwd: project,
      });
      expect(reopened.describePersistence()).toMatchObject({
        sessionId,
        nativeHandle: file,
        metadata: { piHomeKey: piHomeKey(original) },
      });
      expect(f.native.latestSession().prompts).toEqual([]);
      await reopened.close();
    } finally {
      await session.close();
    }
  });
  test("unknown origins, changed project and native replacement session fail before usable replacement", async () => {
    const f = fixture();
    await expect(
      f.client.resumeSession({
        ...handle(),
        metadata: { cwd: project, model: service + "/fixture-model" },
      }),
    ).rejects.toThrow("PI_ACCOUNT_CONTINUATION_UNAVAILABLE");
    expect(f.startSession).not.toHaveBeenCalled();
    const other = path.join(root, "other");
    mkdirSync(other);
    await expect(f.client.resumeSession(handle(), { cwd: other })).rejects.toThrow(
      "PI_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    expect(f.startSession).not.toHaveBeenCalled();
    const close = vi.fn(async () => {});
    f.startSession.mockImplementation(async (input) => {
      const session = await f.native.startSession(input);
      session.state.sessionId = "replacement";
      session.state.model = { provider: service, id: "fixture-model" };
      session.close = close;
      return session;
    });
    await expect(f.client.resumeSession(handle())).rejects.toThrow(
      "PI_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    expect(close).toHaveBeenCalledOnce();
  });
  test("native startup failure is redacted and the original conversation remains reopenable", async () => {
    const f = fixture(),
      saved = handle(),
      bytes = readFileSync(file, "utf8");
    f.startSession.mockRejectedValueOnce(
      new Error(root + " native-stderr fixture-secret authentication failed"),
    );
    const error = await f.client.resumeSession(saved).catch((caught) => caught);
    expect(String(error)).toContain("Authentication failed");
    expect(String(error)).not.toContain(root);
    expect(String(error)).not.toContain("fixture-secret");
    expect(readFileSync(file, "utf8")).toBe(bytes);
    const recovered = await f.client.resumeSession(saved);
    expect(recovered.describePersistence()?.sessionId).toBe(sessionId);
    await recovered.close();
  });
  test("managed catalog exposes only selected service and does not persist a probe session", async () => {
    const f = fixture();
    f.startSession.mockImplementation(async (input) => {
      const session = await f.native.startSession(input);
      session.models = [
        { provider: service, id: "fixture-model" },
        { provider: "openai", id: "other-model" },
      ];
      return session;
    });
    const catalog = await f.client.fetchCatalog({ scope: "global" });
    expect(catalog.models.map((model) => model.id)).toEqual([service + "/fixture-model"]);
    expect(f.native.recordedLaunches.at(-1)?.noSession).toBe(true);
    expect(f.native.recordedLaunches.at(-1)?.env?.PI_CODING_AGENT_DIR).toBe(selected);
  });
});

test("Pi native failures distinguish quota, rate and authentication errors without private details", () => {
  expect(piAccountRuntimeError("You've hit your limit private-secret").message).toContain(
    "usage limit",
  );
  expect(piAccountRuntimeError("RESOURCE_EXHAUSTED private-secret").message).toContain(
    "rate limit",
  );
  expect(piAccountRuntimeError("401 unauthorized private-secret").message).toContain(
    "Authentication failed",
  );
  expect(piAccountRuntimeError("429 private-secret").message).not.toContain("private-secret");
});
