import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import type { ConfigurationPreflightRequest } from "@getpaseo/protocol/configuration-preflight";
import { learningMessageRevision } from "../agent-engineering-learning-sources/index.js";
import type { AgentTimelineRow } from "../../../server/agent/agent-manager.js";
import type { ProjectLesson } from "../../knowledge-and-memory/project-lessons/index.js";
import { engineeringHostFixture, type EngineeringHostFixture } from "./test-fixture.js";

async function reviewedSourceLesson(f: EngineeringHostFixture): Promise<ProjectLesson> {
  const selected = f.asEngineering(
    (
      await f.dispatch({
        action: "project.evidence",
        conversationId: "agent",
        messageIds: ["message"],
      })
    ).response,
  ).payload.result;
  if (selected.action !== "project.evidence") throw new Error("Wrong selected evidence action");
  expect(selected.evidence).toEqual([
    expect.objectContaining({
      projectId: "project",
      conversationId: "agent",
      messageId: "message",
      revision: learningMessageRevision("timeline-epoch", f.rows[0]),
    }),
  ]);
  const proposed = f.asEngineering(
    (
      await f.dispatch({
        action: "project.lessons",
        request: {
          action: "propose",
          title: "Retain source lessons",
          text: "Keep reviewed guidance with its exact source.",
          applicability: "When another conversation recalls project guidance",
          evidence: selected.evidence,
        },
      })
    ).response,
  ).payload.result;
  if (proposed.action !== "project.lessons" || proposed.result.type !== "proposed")
    throw new Error("Wrong lesson proposal result");
  const reviewedResponse = f.asEngineering(
    (
      await f.dispatch({
        action: "project.lessons",
        request: {
          action: "review",
          id: proposed.result.lesson.id,
          expectedRevision: proposed.result.lesson.revision,
          outcome: "accept",
          acknowledgedConflicts: [],
        },
      })
    ).response,
  );
  const reviewed = reviewedResponse.payload.result;
  if (reviewed.action !== "project.lessons" || reviewed.result.type !== "reviewed")
    throw new Error("Wrong lesson review result");
  expect(reviewed.result.lesson).toMatchObject({
    status: "reviewed",
    evidence: selected.evidence,
    decisionId: expect.any(String),
    decisionRevision: expect.any(String),
  });
  expect(f.messages).toContain(reviewedResponse);
  return reviewed.result.lesson;
}

test("cached timeline keeps metadata cold, then real Owner context prepare/use loads inert history exactly once", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  await f.coldHistory.makeCold();
  const cached = await f.coldHistory.cachedTimeline();
  expect(cached).toMatchObject({
    type: "fetch_agent_timeline_response",
    payload: {
      cached: true,
      agentId: "agent",
      error: null,
      entries: [
        { item: { type: "user_message", text: "Keep the correction from this selected message." } },
      ],
    },
  });
  expect(f.host["agentManager"].getAgent("agent")).toBeUndefined();
  expect(f.coldHistory.historyLoads).toEqual([]);
  expect(f.coldHistory.providerWakeCalls).toEqual([]);
  const prepared = f.asEngineering((await f.prepare()).response);
  const result = prepared.payload.result;
  if (result.action !== "context.prepare") throw new Error("Wrong action");
  expect(result.plan.scope).toEqual({
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
  });
  expect(f.messages).toContain(prepared);
  const used = f.asEngineering(
    (await f.dispatch({ action: "context.use", planId: result.plan.id })).response,
  );
  expect(used.payload.result).toMatchObject({
    action: "context.use",
    planId: result.plan.id,
    text: expect.stringContaining("Retain drafts and current authority"),
  });
  expect(f.messages).toContain(used);
  expect(f.coldHistory.historyLoads).toEqual(["agent"]);
  expect(f.coldHistory.providerWakeCalls).toEqual([]);
  expect(f.runtimeExecutions).toBe(0);
});

test.each(["workspaceId", "cwd"] as const)(
  "cold stored %s mismatch is denied before inert loading or catalog reads",
  async (field) => {
    const f = await engineeringHostFixture(onTestFinished);
    await f.coldHistory.makeCold();
    f.coldHistory.setStoredScope({ [field]: "another-scope" });
    const body = vi.spyOn(f.skills, "readCatalog");
    const { response } = await f.prepare();
    expect(response).toMatchObject({
      type: "rpc_error",
      payload: { code: "AGENT_ENGINEERING_DENIED" },
    });
    expect(f.coldHistory.storedReads).toEqual(["agent"]);
    expect(f.coldHistory.historyLoads).toEqual([]);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
    expect(body).not.toHaveBeenCalled();
  },
);

test.each(["placement", "permission", "cancellation"] as const)(
  "cold admission retired by %s during the stored read cannot load or wake a provider",
  async (change) => {
    const f = await engineeringHostFixture(onTestFinished);
    await f.coldHistory.makeCold();
    const controller = new AbortController();
    Object.assign(f.host, { delivery: { requestSignal: controller.signal } });
    const gate = f.coldHistory.holdStoredRead();
    const pending = f.prepare();
    try {
      await gate.started;
      if (change === "placement") await f.moveRoot();
      else if (change === "permission") f.authorization.replacePermissions([]);
      else controller.abort();
    } finally {
      gate.release();
    }
    expect((await pending).response).toMatchObject({
      type: "rpc_error",
      payload: { code: "AGENT_ENGINEERING_DENIED" },
    });
    expect(f.coldHistory.storedReads).toEqual(["agent"]);
    expect(f.coldHistory.historyLoads).toEqual([]);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
    expect(f.host["agentManager"].getAgent("agent")).toBeUndefined();
  },
);

test("retiring the original placement during inert history load cannot establish engineering authority", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  await f.coldHistory.makeCold();
  const gate = f.coldHistory.holdHistoryLoad();
  const pending = f.prepare();
  try {
    await gate.started;
    await f.moveRoot();
  } finally {
    gate.release();
  }
  expect((await pending).response).toMatchObject({
    type: "rpc_error",
    payload: { code: "AGENT_ENGINEERING_DENIED" },
  });
  expect(f.coldHistory.historyLoads).toEqual(["agent"]);
  expect(f.coldHistory.providerWakeCalls).toEqual([]);
});

test("engineering lifetime abort during stored metadata read prevents loading while the request remains live", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  await f.coldHistory.makeCold();
  const controller = new AbortController();
  Object.assign(f.host, { delivery: { requestSignal: controller.signal } });
  const list = vi.spyOn(f.skills, "listCatalog");
  const body = vi.spyOn(f.skills, "readCatalog");
  const gate = f.coldHistory.holdStoredRead();
  const pending = f.prepare();
  try {
    await gate.started;
    f.coldHistory.abortEngineeringLifetime();
  } finally {
    gate.release();
  }
  expect((await pending).response).toMatchObject({
    type: "rpc_error",
    payload: { code: "AGENT_ENGINEERING_DENIED" },
  });
  expect(controller.signal.aborted).toBe(false);
  expect(f.coldHistory.storedReads).toEqual(["agent"]);
  expect(f.coldHistory.historyLoads).toEqual([]);
  expect(f.coldHistory.providerWakeCalls).toEqual([]);
  expect(f.host["agentManager"].getAgent("agent")).toBeUndefined();
  expect(list).not.toHaveBeenCalled();
  expect(body).not.toHaveBeenCalled();
});

test.each(["native-session", "config"] as const)(
  "cold history admission still binds the original %s at final egress",
  async (identity) => {
    const f = await engineeringHostFixture(onTestFinished);
    await f.coldHistory.makeCold();
    // The original native session or config is replaced after the reply is produced and before
    // the guarded emit re-verifies it, so the reply must never be delivered.
    const workbench = f.host["engineeringWorkbench"];
    const emitGuarded = workbench["emitGuarded"].bind(workbench);
    Object.assign(workbench, {
      emitGuarded: (...args: Parameters<typeof emitGuarded>) => {
        if (identity === "native-session") f.replaceNativeSession();
        else f.replaceConfig();
        return emitGuarded(...args);
      },
    });
    const before = f.messages.length;
    await f.prepare();
    expect(
      f.messages.slice(before).filter((m) => m.type === "workspace.engineering.response"),
    ).toEqual([]);
    expect(f.coldHistory.historyLoads).toEqual(["agent"]);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
  },
);

test.each(["list", "recall"] as const)(
  "warm caller can %s a reviewed lesson from its exact cold source through one inert load",
  async (action) => {
    const f = await engineeringHostFixture(onTestFinished);
    const lesson = await reviewedSourceLesson(f);
    await f.warmCaller.enable();
    await f.coldHistory.makeCold();
    expect(f.host["agentManager"].getAgent("agent")).toBeUndefined();
    expect(f.host["agentManager"].getAgent(f.warmCaller.agentId)).toMatchObject({
      id: f.warmCaller.agentId,
      workspaceId: f.warmCaller.workspaceId,
    });
    const enumerate = vi.spyOn(f.host["agentManager"], "listAgents");
    const timelineStart = f.timelineCalls.length;
    const response = f.asEngineering(
      (
        await f.warmCaller.dispatch({
          action: "project.lessons",
          request: action === "list" ? { action } : { action, ids: [lesson.id] },
        })
      ).response,
    );
    expect(response.payload).toMatchObject({
      projectId: "project",
      workspaceId: f.warmCaller.workspaceId,
      agentId: f.warmCaller.agentId,
    });
    const result = response.payload.result;
    if (result.action !== "project.lessons") throw new Error("Wrong lesson result action");
    if (action === "list") {
      expect(result.result).toEqual({
        type: "lessons",
        memoryEnabled: true,
        lessons: [
          {
            ...lesson,
            freshness: "current",
            suggestedDecisionId: lesson.decisionId,
            currentConflicts: [],
          },
        ],
      });
    } else {
      expect(result.result).toMatchObject({ type: "recall", lessons: [lesson] });
      if (result.result.type !== "recall") throw new Error("Wrong recall result");
      expect(result.result.text).toContain(lesson.text);
      expect(result.result.text).toContain(
        `user-correction:message@${lesson.evidence[0].revision}`,
      );
    }
    expect(f.messages).toContain(response);
    expect(f.coldHistory.historyLoads).toEqual(["agent"]);
    expect(f.coldHistory.storedReads.length).toBeGreaterThan(0);
    expect(f.coldHistory.storedReads.every((id) => id === "agent")).toBe(true);
    expect(f.timelineCalls.slice(timelineStart).length).toBeGreaterThan(0);
    expect(f.timelineCalls.slice(timelineStart).every((id) => id === "agent")).toBe(true);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
    expect(f.runtimeExecutions).toBe(0);
    expect(enumerate).not.toHaveBeenCalled();
  },
);

test.each(["list", "recall"] as const)(
  "warm caller cannot %s a cold source lesson whose registered workspace moved to another project",
  async (action) => {
    const f = await engineeringHostFixture(onTestFinished);
    const lesson = await reviewedSourceLesson(f);
    await f.warmCaller.enable();
    await f.coldHistory.makeCold();
    const original = await f.projects.get("project");
    if (!original) throw new Error("Missing original fixture project");
    await f.projects.upsert({
      ...original,
      projectId: "foreign-project",
      rootPath: path.join(f.root, "foreign"),
    });
    await f.workspaces.update("workspace", (row) => ({ ...row, projectId: "foreign-project" }));
    const timelineStart = f.timelineCalls.length;
    const enumerate = vi.spyOn(f.host["agentManager"], "listAgents");
    const { response } = await f.warmCaller.dispatch({
      action: "project.lessons",
      request: action === "list" ? { action } : { action, ids: [lesson.id] },
    });
    expect(response).toMatchObject({
      type: "rpc_error",
      payload: { code: "AGENT_ENGINEERING_DENIED" },
    });
    expect(f.coldHistory.historyLoads).toEqual([]);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
    expect(f.timelineCalls.slice(timelineStart)).toEqual([]);
    expect(f.coldHistory.storedReads.length).toBeGreaterThan(0);
    expect(f.coldHistory.storedReads.every((id) => id === "agent")).toBe(true);
    expect(f.host["agentManager"].getAgent("agent")).toBeUndefined();
    expect(f.host["agentManager"].getAgent(f.warmCaller.agentId)).toBeDefined();
    expect(enumerate).not.toHaveBeenCalled();
  },
);

test.each(["source-placement", "lifetime", "cancellation"] as const)(
  "cold lesson source retired by %s during its stored read cannot load under a warm caller",
  async (change) => {
    const f = await engineeringHostFixture(onTestFinished);
    await reviewedSourceLesson(f);
    await f.warmCaller.enable();
    await f.coldHistory.makeCold();
    const controller = new AbortController();
    Object.assign(f.host, { delivery: { requestSignal: controller.signal } });
    const list = vi.spyOn(f.skills, "listCatalog");
    const body = vi.spyOn(f.skills, "readCatalog");
    const enumerate = vi.spyOn(f.host["agentManager"], "listAgents");
    const timelineStart = f.timelineCalls.length;
    const gate = f.coldHistory.holdStoredRead();
    const pending = f.warmCaller.dispatch({
      action: "project.lessons",
      request: { action: "list" },
    });
    try {
      await gate.started;
      if (change === "source-placement") {
        await f.workspaces.update("workspace", (row) => ({
          ...row,
          cwd: path.join(f.root, "moved-source"),
        }));
      } else if (change === "lifetime") f.coldHistory.abortEngineeringLifetime();
      else controller.abort();
    } finally {
      gate.release();
    }
    expect((await pending).response).toMatchObject({
      type: "rpc_error",
      payload: { code: "AGENT_ENGINEERING_DENIED" },
    });
    expect(controller.signal.aborted).toBe(change === "cancellation");
    expect(f.coldHistory.historyLoads).toEqual([]);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
    expect(f.timelineCalls.slice(timelineStart)).toEqual([]);
    expect(f.host["agentManager"].getAgent("agent")).toBeUndefined();
    expect(f.host["agentManager"].getAgent(f.warmCaller.agentId)).toBeDefined();
    expect(list).not.toHaveBeenCalled();
    expect(body).not.toHaveBeenCalled();
    expect(enumerate).not.toHaveBeenCalled();
  },
);

test("real Session dispatch reads current registered catalog and refuses a stale plan before explicit use", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  const { response } = await f.prepare();
  const result = f.asEngineering(response).payload.result;
  expect(result.action).toBe("context.prepare");
  if (result.action !== "context.prepare") throw new Error("Wrong action");
  expect(result.plan.scope).toEqual({
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
  });
  expect(result.plan.selected).toEqual([
    expect.objectContaining({
      id: "project:project:agents%3Acontext",
      revision: expect.any(String),
    }),
  ]);
  const used = await f.dispatch({ action: "context.use", planId: result.plan.id });
  expect(f.asEngineering(used.response).payload.result).toMatchObject({
    action: "context.use",
    text: expect.stringContaining("Retain drafts and current authority"),
  });
  await writeFile(
    f.skillPath,
    "---\nname: context\ndescription: Context fixture guidance\n---\nChanged current definition.\n",
  );
  const stale = await f.dispatch({ action: "context.use", planId: result.plan.id });
  expect(stale.response).toMatchObject({
    type: "rpc_error",
    payload: { code: "TASK_CONTEXT_PLAN_STALE" },
  });
});

// The Developer role is retired (owner decision), so its denial cases are removed. App-only viewers
// remain denied: they hold project read access but not the Owner engineering authority.
test.each(["app-only", "revoked"] as const)(
  "real Session denies %s before registry/catalog or timeline reads",
  async (role) => {
    const f = await engineeringHostFixture(onTestFinished);
    await f.coldHistory.makeCold();
    const placement = vi.spyOn(f.workspaces, "capturePlacement");
    const list = vi.spyOn(f.skills, "listCatalog");
    if (role === "app-only") f.authorization.replacePermissions(["workspace.read"]);
    if (role === "revoked") f.authorization.replacePermissions([]);
    const result = await f.prepare();
    expect(result.response).toMatchObject({
      type: "rpc_error",
      payload: { code: "AGENT_ENGINEERING_DENIED" },
    });
    expect(placement).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    expect(f.timelineCalls).toEqual([]);
    expect(f.coldHistory.storedReads).toEqual([]);
    expect(f.coldHistory.historyLoads).toEqual([]);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
  },
);

test.each(["projectId", "workspaceId", "agentId", "cwd"] as const)(
  "real Session rejects foreign %s without reading a catalog body",
  async (field) => {
    const f = await engineeringHostFixture(onTestFinished);
    const body = vi.spyOn(f.skills, "readCatalog");
    const request = f.request({
      action: "context.prepare",
      request: { objective: "Context", mode: "manual", selectedIds: [], excludedIds: [] },
    });
    request[field] = "foreign";
    await f.host["engineeringWorkbench"].dispatch(request);
    expect(f.messages[0]).toMatchObject({
      type: "rpc_error",
      payload: { code: "AGENT_ENGINEERING_DENIED" },
    });
    expect(body).not.toHaveBeenCalled();
    expect(f.coldHistory.historyLoads).toEqual([]);
    expect(f.coldHistory.providerWakeCalls).toEqual([]);
  },
);

test("selected lesson evidence uses the committed timeline hash and is re-read at outgoing delivery", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  const selected = await f.dispatch({
    action: "project.evidence",
    conversationId: "agent",
    messageIds: ["message"],
  });
  const response = f.asEngineering(selected.response);
  expect(response.payload.result).toEqual({
    action: "project.evidence",
    evidence: [
      {
        id: "message",
        projectId: "project",
        conversationId: "agent",
        messageId: "message",
        provider: "codex",
        revision: learningMessageRevision("timeline-epoch", f.rows[0]),
        sourceRevision: null,
        resultRevision: null,
        kind: "user-correction",
      },
    ],
  });
  // One read to select the evidence, one outgoing re-read at delivery (the workbench now runs
  // the final authorization inside its guarded emit).
  expect(f.timelineCalls).toEqual(["agent", "agent"]);
  expect(f.messages).toContain(response);
});

test("selected lesson evidence changed between selection and outgoing delivery is never delivered", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  const original = f.host["agentManager"].readCommittedTimeline;
  const changed: AgentTimelineRow[] = [
    {
      ...f.rows[0],
      seq: 2,
      item: { type: "user_message", messageId: "message", text: "Changed exact source" },
    },
  ];
  let reads = 0;
  Object.assign(f.host["agentManager"], {
    readCommittedTimeline: async (id: string) => {
      const result = await original(id);
      // The first read selects the evidence; the source changes before the outgoing re-read.
      if (++reads === 1) f.setRows(changed);
      return result;
    },
  });
  const before = f.messages.length;
  await f.host["engineeringWorkbench"].dispatch(
    f.request({ action: "project.evidence", conversationId: "agent", messageIds: ["message"] }),
  );
  expect(reads).toBe(2);
  expect(
    f.messages.slice(before).filter((m) => m.type === "workspace.engineering.response"),
  ).toEqual([]);
});

test("selected lesson evidence obeys current Memory conversation blocks", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  await f.blockConversation();
  const selected = await f.dispatch({
    action: "project.evidence",
    conversationId: "agent",
    messageIds: ["message"],
  });
  expect(selected.response).toMatchObject({
    type: "rpc_error",
    payload: { code: "PROJECT_LESSONS_EVIDENCE_CHANGED" },
  });
  expect(f.timelineCalls).toEqual([]);
});

test("real lesson route rejects a client revision and accepts only the selected host evidence", async () => {
  const f = await engineeringHostFixture(onTestFinished);
  const selected = await f.dispatch({
    action: "project.evidence",
    conversationId: "agent",
    messageIds: ["message"],
  });
  const result = f.asEngineering(selected.response).payload.result;
  if (result.action !== "project.evidence") throw new Error("Wrong action");
  const proposal = {
    action: "propose" as const,
    title: "Retain drafts",
    text: "Retain current drafts.",
    applicability: "When changing source",
    evidence: result.evidence.map((row) => ({ ...row, revision: "client-asserted" })),
  };
  const forged = await f.dispatch({ action: "project.lessons", request: proposal });
  expect(forged.response).toMatchObject({
    type: "rpc_error",
    payload: { code: "PROJECT_LESSONS_EVIDENCE_CHANGED" },
  });
  const valid = await f.dispatch({
    action: "project.lessons",
    request: { ...proposal, evidence: result.evidence },
  });
  const response = f.asEngineering(valid.response);
  expect(response.payload.result).toMatchObject({
    action: "project.lessons",
    result: {
      type: "proposed",
      lesson: { status: "proposed", decisionId: null, evidence: result.evidence },
    },
  });
  expect(f.messages).toContain(response);
});

test.each(["app-only", "revoked"] as const)(
  "configuration draft %s is denied before draft getters or schema parsing",
  async (role) => {
    const f = await engineeringHostFixture(onTestFinished);
    if (role === "app-only") f.authorization.replacePermissions(["workspace.read"]);
    if (role === "revoked") f.authorization.replacePermissions([]);
    const readDraft = vi.fn(() => {
      throw new Error("Draft parsed before admission");
    });
    const raw = {
      type: "host.configuration.preflight.request",
      requestId: "preflight",
      selection: { kind: "skill", id: "selected" },
      get draft() {
        return readDraft();
      },
    } as unknown as ConfigurationPreflightRequest;
    await f.host["dispatchConfigurationPreflightMessage"](raw);
    expect(f.messages[0]).toMatchObject({
      type: "rpc_error",
      payload: { code: "CONFIGURATION_PREFLIGHT_DENIED" },
    });
    expect(readDraft).not.toHaveBeenCalled();
  },
);
