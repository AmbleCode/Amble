import { mkdirSync, writeFileSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { OmpAgentClient } from "./agent.js";
import { FakeOmp } from "./test-utils/fake-omp.js";
import {
  ompAccountEnvironment,
  ompHomeKey,
  createOmpContinuationResolver,
} from "./continuation.js";
import { ompAccountRuntimeError } from "./continuation.js";
import type { AgentPersistenceHandle } from "../../agent-sdk-types.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

describe("omp account session recovery", () => {
  let root: string, original: string, selected: string, project: string, file: string;
  const service = "anthropic",
    sessionId = "native-session";
  beforeEach(() => {
    root = realpathSync(createTempDirSync("amble-omp-switch-fixture-", { cleanup: "manual" }));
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
      provider: "omp",
      sessionId,
      nativeHandle: file,
      metadata: {
        cwd: project,
        model: service + "/fixture-model",
        ompHomeKey: ompHomeKey(original),
      },
    };
  }
  function fixture() {
    const native = new FakeOmp();
    const startSession = vi.fn(async (input: Parameters<FakeOmp["startSession"]>[0]) => {
      const session = await native.startSession(input);
      session.state.sessionId = sessionId;
      session.state.model = { provider: service, id: "fixture-model" };
      session.messages = [{ role: "user", content: "Retained fixture history", timestamp: 1 }];
      return session;
    });
    const client = new OmpAgentClient({
      logger: pino({ level: "silent" }),
      runtime: { startSession },
      runtimeSettings: { env: ompAccountEnvironment(selected, service, {}) },
      resolveContinuation: createOmpContinuationResolver(() => [original, selected]),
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
      expect(launch.argv).toEqual(expect.arrayContaining(["--session-dir", path.dirname(file)]));
      expect(session.describePersistence()).toMatchObject({
        sessionId,
        nativeHandle: file,
        metadata: { ompHomeKey: ompHomeKey(original) },
      });
      expect(f.native.latestSession().prompts).toEqual([]);
      const events = [];
      for await (const event of session.streamHistory()) events.push(event);
      expect(JSON.stringify(events)).toContain("Retained fixture history");
      await expect(session.setModel("openai/other-service")).rejects.toThrow(
        "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE",
      );
      expect(readFileSync(file, "utf8")).toBe(bytes);
      await session.revertConversation?.({ messageId: "user-1" });
      expect(f.native.latestSession().branchRequests).toEqual(["user-1"]);
      expect(session.describePersistence()?.nativeHandle).toBe(file);
      await session.close();
      const reopened = await f.client.resumeSession(session.describePersistence()!, {
        cwd: project,
      });
      expect(reopened.describePersistence()).toMatchObject({
        sessionId,
        nativeHandle: file,
        metadata: { ompHomeKey: ompHomeKey(original) },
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
    ).rejects.toThrow("OMP_ACCOUNT_CONTINUATION_UNAVAILABLE");
    expect(f.startSession).not.toHaveBeenCalled();
    const other = path.join(root, "other");
    mkdirSync(other);
    await expect(f.client.resumeSession(handle(), { cwd: other })).rejects.toThrow(
      "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE",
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
      "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE",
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

test("OMP native failures distinguish quota, rate and authentication errors without private details", () => {
  expect(ompAccountRuntimeError("You've hit your limit private-secret").message).toContain(
    "usage limit",
  );
  expect(ompAccountRuntimeError("RESOURCE_EXHAUSTED private-secret").message).toContain(
    "rate limit",
  );
  expect(ompAccountRuntimeError("401 unauthorized private-secret").message).toContain(
    "Authentication failed",
  );
  expect(ompAccountRuntimeError("429 private-secret").message).not.toContain("private-secret");
});
