import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { emptyBrief, type Decision } from "@amble/protocol/project-memory";
import {
  createAgentEngineeringLearning,
  selectedMessageEvidence,
  type AgentEngineeringLearningPorts,
  type LearningProjectAccess,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
let fixtureRoot: string;
beforeEach(async () => {
  fixtureRoot = await createTempDir("amble-ecc-learning-", { cleanup: "manual" });
});
afterEach(async () => {
  await removeTempDir(fixtureRoot);
});
async function fixture() {
  const root = path.join(fixtureRoot, "worktree");
  const main = path.join(fixtureRoot, "main");
  await fs.mkdir(root);
  await fs.mkdir(main);
  let allowed = true;
  let sourceRevision = "message-revision";
  const access: LearningProjectAccess = {
    projectId: "project",
    root,
    authorize: async () => allowed,
    current: () => allowed,
  };
  const message = () => ({
    id: "message",
    conversationId: "conversation",
    provider: "provider",
    role: "user" as const,
    text: "Use current test evidence.",
    timestamp: "2026-10-24T00:00:00.000Z",
    revision: sourceRevision,
    sourceRevision: null,
  });
  const ports: AgentEngineeringLearningPorts = {
    resolveProject: async (id) => (id === "project" ? access : null),
    resolveRepository: async () => ({
      access: { ...access, root: main },
      worktreeLabel: "worktree",
    }),
    readSelectedMessage: async () => message(),
    readSelectedCheck: async () => null,
    readPublication: async (_access, skill) => ({ ...skill, withdrawn: false }),
    readRun: async () => null,
    now: () => 1_792_800_000_000,
  };
  const service = createAgentEngineeringLearning(ports);
  const ref = selectedMessageEvidence("project", message());
  const caller = { projectId: "project", actor: "owner" as const, authorize: async () => allowed };
  return {
    root,
    main,
    ports,
    service,
    caller,
    ref,
    deny: () => {
      allowed = false;
    },
    change: () => {
      sourceRevision = "changed";
    },
  };
}
test("real gateway persists reviewed Memory decision and proposal provenance across service recreation", async () => {
  const f = await fixture();
  const proposal = await f.service.lessons.execute(f.caller, {
    action: "propose",
    title: "Verify affected checks",
    text: "Use current test evidence.",
    applicability: "Before review",
    evidence: [f.ref],
  });
  if (proposal.type !== "proposed") throw Error("expected proposal");
  await f.service.lessons.execute(f.caller, {
    action: "review",
    id: proposal.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  const brief = JSON.parse(
    await fs.readFile(path.join(f.root, ".amble/project-brief.json"), "utf8"),
  );
  expect(brief.owner).toBe("amble-project-brief");
  expect(brief.decisions[0]).toMatchObject({
    text: "Use current test evidence.",
    origin: { conversationId: "conversation", provider: "provider", method: "explicit-save" },
    recall: true,
  });
  const reopened = createAgentEngineeringLearning(f.ports);
  const recall = await reopened.lessons.execute(f.caller, {
    action: "recall",
    ids: [proposal.lesson.id],
  });
  expect(recall.type).toBe("recall");
  await reopened.lessons.execute(f.caller, {
    action: "withdraw",
    id: proposal.lesson.id,
    expectedRevision: 2,
  });
  expect(
    JSON.parse(await fs.readFile(path.join(f.root, ".amble/project-brief.json"), "utf8"))
      .decisions[0].recall,
  ).toBe(false);
});

test.each(["edit", "off"] as const)(
  "matching-decision review rechecks Memory CAS after deferred evidence and remains retryable after %s",
  async (change) => {
    const f = await fixture();
    const input = {
      action: "propose",
      title: "Saved policy",
      text: "Keep exact evidence",
      applicability: "Before review",
      evidence: [f.ref],
    };
    const first = await f.service.lessons.execute(f.caller, input);
    if (first.type !== "proposed") throw Error("expected proposal");
    await f.service.lessons.execute(f.caller, {
      action: "review",
      id: first.lesson.id,
      expectedRevision: 1,
      outcome: "accept",
      acknowledgedConflicts: [],
    });
    const proposed = await f.service.lessons.execute(f.caller, input);
    if (proposed.type !== "proposed") throw Error("expected proposal");
    const briefFile = path.join(f.root, ".amble/project-brief.json"),
      lessonsFile = path.join(f.root, ".amble/project-lessons.json");
    const originalBrief = await fs.readFile(briefFile, "utf8"),
      originalLessons = await fs.readFile(lessonsFile, "utf8");
    let enter!: () => void,
      release!: () => void,
      waiting = true;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const read = f.ports.readSelectedMessage;
    f.ports.readSelectedMessage = async (...args) => {
      if (waiting) {
        waiting = false;
        enter();
        await released;
      }
      return read(...args);
    };
    const review = {
      action: "review",
      id: proposed.lesson.id,
      expectedRevision: 1,
      outcome: "accept",
      acknowledgedConflicts: [],
    };
    const pending = f.service.lessons.execute(f.caller, review);
    const denied = expect(pending).rejects.toThrow("PROJECT_LESSONS_DECISION_CHANGED");
    await entered;
    const changed = JSON.parse(originalBrief);
    if (change === "off") changed.recall = false;
    else changed.decisions[0].text = "Owner correction during evidence read";
    const changedBytes = JSON.stringify(changed);
    await fs.writeFile(briefFile, changedBytes);
    release();
    await denied;
    expect(await fs.readFile(lessonsFile, "utf8")).toBe(originalLessons);
    expect(await fs.readFile(briefFile, "utf8")).toBe(changedBytes);
    await fs.writeFile(briefFile, originalBrief);
    const retried = await f.service.lessons.execute(f.caller, review);
    expect(retried.type === "reviewed" && retried.lesson.status).toBe("reviewed");
  },
);

test("repository raw ID local never collides with local decision ownership during edit or withdrawal", async () => {
  const f = await fixture(),
    now = "2026-10-24T00:00:00.000Z";
  const local: Decision = {
    id: "worktree",
    kind: "decision",
    title: "Worktree policy",
    text: "Local rule",
    recall: true,
    createdAt: now,
    updatedAt: now,
    origin: { method: "explicit-save", conversationId: "local-origin", provider: "provider" },
  };
  const repository: Decision = {
    ...local,
    id: "local",
    title: "Repository policy",
    text: "Repository rule",
    origin: { method: "explicit-save", conversationId: "repository-origin", provider: "provider" },
  };
  const provenance = {
    sourceWorktree: "original-tree",
    authorAgent: "original-agent",
    savedAt: now,
    basedOnRevision: null,
  };
  await fs.mkdir(path.join(f.root, ".amble"));
  await fs.mkdir(path.join(f.main, ".amble"));
  const localFile = path.join(f.root, ".amble/project-brief.json"),
    repositoryFile = path.join(f.main, ".amble/repository-brief.json");
  await fs.writeFile(localFile, JSON.stringify({ ...emptyBrief(), decisions: [local] }));
  await fs.writeFile(
    path.join(f.root, ".amble/memory-scope.json"),
    JSON.stringify({ owner: "amble-memory-scope", version: 1, scope: "repository" }),
  );
  const originalRepository = JSON.stringify({
    owner: "amble-repository-memory",
    version: 1,
    entries: [{ decision: repository, provenance }],
  });
  await fs.writeFile(repositoryFile, originalRepository);
  const propose = async (title: string, text: string) => {
    const result = await f.service.lessons.execute(f.caller, {
      action: "propose",
      title,
      text,
      applicability: "Project",
      evidence: [f.ref],
    });
    if (result.type !== "proposed") throw Error("expected proposal");
    return result.lesson;
  };
  const localLesson = await propose(local.title, local.text);
  await f.service.lessons.execute(f.caller, {
    action: "review",
    id: localLesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  await f.service.lessons.execute(f.caller, {
    action: "withdraw",
    id: localLesson.id,
    expectedRevision: 2,
  });
  expect(await fs.readFile(repositoryFile, "utf8")).toBe(originalRepository);
  const localAfterWithdrawal = await fs.readFile(localFile, "utf8");
  expect(JSON.parse(localAfterWithdrawal).decisions[0]).toMatchObject({
    id: local.id,
    recall: false,
    origin: local.origin,
  });
  const old = await propose(repository.title, repository.text);
  const reviewed = await f.service.lessons.execute(f.caller, {
    action: "review",
    id: old.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  if (reviewed.type !== "reviewed" || !reviewed.lesson.decisionId) throw Error("expected review");
  expect(reviewed.lesson.decisionId).toBe("repository:local");
  const corrected = await propose(repository.title, "Corrected repository rule");
  await f.service.lessons.execute(f.caller, {
    action: "review",
    id: corrected.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [reviewed.lesson.decisionId],
    supersedes: old.id,
  });
  expect(await fs.readFile(localFile, "utf8")).toBe(localAfterWithdrawal);
  expect(JSON.parse(await fs.readFile(repositoryFile, "utf8")).entries).toEqual([
    {
      decision: {
        ...repository,
        text: "Corrected repository rule",
        updatedAt: new Date(f.ports.now!()).toISOString(),
      },
      provenance,
    },
  ]);
  await f.service.lessons.execute(f.caller, {
    action: "withdraw",
    id: corrected.id,
    expectedRevision: 2,
  });
  expect(await fs.readFile(localFile, "utf8")).toBe(localAfterWithdrawal);
  expect(JSON.parse(await fs.readFile(repositoryFile, "utf8")).entries[0]).toMatchObject({
    decision: {
      id: "local",
      text: "Corrected repository rule",
      recall: false,
      origin: repository.origin,
    },
    provenance,
  });
});
test("explicit repository Memory scope uses authorized existing repository artifact and preserves local preferences", async () => {
  const f = await fixture();
  await fs.mkdir(path.join(f.root, ".amble"));
  await fs.writeFile(
    path.join(f.root, ".amble/memory-scope.json"),
    JSON.stringify({ owner: "amble-memory-scope", version: 1, scope: "repository" }),
  );
  const proposal = await f.service.lessons.execute(f.caller, {
    action: "propose",
    title: "Repository convention",
    text: "Use the project gateway.",
    applicability: "File reads",
    evidence: [f.ref],
  });
  if (proposal.type !== "proposed") throw Error("expected proposal");
  await f.service.lessons.execute(f.caller, {
    action: "review",
    id: proposal.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  const shared = JSON.parse(
    await fs.readFile(path.join(f.main, ".amble/repository-brief.json"), "utf8"),
  );
  expect(shared.entries[0].provenance.sourceWorktree).toBe("worktree");
  expect(shared.entries[0].decision.origin.conversationId).toBe("conversation");
  await expect(fs.stat(path.join(f.root, ".amble/project-brief.json"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});
test("Memory Off, stale selected source and revoked project cannot publish decisions", async () => {
  const f = await fixture();
  const proposal = await f.service.lessons.execute(f.caller, {
    action: "propose",
    title: "Correction",
    text: "Current text",
    applicability: "Project",
    evidence: [f.ref],
  });
  if (proposal.type !== "proposed") throw Error("expected proposal");
  f.change();
  await expect(
    f.service.lessons.execute(f.caller, {
      action: "review",
      id: proposal.lesson.id,
      expectedRevision: 1,
      outcome: "accept",
      acknowledgedConflicts: [],
    }),
  ).rejects.toThrow("PROJECT_LESSONS_EVIDENCE_CHANGED");
  await fs.writeFile(
    path.join(f.root, ".amble/memory-scope.json"),
    JSON.stringify({ owner: "amble-memory-scope", version: 1, scope: "off" }),
  );
  await expect(
    f.service.lessons.execute(f.caller, {
      action: "propose",
      title: "New correction",
      text: "Text",
      applicability: "Project",
      evidence: [f.ref],
    }),
  ).rejects.toThrow("PROJECT_LESSONS_MEMORY_OFF");
  f.deny();
  await expect(f.service.lessons.execute(f.caller, { action: "list" })).rejects.toThrow(
    "PROJECT_LESSONS_DENIED",
  );
  await expect(fs.stat(path.join(f.root, ".amble/project-brief.json"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});
test("malformed existing Memory is never replaced by reviewed lessons", async () => {
  const f = await fixture();
  await fs.mkdir(path.join(f.root, ".amble"));
  const file = path.join(f.root, ".amble/project-brief.json");
  await fs.writeFile(file, '{"owner":"somebody-else"}');
  await expect(f.service.lessons.execute(f.caller, { action: "list" })).rejects.toThrow(
    "AGENT_ENGINEERING_STORAGE_INVALID",
  );
  expect(await fs.readFile(file, "utf8")).toBe('{"owner":"somebody-else"}');
});
test("explicit supersession updates existing Memory identity and withdrawing old lesson preserves the replacement", async () => {
  const f = await fixture();
  const first = await f.service.lessons.execute(f.caller, {
    action: "propose",
    title: "Check policy",
    text: "Old policy",
    applicability: "Checks",
    evidence: [f.ref],
  });
  if (first.type !== "proposed") throw Error("expected proposal");
  const accepted = await f.service.lessons.execute(f.caller, {
    action: "review",
    id: first.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [],
  });
  if (accepted.type !== "reviewed") throw Error("expected review");
  const second = await f.service.lessons.execute(f.caller, {
    action: "propose",
    title: "Check policy",
    text: "Corrected policy",
    applicability: "Checks",
    evidence: [f.ref],
  });
  if (second.type !== "proposed") throw Error("expected proposal");
  await f.service.lessons.execute(f.caller, {
    action: "review",
    id: second.lesson.id,
    expectedRevision: 1,
    outcome: "accept",
    acknowledgedConflicts: [accepted.lesson.decisionId],
    supersedes: first.lesson.id,
  });
  await f.service.lessons.execute(f.caller, {
    action: "withdraw",
    id: first.lesson.id,
    expectedRevision: 3,
  });
  const brief = JSON.parse(
    await fs.readFile(path.join(f.root, ".amble/project-brief.json"), "utf8"),
  );
  expect(brief.decisions).toHaveLength(1);
  expect(brief.decisions[0]).toMatchObject({
    text: "Corrected policy",
    recall: true,
    origin: { conversationId: "conversation" },
  });
});
