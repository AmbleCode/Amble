import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import type { Decision } from "@getpaseo/protocol/project-memory";
import {
  AgentMemoryError,
  type MemoryAccess,
  type MemoryProposal,
} from "../../knowledge-and-memory/project-lessons/index.js";
import type { LearningProjectAccess } from "./contracts.js";
import {
  createProjectMemoryChanges,
  toMemoryFailure,
  type LoadedProjectMemory,
} from "./memory-changes.js";

const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const decision = (over: Partial<Decision> = {}): Decision => ({
  id: "d1",
  kind: "decision",
  title: "Style",
  text: "Old text.",
  recall: true,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  origin: { conversationId: "bot", provider: null, method: "explicit-save" },
  ...over,
});

function setup() {
  const state = {
    decisions: [decision()],
    revision: 1,
    recall: true,
    loadFails: false,
    mutations: 0,
    afterMutate: undefined as undefined | ((state: ReturnType<typeof setup>["state"]) => void),
    mutateError: undefined as Error | undefined,
    owner: true,
  };
  const access: LearningProjectAccess = {
    projectId: "scope",
    root: "/unused",
    current: () => true,
    authorize: async () => true,
  };
  const load = async (): Promise<LoadedProjectMemory> => {
    if (state.loadFails) throw new Error("AGENT_ENGINEERING_STORAGE_UNAVAILABLE");
    return {
      revision: `r${state.revision}`,
      enabled: state.recall,
      decisions: structuredClone(state.decisions),
      local: { data: { recall: state.recall, blockedConversations: [] } },
      preference: { data: { scope: "worktree" } },
    };
  };
  const changes = createProjectMemoryChanges({
    ports: {
      validateMessage: async () => true,
      scanContent: () => ({ findings: [], severity: "none" }),
    },
    project: async () => access,
    loadMemory: load,
    mutateMemory: async (_access, expected) => {
      state.mutations++;
      if (expected !== `r${state.revision}`) throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
      state.afterMutate?.(state);
      if (state.mutateError) throw state.mutateError;
      return undefined;
    },
    fingerprint,
  });
  const ownerAccess: MemoryAccess = {
    scope: { kind: "project", projectId: "scope" },
    ownerId: "owner",
    actor: "owner",
    agentId: "owner",
    authorize: async () => state.owner,
    memoryEnabled: async () => true,
  };
  const proposal = (change: MemoryProposal["change"], memoryRevision = "r1"): MemoryProposal => ({
    id: "p1",
    requestId: "req",
    requestDigest: "a".repeat(64),
    digest: "b".repeat(64),
    scope: { kind: "project", projectId: "scope" },
    agentId: "bot",
    consentRevision: "c",
    memoryRevision,
    change,
    evidence: change.entry.evidence,
    scan: { findings: [], severity: "none" },
    createdAt: 0,
    decision: "pending",
  });
  const entry = (text: string, revision = fingerprint(decision())) => ({
    id: "d1",
    title: "Style",
    text,
    revision,
    enabled: true,
    evidence: [{ projectId: "scope", conversationId: "bot", messageId: "m", revision: "x" }],
  });
  return { state, changes, ownerAccess, proposal, entry };
}
const authorize = async () => undefined;

describe("project Memory change ports", () => {
  test("a write that landed before the error is recovered by read-back, not replayed", async () => {
    const f = setup();
    f.state.afterMutate = (s) => {
      s.decisions = [decision({ text: "New text." })];
      s.revision = 2;
    };
    f.state.mutateError = new Error("AGENT_ENGINEERING_STORAGE_UNAVAILABLE");
    const p = f.proposal({
      action: "patch",
      entry: f.entry("New text."),
      expectedEntryRevision: fingerprint(decision()),
    });
    await f.changes.apply(f.ownerAccess, p, authorize);
    expect(f.state.mutations).toBe(1);
    // Retrying the same proposal after the landed write performs no second mutation.
    f.state.mutateError = undefined;
    await f.changes.apply(f.ownerAccess, p, authorize);
    expect(f.state.mutations).toBe(1);
  });

  test("an error with an unexplained revision change is unknown, not a retry", async () => {
    const f = setup();
    f.state.afterMutate = (s) => {
      // Somebody else edited concurrently; our write's fate is not provable.
      s.decisions = [decision({ text: "Third party." })];
      s.revision = 2;
    };
    f.state.mutateError = new Error("AGENT_ENGINEERING_STORAGE_UNAVAILABLE");
    await expect(
      f.changes.apply(
        f.ownerAccess,
        f.proposal({
          action: "patch",
          entry: f.entry("New text."),
          expectedEntryRevision: fingerprint(decision()),
        }),
        authorize,
      ),
    ).rejects.toMatchObject({ code: "APPLY_UNKNOWN" });
    expect(f.state.mutations).toBe(1);
  });

  test("an unreadable store after an error is unknown", async () => {
    const f = setup();
    f.state.afterMutate = (s) => {
      s.loadFails = true;
    };
    f.state.mutateError = new Error("AGENT_ENGINEERING_STORAGE_UNAVAILABLE");
    await expect(
      f.changes.apply(
        f.ownerAccess,
        f.proposal({
          action: "patch",
          entry: f.entry("New text."),
          expectedEntryRevision: fingerprint(decision()),
        }),
        authorize,
      ),
    ).rejects.toMatchObject({ code: "APPLY_UNKNOWN" });
  });

  test("a write that visibly did not happen is a definitive failure, not unknown", async () => {
    const f = setup();
    f.state.mutateError = new Error("AGENT_ENGINEERING_STORAGE_CONFLICT");
    await expect(
      f.changes.apply(
        f.ownerAccess,
        f.proposal({
          action: "patch",
          entry: f.entry("New text."),
          expectedEntryRevision: fingerprint(decision()),
        }),
        authorize,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  test("a success that cannot be confirmed by read-back is unknown", async () => {
    const f = setup();
    await expect(
      f.changes.apply(
        f.ownerAccess,
        f.proposal({
          action: "patch",
          entry: f.entry("New text."),
          expectedEntryRevision: fingerprint(decision()),
        }),
        authorize,
      ),
    ).rejects.toMatchObject({ code: "APPLY_UNKNOWN" });
  });

  test("stale snapshot or entry revision fails closed before any write", async () => {
    const f = setup();
    const change = {
      action: "patch" as const,
      entry: f.entry("New text."),
      expectedEntryRevision: fingerprint(decision()),
    };
    await expect(
      f.changes.apply(f.ownerAccess, f.proposal(change, "r0"), authorize),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      f.changes.apply(
        f.ownerAccess,
        f.proposal({ ...change, expectedEntryRevision: "stale" }),
        authorize,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      f.changes.apply(
        f.ownerAccess,
        f.proposal({ action: "add", entry: f.entry("Dup.") }),
        authorize,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(f.state.mutations).toBe(0);
  });

  test("only an owner actor can apply, and contribution Off refuses", async () => {
    const f = setup();
    const change = {
      action: "patch" as const,
      entry: f.entry("New text."),
      expectedEntryRevision: fingerprint(decision()),
    };
    await expect(
      f.changes.apply({ ...f.ownerAccess, actor: "agent" }, f.proposal(change), authorize),
    ).rejects.toMatchObject({ code: "DENIED" });
    await expect(
      f.changes.apply(
        { ...f.ownerAccess, scope: { kind: "user", ownerId: "owner" } },
        f.proposal(change),
        authorize,
      ),
    ).rejects.toMatchObject({ code: "DENIED" });
    f.state.recall = false;
    await expect(
      f.changes.apply(f.ownerAccess, f.proposal(change), authorize),
    ).rejects.toMatchObject({ code: "MEMORY_OFF" });
    expect(f.state.mutations).toBe(0);
  });

  test("the write-time owner check aborts the write", async () => {
    const f = setup();
    await expect(
      f.changes.apply(
        f.ownerAccess,
        f.proposal({
          action: "patch",
          entry: f.entry("New text."),
          expectedEntryRevision: fingerprint(decision()),
        }),
        async () => {
          throw new AgentMemoryError("DENIED");
        },
      ),
    ).rejects.toMatchObject({ code: "DENIED" });
    expect(f.state.mutations).toBe(0);
  });

  test("readConsent ignores content edits so one approval does not stale the others", async () => {
    const f = setup();
    const before = await f.changes.readConsent(f.ownerAccess);
    f.state.decisions = [decision({ text: "Edited." })];
    f.state.revision = 2;
    expect((await f.changes.readConsent(f.ownerAccess)).revision).toBe(before.revision);
    f.state.recall = false;
    const off = await f.changes.readConsent(f.ownerAccess);
    expect(off.enabled).toBe(false);
    expect(off.revision).not.toBe(before.revision);
  });

  test("failures map to the closed vocabulary and never leak raw messages", () => {
    expect(toMemoryFailure(new Error("ENOENT: /Users/secret/path")).code).toBe("UNAVAILABLE");
    expect(toMemoryFailure(new Error("AGENT_ENGINEERING_DENIED")).code).toBe("DENIED");
  });
});
