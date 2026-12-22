import { promises as fs } from "node:fs";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { SkillEffectivenessService } from "../skill-effectiveness/index.js";
import { createAgentEngineeringLearning } from "./index.js";
import type { LearningProjectAccess, LearningRunSource } from "./contracts.js";
import { createProjectSkillEffectivenessSession } from "./session.js";
import type {
  ProjectSkillEffectivenessResponse,
  ProjectSkillEffectivenessRequest,
  SkillComparisonPreview,
} from "@getpaseo/protocol/skill-effectiveness";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const request: ProjectSkillEffectivenessRequest = {
  type: "project.skill_effectiveness.request",
  requestId: "request",
  projectId: "project",
  request: { action: "list" },
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const skill = { id: "publication", version: "1", digest: "a".repeat(64) };
function runSource(): LearningRunSource {
  const scope = {
    computerId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    runId: "run",
  };
  const source = { revision: "source", policyRevision: "policy" };
  return {
    record: {
      version: 1,
      scope,
      currentSource: source,
      observedAt: "2026-10-24T00:00:00.000Z",
      run: {
        scope,
        source,
        requestId: "run",
        request: "Verify affected code",
        producer: { agentId: "agent", provider: "provider", model: "model", sessionId: "native" },
        contextPlanId: null,
        startedAt: null,
        endedAt: null,
        settlement: "unknown",
        goal: { id: null, authority: "unknown", status: null },
        blockers: [],
        freshness: "current",
      },
      checks: [],
      reviews: [],
      usage: null,
      coverage: { run: "current", checks: "unknown", review: "unknown", usage: "unknown" },
      blockers: [],
    },
    skills: [{ skill, selected: true, loaded: false, observedUse: false }],
    taskCategory: "bug",
    corrections: null,
    elapsedMs: null,
  };
}
async function gatewaySession(stage?: "resolve" | "save") {
  const directory = await createTempDir("amble-ecc-skill-session-", { cleanup: "manual" });
  const original = path.join(directory, "original"),
    replacement = path.join(directory, "replacement");
  await fs.mkdir(original);
  await fs.mkdir(replacement);
  let currentRoot = original,
    paused = false,
    publicationWithdrawn = false;
  const entered = deferred<void>(),
    released = deferred<void>();
  const pause = async (boundary: "resolve" | "save") => {
    if (stage !== boundary || paused) return;
    paused = true;
    entered.resolve();
    await released.promise;
  };
  const writeFlags: (boolean | undefined)[] = [];
  const base: LearningProjectAccess = {
    projectId: "project",
    root: original,
    current: () => currentRoot === original,
    authorize: async (write) => {
      writeFlags.push(write);
      if (write) await pause("save");
      return true;
    },
  };
  const responses: ProjectSkillEffectivenessResponse[] = [];
  const accesses: LearningProjectAccess[] = [];
  const factory = vi.fn((access: LearningProjectAccess) => {
    accesses.push(access);
    return createAgentEngineeringLearning({
      resolveProject: async (projectId) => {
        await pause("resolve");
        return projectId === access.projectId ? access : null;
      },
      readSelectedMessage: async () => null,
      readSelectedCheck: async () => null,
      readPublication: async (_access, version) => ({
        ...version,
        withdrawn: publicationWithdrawn,
      }),
      capturePublicationCurrent: async (bound, _version, withdrawn) => () =>
        bound.current() && publicationWithdrawn === withdrawn,
      readRun: async () => runSource(),
    }).effectiveness;
  });
  const session = createProjectSkillEffectivenessSession({
    authorize: async () => base,
    service: factory,
    emit: (response) => responses.push(response),
  });
  onTestFinished(async () => {
    session.dispose();
    await removeTempDir(directory);
  });
  return {
    session,
    original,
    replacement,
    entered: entered.promise,
    release: () => released.resolve(),
    replace: () => {
      currentRoot = replacement;
    },
    withdraw: () => {
      publicationWithdrawn = true;
    },
    writeFlags,
    responses,
    factory,
    accesses,
  };
}

test.each(["resolve", "save"] as const)(
  "original project binding prevents every write after replacement during %s",
  async (stage) => {
    const f = await gatewaySession(stage);
    const pending = f.session.handle({
      ...request,
      request: { action: "record", runId: "run", skill },
    });
    const denied = expect(pending).rejects.toThrow("AGENT_ENGINEERING_DENIED");
    await f.entered;
    f.replace();
    f.release();
    await denied;
    expect(f.factory).toHaveBeenCalledOnce();
    expect(f.accesses[0].root).toBe(f.original);
    expect(f.accesses[0].current()).toBe(false);
    expect(await fs.readdir(f.original)).toEqual([]);
    expect(await fs.readdir(f.replacement)).toEqual([]);
    expect(f.responses).toEqual([]);
  },
);

test.each(["request", "lifetime"] as const)(
  "%s cancellation at the real gateway write boundary produces zero writes",
  async (kind) => {
    const f = await gatewaySession("save"),
      controller = new AbortController();
    const pending = f.session.handle(
      { ...request, request: { action: "record", runId: "run", skill } },
      controller.signal,
    );
    const denied = expect(pending).rejects.toThrow("AGENT_ENGINEERING_DENIED");
    await f.entered;
    if (kind === "request") controller.abort();
    else f.session.dispose();
    f.release();
    await denied;
    expect(f.writeFlags).toContain(true);
    expect(f.accesses[0].signal?.aborted).toBe(true);
    expect(f.accesses[0].current()).toBe(false);
    expect(await fs.readdir(f.original)).toEqual([]);
    expect(await fs.readdir(f.replacement)).toEqual([]);
    expect(f.responses).toEqual([]);
  },
);

test("unchanged bound factory persists through the real gateway and retains one service for reply proof", async () => {
  const f = await gatewaySession();
  await f.session.handle({ ...request, request: { action: "record", runId: "run", skill } });
  expect(f.writeFlags).toContain(true);
  expect(
    JSON.parse(await fs.readFile(path.join(f.original, ".amble/skill-effectiveness.json"), "utf8"))
      .outcomes,
  ).toHaveLength(1);
  expect(await fs.readdir(f.replacement)).toEqual([]);
  expect(await f.session.authorizeReply(f.responses[0])).toBe(true);
  expect(f.factory).toHaveBeenCalledOnce();
  expect(await f.session.consumeReply(f.responses[0])).toBe(true);
  expect(await f.session.consumeReply(f.responses[0])).toBe(false);
});

test("withdrawal after asynchronous admission is rejected at final synchronous consumption", async () => {
  const f = await gatewaySession();
  await f.session.handle({ ...request, request: { action: "record", runId: "run", skill } });
  expect(await f.session.authorizeReply(f.responses[0])).toBe(true);
  f.withdraw();
  expect(await f.session.consumeReply(f.responses[0])).toBe(false);
});

test("factory-bound preview retains explicit reviewed comparison admission without invoking a provider", async () => {
  const profile = {
    version: 1 as const,
    retrieval: "agent" as const,
    evidence: "none" as const,
    bytesPerSource: 1024 as const,
    verification: "none" as const,
  };
  const candidate = { ...skill, version: "2", digest: "b".repeat(64) };
  const preview: SkillComparisonPreview = {
    type: "comparison-preview",
    previewId: "c".repeat(64),
    baseline: skill,
    candidate,
    profiles: {
      baseline: profile,
      candidate: profile,
      baselineDigest: "d".repeat(64),
      candidateDigest: "e".repeat(64),
    },
    source: {
      agentId: "selected-agent",
      provider: "provider",
      model: "model",
      thinkingOptionId: null,
      revision: "selected-source",
    },
    benchmark: { id: "safe", revision: "1" },
    limits: {
      maxTotalModelCalls: 1500,
      maxModelCallsPerTask: 6,
      maxProposals: 0,
      maxTaskMs: 30000,
      maxRunMs: 300000,
      maxCostUsd: null,
    },
    experimentConsent: true,
    staticPreview: true,
    executionStarted: false,
  };
  const responses: ProjectSkillEffectivenessResponse[] = [];
  const admit = vi.fn(async (access: LearningProjectAccess) => {
    expect(access.root).toBe("/registered");
    expect(access.current()).toBe(true);
    expect(access.signal?.aborted).toBe(false);
    throw new Error("EXPLICIT_EVALUATOR_ADMISSION_TEST");
  });
  const session = createProjectSkillEffectivenessSession({
    authorize: async () => ({
      root: "/registered",
      projectId: "project",
      current: () => true,
      authorize: async () => true,
    }),
    service: (access) =>
      createAgentEngineeringLearning({
        resolveProject: async () => access,
        readSelectedMessage: async () => null,
        readSelectedCheck: async () => null,
        readPublication: async (_access, version) => ({ ...version, withdrawn: false }),
        capturePublicationCurrent: async (bound, _version, withdrawn) => () =>
          bound.current() && !withdrawn,
        readRun: async () => null,
        evaluation: {
          preview: async () => preview,
          assertPreviewCurrent: async () => undefined,
          admit,
          assertCurrent: async () => undefined,
        },
      }).effectiveness,
    emit: (response) => responses.push(response),
  });
  onTestFinished(() => session.dispose());
  await session.handle({
    ...request,
    request: {
      action: "previewComparison",
      baseline: skill,
      candidate,
      evaluationAgentId: "selected-agent",
    },
  });
  expect(responses[0].payload.result).toEqual(preview);
  expect(admit).not.toHaveBeenCalled();
  expect(await session.authorizeReply(responses[0])).toBe(true);
  expect(await session.consumeReply(responses[0])).toBe(true);
  await expect(
    session.handle({
      ...request,
      requestId: "compare",
      request: {
        action: "compare",
        baseline: skill,
        candidate,
        evaluationAgentId: "selected-agent",
        expectedPreviewId: preview.previewId,
      },
    }),
  ).rejects.toThrow("EXPLICIT_EVALUATOR_ADMISSION_TEST");
  expect(admit).toHaveBeenCalledOnce();
});
test("project outcome metadata requires original current authority and one-use reply proof", async () => {
  let allowed = true;
  const responses: ProjectSkillEffectivenessResponse[] = [];
  const service = new SkillEffectivenessService({
    load: async () => null,
    save: async () => undefined,
    readPublication: async () => null,
    observeRun: async () => null,
  });
  const session = createProjectSkillEffectivenessSession({
    authorize: async () => ({
      root: "/registered",
      projectId: "project",
      authorize: async () => allowed,
      current: () => allowed,
    }),
    service: () => service,
    emit: (response) => responses.push(response),
  });
  await session.handle(request);
  expect(await session.authorizeReply(structuredClone(responses[0]))).toBe(false);
  expect(await session.authorizeReply(responses[0])).toBe(true);
  expect(await session.consumeReply(responses[0])).toBe(true);
  expect(await session.consumeReply(responses[0])).toBe(false);
  await session.handle(request);
  allowed = false;
  expect(await session.authorizeReply(responses[1])).toBe(false);
  session.dispose();
  await expect(session.handle(request)).rejects.toThrow("SKILL_EFFECTIVENESS_DENIED");
});
