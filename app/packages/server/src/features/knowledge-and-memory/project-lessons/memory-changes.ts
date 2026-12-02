import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ProjectLessonsPorts, ProjectLessonsState } from "./contracts.js";
import { ProjectLessonsStateSchema } from "./contracts.js";
import {
  AgentMemoryError,
  assertMemoryAccess,
  memoryDigest,
  proposalDigest,
  MemoryProposalStateSchema,
  MemorySnapshotSchema,
  MemoryWriteSchema,
  MemoryScanSchema,
  MemoryChangeSchema,
  type MemoryAccess,
  type MemoryProposal,
  type MemoryChange,
  type MemoryProposalRequest,
  type MemoryProposalState,
  type MemorySnapshot,
  type MemoryScope,
  type MemoryWrite,
} from "./memory-contracts.js";

const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("propose"), write: MemoryWriteSchema }),
  z.strictObject({
    action: z.literal("decide"),
    id: z.string().min(1).max(120),
    expectedDigest: z.string().regex(/^[a-f0-9]{64}$/),
    decision: z.enum(["approve", "decline"]),
  }),
]);
/** Runs only through ProjectLessonsService's existing serialized proposal owner. */
export async function executeMemoryProposal(
  ports: ProjectLessonsPorts,
  access: MemoryAccess,
  raw: MemoryProposalRequest,
): Promise<MemoryProposal[]> {
  await assertMemoryAccess(access);
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success)
    throw new AgentMemoryError(
      parsed.error.issues.some((issue) => issue.code === "too_big") ? "LIMIT" : "INVALID",
    );
  const request = parsed.data;
  if (request.action === "decide" && access.actor !== "owner") throw new AgentMemoryError("DENIED");
  const owner = ports.memoryChanges;
  if (!owner) throw new AgentMemoryError("UNAVAILABLE");
  const consent = await owner.readConsent(access);
  await assertMemoryAccess(access);
  if (!consent.enabled) throw new AgentMemoryError("CONSENT_REQUIRED");
  const current = async () => {
    await assertMemoryAccess(access);
    const next = await owner.readConsent(access);
    await assertMemoryAccess(access);
    if (!next.enabled || next.revision !== consent.revision)
      throw new AgentMemoryError("CONSENT_REQUIRED");
  };
  let projectState: ProjectLessonsState | undefined;
  let state: MemoryProposalState;
  if (access.scope.kind === "project") {
    const loaded = ProjectLessonsStateSchema.safeParse(
      (await ports.load(access.scope.projectId)) ?? { version: 1, revision: 0, lessons: [] },
    );
    if (!loaded.success) throw new AgentMemoryError("UNAVAILABLE");
    projectState = loaded.data;
    const projectId = access.scope.projectId;
    if (projectState.lessons.some((row) => row.projectId !== projectId))
      throw new AgentMemoryError("UNAVAILABLE");
    state = {
      version: 1 as const,
      revision: projectState.revision,
      memoryProposals: projectState.memoryProposals ?? [],
    };
  } else {
    if (!owner.userProposals) throw new AgentMemoryError("UNAVAILABLE");
    const loaded = MemoryProposalStateSchema.safeParse(
      (await owner.userProposals.load(access.scope.ownerId)) ?? {
        version: 1,
        revision: 0,
        memoryProposals: [],
      },
    );
    if (!loaded.success) throw new AgentMemoryError("UNAVAILABLE");
    state = loaded.data;
  }
  await current();
  assertProposalState(state, access.scope);
  const evidenceCurrent = async (row: Pick<MemoryProposal, "evidence">) => {
    for (const evidence of row.evidence) {
      if (
        (access.scope.kind === "project" && evidence.projectId !== access.scope.projectId) ||
        !(await owner.validateEvidence(access, evidence))
      )
        throw new AgentMemoryError("EVIDENCE_CHANGED");
      await current();
    }
  };
  const save = async () => {
    await current();
    if (
      state.memoryProposals.length > 128 ||
      Buffer.byteLength(JSON.stringify(state)) > 2 * 1024 * 1024
    )
      throw new AgentMemoryError("LIMIT");
    if (access.scope.kind === "project")
      await ports.save(
        access.scope.projectId,
        { ...projectState!, memoryProposals: state.memoryProposals, revision: state.revision + 1 },
        state.revision,
      );
    else
      await owner.userProposals!.save(
        access.scope.ownerId,
        { ...state, revision: state.revision + 1 },
        state.revision,
        current,
      );
    await current();
  };
  const list = async () => {
    const visible: MemoryProposal[] = [];
    for (const row of state.memoryProposals) {
      if (access.actor === "agent" && row.agentId !== access.agentId) continue;
      // The owner's list is a display for review. One row whose source went stale must not hide
      // the rest or block declining it; approving still re-checks the evidence in `decide`.
      if (access.actor !== "owner") await evidenceCurrent(row);
      visible.push(row);
    }
    await current();
    return visible;
  };
  const propose = async (write: MemoryWrite) => {
    const requestDigest = memoryDigest({
      write,
      scope: access.scope,
      agentId: access.agentId,
    });
    const previous = state.memoryProposals.find(
      (row) => row.requestId === write.requestId && row.agentId === access.agentId,
    );
    if (previous) {
      if (previous.requestDigest !== requestDigest) throw new AgentMemoryError("CONFLICT");
      await evidenceCurrent(previous);
      return [previous];
    }
    await evidenceCurrent(write);
    const memory = MemorySnapshotSchema.parse(await owner.readMemory(access));
    await current();
    if (!memory.enabled) throw new AgentMemoryError("MEMORY_OFF");
    if (state.memoryProposals.length >= 128) {
      // Decided rows only keep history; drop the oldest of them before refusing a new proposal so
      // a bot is not locked out forever. Pending rows are never dropped. A retry that reuses the
      // requestId of a pruned row is staged as a new proposal for review.
      const decided = state.memoryProposals
        .filter((row) => row.decision !== "pending")
        .sort((a, b) => a.createdAt - b.createdAt);
      const drop = new Set(
        decided.slice(0, state.memoryProposals.length - 127).map((row) => row.id),
      );
      state.memoryProposals = state.memoryProposals.filter((row) => !drop.has(row.id));
    }
    if (state.memoryProposals.length >= 128) throw new AgentMemoryError("LIMIT");
    const change = resolveChange(memory, access, write, () => ports.newId?.() ?? randomUUID());
    const scan = MemoryScanSchema.parse(
      await owner.scanContent(`${change.entry.title}\n${change.entry.text}`, {
        source: "memory-admission",
      }),
    );
    await current();
    await evidenceCurrent({ evidence: change.entry.evidence });
    const body = {
      id: ports.newId?.() ?? randomUUID(),
      requestId: write.requestId,
      requestDigest,
      scope: access.scope,
      agentId: access.agentId,
      consentRevision: consent.revision,
      memoryRevision: memory.revision,
      change,
      evidence: change.entry.evidence,
      scan,
      createdAt: ports.now?.() ?? Date.now(),
    };
    const proposal: MemoryProposal = { ...body, digest: proposalDigest(body), decision: "pending" };
    state.memoryProposals.push(proposal);
    await save();
    return [proposal];
  };
  const decide = async (reviewRequest: Extract<MemoryProposalRequest, { action: "decide" }>) => {
    const proposal = state.memoryProposals.find((row) => row.id === reviewRequest.id);
    if (
      !proposal ||
      proposal.digest !== reviewRequest.expectedDigest ||
      proposal.consentRevision !== consent.revision
    )
      throw new AgentMemoryError("REVIEW_CHANGED");
    // Declining writes nothing and grants nothing, so it stays possible when the cited source has
    // gone stale; only an approval needs current evidence.
    if (reviewRequest.decision === "approve") await evidenceCurrent(proposal);
    const decision = reviewRequest.decision === "approve" ? "approved" : "declined";
    if (proposal.decision !== "pending") {
      if (proposal.decision !== decision) throw new AgentMemoryError("CONFLICT");
      return [proposal];
    }
    if (decision === "approved") {
      const authorizeWrite = async () => {
        await current();
        await evidenceCurrent(proposal);
      };
      const scan = MemoryScanSchema.parse(
        await owner.scanContent(`${proposal.change.entry.title}\n${proposal.change.entry.text}`, {
          source: "memory-admission",
        }),
      );
      await authorizeWrite();
      if (memoryDigest(scan) !== memoryDigest(proposal.scan))
        throw new AgentMemoryError("REVIEW_CHANGED");
      // The existing Memory owner performs atomic CAS and durable application-id recovery.
      await owner.apply(access, proposal, authorizeWrite);
      await authorizeWrite();
    }
    proposal.decision = decision;
    await save();
    return [proposal];
  };
  if (request.action === "list") return list();
  if (request.action === "propose") return propose(request.write);
  return decide(request);
}

function resolveChange(
  memory: MemorySnapshot,
  access: MemoryAccess,
  write: MemoryWrite,
  newId: () => string,
): MemoryChange {
  const input = write.change;
  let change: MemoryChange;
  if (input.action === "add") {
    if (memory.entries.length >= 40) throw new AgentMemoryError("LIMIT");
    change = {
      action: "add",
      entry: {
        id: newId(),
        title: input.title,
        text: input.text,
        revision: "proposed",
        enabled: true,
        evidence: write.evidence,
      },
    };
  } else {
    // Count occurrences, not merely matching entries. Never guess which occurrence to patch.
    const matches = memory.entries
      .filter((entry) => access.actor === "owner" || entry.enabled)
      .flatMap((entry) => {
        const positions: number[] = [];
        for (
          let at = entry.text.indexOf(input.match);
          at !== -1;
          at = entry.text.indexOf(input.match, at + 1)
        )
          positions.push(at);
        return positions.map((at) => ({ entry, at }));
      });
    if (matches.length !== 1) throw new AgentMemoryError("MATCH_NOT_UNIQUE");
    const { entry, at } = matches[0];
    const text =
      input.action === "patch"
        ? entry.text.slice(0, at) + input.replacement + entry.text.slice(at + input.match.length)
        : entry.text;
    if (text.length > 4000) throw new AgentMemoryError("LIMIT");
    if (!text.trim()) throw new AgentMemoryError("INVALID");
    change = {
      action: input.action,
      expectedEntryRevision: entry.revision,
      entry: {
        ...entry,
        text,
        evidence: [...entry.evidence, ...write.evidence].filter(
          (ref, i, all) =>
            all.findIndex((other) => memoryDigest(other) === memoryDigest(ref)) === i,
        ),
      },
    };
    if (change.entry.evidence.length > 8) throw new AgentMemoryError("LIMIT");
  }
  change = MemoryChangeSchema.parse(change);
  return change;
}

function assertProposalState(state: MemoryProposalState, scope: MemoryScope): void {
  if (new Set(state.memoryProposals.map((row) => row.id)).size !== state.memoryProposals.length)
    throw new AgentMemoryError("UNAVAILABLE");
  for (const row of state.memoryProposals) {
    const { digest, decision: _decision, ...body } = row;
    if (digest !== proposalDigest(body) || memoryDigest(row.scope) !== memoryDigest(scope))
      throw new AgentMemoryError("UNAVAILABLE");
  }
}
