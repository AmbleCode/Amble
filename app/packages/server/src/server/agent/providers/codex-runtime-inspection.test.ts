import { expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { AgentStreamEvent } from "../agent-sdk-types.js";

function fixture(sources: unknown = ["/project/AGENTS.md", "/private/key.md"]) {
  const spawn = vi.fn(async () => {
    throw new Error("Inspection must not launch a provider");
  });
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/project", modeId: "auto", model: "model" },
    null,
    createTestLogger(),
    spawn,
    { codexHome: path.join(tmpdir(), `amble-inspection-${randomUUID()}`) },
  );
  const request = vi.fn(async (method: string, _params?: unknown): Promise<unknown> => {
    expect(method).toBe("thread/start");
    return { thread: { id: "root" }, instructionSources: sources };
  });
  Object.assign(session, {
    client: { request, dispose: vi.fn(async () => undefined) },
    connectionState: "connected",
    applyDefaultModelAndThinking: async () => "model",
  });
  const native = session as unknown as {
    await;
    handleNotification(method: string, params: unknown): void;
    loadSkills(): Promise<void>;
    resolveMentionedSkills(prompt: string): Promise<{ prompt: unknown }>;
    observeRuntimeThreadResponse(response: unknown, sessionId: string): void;
    inspectionSkills: unknown;
  };
  return { session, spawn, request, native };
}

function skillsResponse(skills: unknown[], errors: unknown = []) {
  return { data: [{ cwd: "/project", skills, errors }] };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((accept, deny) => {
    resolve = accept;
    reject = deny;
  });
  return { promise, resolve, reject };
}
test("ordinary start captures sources; cached info refreshes from native observations without requests", async () => {
  const { session, spawn, request, native } = fixture();
  const info = await session.getRuntimeInfo();
  expect(JSON.stringify(info.extra)).toContain("AGENTS.md");
  expect(JSON.stringify(info.extra)).not.toContain("key.md");
  const events: AgentStreamEvent[] = [];
  session.subscribe((event) => events.push(event));
  request.mockClear();
  await native.handleNotification("item/completed", {
    threadId: "root",
    turnId: "turn",
    item: {
      type: "mcpToolCall",
      id: "call",
      server: "tools",
      tool: "read",
      status: "completed",
      result: { content: [] },
    },
  });
  const updated = await session.getRuntimeInfo();
  expect(updated.extra?.["amble.runtimeInspection"]).toMatchObject({
    sessionId: "root",
    tools: [{ name: "tools", outcome: "succeeded" }],
  });
  expect(
    events.some(
      (event) =>
        event.type === "model_changed" &&
        event.runtimeInfo.extra?.["amble.runtimeInspection"] != null,
    ),
  ).toBe(true);
  expect(request).not.toHaveBeenCalled();
  expect(spawn).not.toHaveBeenCalled();
});
test("child/unknown thread outcomes never enter selected root evidence; old native fields are unknown", async () => {
  const { session, native, spawn } = fixture(null);
  await session.getRuntimeInfo();
  await native.handleNotification("item/completed", {
    threadId: "other",
    turnId: "turn",
    item: {
      type: "mcpToolCall",
      id: "call",
      server: "private",
      tool: "read",
      status: "failed",
      error: "secret",
    },
  });
  expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toMatchObject({
    tools: [],
    instructions: { status: "unknown" },
  });
  expect(spawn).not.toHaveBeenCalled();
});

test("native resume captures optional fields with bounded native hook discovery", async () => {
  const { session, request, spawn } = fixture();
  Object.assign(session, { currentThreadId: "retained" });
  // The resumed thread already carries the current Amble instruction snapshot.
  (
    session as unknown as { instructionSnapshot: { recordNewThread(id: string): void } }
  ).instructionSnapshot.recordNewThread("retained");
  request.mockImplementation(async (method: string) => {
    if (method === "thread/loaded/list") return { data: [] };
    if (method === "hooks/list") return { data: [{ cwd: "/project", hooks: [] }] };
    expect(method).toBe("thread/resume");
    return { thread: { id: "retained" }, instructionSources: ["/project/AGENTS.md"] };
  });
  await (session as unknown as { ensureThreadLoaded(): Promise<void> }).ensureThreadLoaded();
  expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toMatchObject({
    sessionId: "retained",
    instructions: { status: "reported" },
  });
  expect(request.mock.calls.map((call) => call[0])).toEqual([
    "thread/loaded/list",
    "thread/resume",
    "hooks/list",
  ]);
  expect(spawn).not.toHaveBeenCalled();
});
test("session changes discard stale metadata rather than attaching it to the new session", async () => {
  const { session } = fixture();
  await session.getRuntimeInfo();
  Object.assign(session, {
    currentThreadId: "different",
    cachedRuntimeInfo: {
      provider: "codex",
      sessionId: "different",
      extra: { "amble.runtimeInspection": { sessionId: "root" } },
    },
  });
  expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toBeUndefined();
});

test("ordinary native skill enumeration preserves disabled entries and does not become filesystem loading evidence", async () => {
  const { session, request, spawn } = fixture();
  await session.getRuntimeInfo();
  request.mockImplementation(async (method: string) => {
    expect(method).toBe("skills/list");
    return skillsResponse([
      { name: "enabled", path: "/project/.agents/skills/enabled/SKILL.md", enabled: true },
      { name: "disabled", path: "/private/secret/SKILL.md", enabled: false },
    ]);
  });
  await (session as unknown as { loadSkills(): Promise<void> }).loadSkills();
  request.mockClear();
  const evidence = (await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"];
  expect(evidence).toMatchObject({
    components: {
      skills: {
        entries: [
          {
            name: "enabled",
            enabled: true,
            source: { scope: "project", label: ".agents/skills/enabled/SKILL.md" },
          },
          {
            name: "disabled",
            enabled: false,
            source: { scope: "external", label: "Outside workspace" },
          },
        ],
      },
    },
  });
  expect(JSON.stringify(evidence)).not.toMatch(/private|secret|loaded/);
  expect(request).not.toHaveBeenCalled();
  expect(spawn).not.toHaveBeenCalled();
  request.mockImplementation(async () => {
    throw new Error("secret config unavailable");
  });
  await (session as unknown as { loadSkills(): Promise<void> }).loadSkills();
  expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toMatchObject({
    components: { skillInvocations: [], hookEvents: [] },
  });
  expect(JSON.stringify((await session.getRuntimeInfo()).extra)).not.toContain("enabled");
});

test.each([false, true])(
  "typed native skill submission is recorded only after acknowledgment (rejected=%s)",
  async (rejected) => {
    const { session, request, spawn } = fixture();
    await session.getRuntimeInfo();
    request.mockImplementation(async (method: string) => {
      if (method === "skills/list")
        return skillsResponse([
          { name: "review", path: "/project/.agents/skills/review/SKILL.md", enabled: true },
        ]);
      if (method === "thread/loaded/list") return { data: ["root"] };
      if (method === "turn/start") {
        if (rejected) throw new Error("Native admission denied");
        return {};
      }
      throw new Error(`Unexpected native request: ${method}`);
    });
    if (rejected)
      await expect(session.startTurn("/review current changes")).rejects.toThrow(
        "Native admission denied",
      );
    else await session.startTurn("/review current changes");
    const inspection = (await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"] as
      | { components?: { skillInvocations: Array<{ name: string }> } }
      | undefined;
    const invocations = inspection?.components?.skillInvocations;
    expect(invocations).toEqual(
      rejected ? [] : [{ name: "review", observedAt: expect.any(String) }],
    );
    const sent = request.mock.calls.find(([method]) => method === "turn/start");
    expect(sent?.[1]).toMatchObject({
      input: [
        { type: "skill", name: "review", path: "/project/.agents/skills/review/SKILL.md" },
        { type: "text", text: "$review current changes" },
      ],
    });
    expect(spawn).not.toHaveBeenCalled();
  },
);

test.each([
  {
    label: "empty with errors",
    skills: [],
    errors: [{ path: "/private/secret", message: "credential" }],
  },
  {
    label: "partial with errors",
    skills: [{ name: "usable", path: "/project/.agents/skills/usable/SKILL.md", enabled: true }],
    errors: [{ path: "/private/secret", message: "credential" }],
  },
  { label: "malformed object errors", skills: [], errors: { path: "/private/secret" } },
  { label: "malformed null errors", skills: [], errors: null },
  { label: "missing errors", skills: [], errors: undefined },
])(
  "$label invalidates old complete enumeration without discarding usable native commands",
  async ({ skills, errors }) => {
    const { session, request, native, spawn } = fixture();
    await session.getRuntimeInfo();
    request.mockImplementation(async (method: string) => {
      expect(method).toBe("skills/list");
      return skillsResponse([
        { name: "prior", path: "/project/.agents/skills/prior/SKILL.md", enabled: true },
      ]);
    });
    await native.loadSkills();
    expect(JSON.stringify((await session.getRuntimeInfo()).extra)).toContain("prior");
    request.mockImplementation(async (method: string) => {
      expect(method).toBe("skills/list");
      return { data: [{ cwd: "/project", skills, errors }] };
    });
    const commands = await session.listCommands();
    expect(commands.some((command) => command.name === "usable")).toBe(skills.length > 0);
    if (skills.length > 0)
      expect((await native.resolveMentionedSkills("/usable")).prompt).toMatchObject([
        { type: "skill", name: "usable", path: "/project/.agents/skills/usable/SKILL.md" },
        { type: "text", text: "$usable" },
      ]);
    const report = (await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"] as {
      components?: { skills?: unknown };
    };
    expect(report.components?.skills).toBeUndefined();
    expect(JSON.stringify(report)).not.toMatch(/prior|private|secret|credential/);
    expect(spawn).not.toHaveBeenCalled();
  },
);

type ScopeChange = "thread" | "client" | "thread round trip" | "closed";
async function changeInspectionScope(state: ReturnType<typeof fixture>, change: ScopeChange) {
  if (change === "closed") {
    await state.session.close();
    return;
  }
  if (change === "thread" || change === "thread round trip") {
    Object.assign(state.session, { currentThreadId: "replacement" });
    if (change === "thread round trip") Object.assign(state.session, { currentThreadId: "root" });
  }
  if (change === "client")
    Object.assign(state.session, {
      client: {
        request: vi.fn(async () =>
          skillsResponse([
            { name: "current", path: "/project/.agents/skills/current/SKILL.md", enabled: true },
          ]),
        ),
        dispose: vi.fn(async () => undefined),
      },
    });
  const threadId = change === "thread" ? "replacement" : "root";
  Object.assign(state.session, {
    cachedRuntimeInfo: {
      provider: "codex",
      sessionId: threadId,
      model: "model",
      modeId: "auto",
    },
  });
  state.native.observeRuntimeThreadResponse({}, threadId);
}

// A closed session refuses runtime info rather than serving cached metadata.
async function inspectionEvidence(session: {
  getRuntimeInfo(): Promise<{ extra?: Record<string, unknown> }>;
}) {
  try {
    return (await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"];
  } catch (error) {
    if ((error as { code?: string }).code === "SESSION_CLOSED") return "closed";
    throw error;
  }
}

const staleEnumerations = (["thread", "client", "thread round trip", "closed"] as const).flatMap(
  (change) => [false, true].map((rejected) => ({ change, rejected })),
);
test.each(staleEnumerations)(
  "deferred enumeration cannot mutate $change scope (rejected=$rejected)",
  async ({ change, rejected }) => {
    const state = fixture();
    await state.session.getRuntimeInfo();
    const pending = deferred<unknown>();
    state.request.mockImplementationOnce(async (method) => {
      expect(method).toBe("skills/list");
      return pending.promise;
    });
    const oldRequest = state.native.loadSkills();
    await changeInspectionScope(state, change);
    if (change !== "closed") {
      state.request.mockImplementation(async () =>
        skillsResponse([
          { name: "current", path: "/project/.agents/skills/current/SKILL.md", enabled: true },
        ]),
      );
      await state.native.loadSkills();
    }
    const before = await inspectionEvidence(state.session);
    if (rejected) pending.reject(new Error("private stale error"));
    else
      pending.resolve(
        skillsResponse([{ name: "stale", path: "/private/secret/SKILL.md", enabled: true }]),
      );
    await oldRequest;
    expect(await inspectionEvidence(state.session)).toEqual(before);
    if (change === "closed") expect(state.native.inspectionSkills).toBeNull();
    else expect(JSON.stringify(before)).toContain("current");
    expect(state.spawn).not.toHaveBeenCalled();
  },
);

test.each(["thread", "client", "thread round trip", "closed"] as const)(
  "late native skill acknowledgment stays out of %s evidence without suppressing the admitted turn",
  async (change) => {
    const state = fixture();
    await state.session.getRuntimeInfo();
    const acknowledgment = deferred<unknown>();
    const dispatched = deferred<void>();
    state.request.mockImplementation(async (method) => {
      if (method === "skills/list")
        return skillsResponse([
          { name: "review", path: "/project/.agents/skills/review/SKILL.md", enabled: true },
        ]);
      if (method === "thread/loaded/list") return { data: ["root"] };
      if (method === "turn/start") {
        dispatched.resolve();
        return acknowledgment.promise;
      }
      throw new Error(`Unexpected native request: ${method}`);
    });
    const turn = state.session.startTurn("/review current changes");
    await Promise.race([
      dispatched.promise,
      turn.then(() => {
        throw new Error("Missing native dispatch");
      }),
    ]);
    await changeInspectionScope(state, change);
    const before = await inspectionEvidence(state.session);
    acknowledgment.resolve({});
    await expect(turn).resolves.toEqual({ turnId: expect.any(String) });
    expect(await inspectionEvidence(state.session)).toEqual(before);
    expect(state.spawn).not.toHaveBeenCalled();
  },
);

test("completed startup enumeration binds once to the first admitted thread", async () => {
  const { session, request, native } = fixture();
  request.mockImplementation(async (method) => {
    if (method === "skills/list")
      return skillsResponse([
        { name: "startup", path: "/project/.agents/skills/startup/SKILL.md", enabled: true },
      ]);
    expect(method).toBe("thread/start");
    return { thread: { id: "root" } };
  });
  await native.loadSkills();
  expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toMatchObject({
    components: { skills: { entries: [{ name: "startup", enabled: true }] } },
  });
  Object.assign(session, {
    currentThreadId: "replacement",
    cachedRuntimeInfo: {
      provider: "codex",
      sessionId: "replacement",
      model: "model",
      modeId: "auto",
    },
  });
  native.observeRuntimeThreadResponse({}, "replacement");
  expect(JSON.stringify((await session.getRuntimeInfo()).extra)).not.toContain("startup");
});

test("same-name native roots retain both inspected states while the enabled skill stays invocable", async () => {
  const { session, request, native, spawn } = fixture();
  await session.getRuntimeInfo();
  request.mockImplementation(async (method) => {
    expect(method).toBe("skills/list");
    return skillsResponse([
      { name: "review", enabled: false, path: "/private/user/skills/review/SKILL.md" },
      { name: "review", enabled: true, path: "/project/.agents/skills/review/SKILL.md" },
    ]);
  });
  expect(
    (await session.listCommands()).filter((command) => command.name === "review"),
  ).toHaveLength(1);
  expect((await native.resolveMentionedSkills("/review")).prompt).toMatchObject([
    { type: "skill", name: "review", path: "/project/.agents/skills/review/SKILL.md" },
    { type: "text", text: "$review" },
  ]);
  expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toMatchObject({
    components: {
      skills: {
        entries: [
          {
            name: "review",
            enabled: false,
            source: { scope: "external", label: "Outside workspace" },
          },
          {
            name: "review",
            enabled: true,
            source: { scope: "project", label: ".agents/skills/review/SKILL.md" },
          },
        ],
      },
    },
  });
  expect(JSON.stringify((await session.getRuntimeInfo()).extra)).not.toContain("private");
  expect(spawn).not.toHaveBeenCalled();
});
