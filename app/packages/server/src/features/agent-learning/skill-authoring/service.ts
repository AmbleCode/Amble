import { randomUUID } from "node:crypto";
import { SECRET } from "../../../server/orchestration-skills/setup-import-validation.js";
import { validateSkillConformance } from "./conformance.js";
import {
  SKILL_AUTHORING_LIMITS as LIMITS,
  SkillAuthoringError,
  sha256,
  type ContentScanner,
  type ScanOutcome,
  type SkillOwner,
  type SkillPatchEdit,
  type SkillProposalInput,
  type SkillReference,
  type SkillScope,
  type StoredSkillProposal,
} from "./contracts.js";
import { diffSkillContent, type SkillDiff } from "./diff.js";
import { scanSkillFiles } from "./scan.js";
import type { SkillAuthoringStore } from "./store.js";
import type { SkillTarget, SkillWriterPort } from "./writer.js";

const CREATE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const EXISTING_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
// Companions are inert text only; the import policy that rejects hooks and scripts applies here too.
const REFERENCE_PATH =
  /^(?:references|assets)\/(?:[A-Za-z0-9][A-Za-z0-9._-]*\/){0,2}[A-Za-z0-9][A-Za-z0-9._-]*\.(?:md|txt|json|ya?ml|csv)$/u;

export interface SkillAuthoringDeps {
  store: SkillAuthoringStore;
  writer: SkillWriterPort;
  /** Advisory scanner. Absent or failing means "unscanned", which needs explicit owner acknowledgement. */
  scanner?: ContentScanner;
  /**
   * Fail-closed check that the proposer may propose for this scope: the agent belongs to the
   * project and the project is registered. User-scope proposals still name the proposer's project.
   */
  authorizeSubmit(
    proposedBy: SkillProposalInput["proposedBy"],
    scope: SkillScope,
  ): Promise<boolean>;
  now?: () => number;
  newId?: () => string;
}

export interface SkillProposalSummary {
  proposalId: string;
  action: StoredSkillProposal["action"];
  skillName: string;
  scope: SkillScope;
  projectId: string;
  status: StoredSkillProposal["status"];
  origin: StoredSkillProposal["origin"];
  proposedBy: StoredSkillProposal["proposedBy"];
  rationale: string;
  createdAt: number;
  decidedAt?: number;
  scanSeverity: StoredSkillProposal["scan"]["severity"];
  scanStatus: StoredSkillProposal["scan"]["status"];
}
export interface SkillProposalReview {
  proposal: StoredSkillProposal;
  diff: SkillDiff;
  /** Digest the owner must echo back to approve exactly what was shown. */
  digest: string;
  currentRevision: string | null;
  /** True when the skill changed (or appeared/vanished) since the proposal's base. */
  stale: boolean;
}

function summarize(p: StoredSkillProposal): SkillProposalSummary {
  return {
    proposalId: p.proposalId,
    action: p.action,
    skillName: p.skillName,
    scope: p.scope,
    projectId: p.projectId,
    status: p.status,
    origin: p.origin,
    proposedBy: p.proposedBy,
    rationale: p.rationale,
    createdAt: p.createdAt,
    ...(p.decidedAt === undefined ? {} : { decidedAt: p.decidedAt }),
    scanSeverity: p.scan.severity,
    scanStatus: p.scan.status,
  };
}

export function proposalDigest(
  p: Pick<
    StoredSkillProposal,
    "action" | "skillName" | "scope" | "projectId" | "baseRevision" | "afterContent" | "references"
  >,
): string {
  return sha256(
    JSON.stringify({
      v: 1,
      action: p.action,
      skillName: p.skillName,
      scope: p.scope,
      projectId: p.projectId,
      base: p.baseRevision ?? null,
      after: p.afterContent,
      references: [...p.references].sort((a, b) => a.path.localeCompare(b.path)),
    }),
  );
}

function applyPatch(content: string, edits: readonly SkillPatchEdit[]): string {
  let next = content;
  for (const edit of edits) {
    if (!edit.oldText) throw new SkillAuthoringError("SKILL_AUTHORING_INVALID");
    const first = next.indexOf(edit.oldText);
    if (first < 0) throw new SkillAuthoringError("SKILL_AUTHORING_PATCH_NO_MATCH");
    if (next.indexOf(edit.oldText, first + 1) >= 0)
      throw new SkillAuthoringError("SKILL_AUTHORING_PATCH_AMBIGUOUS");
    next = next.slice(0, first) + edit.newText + next.slice(first + edit.oldText.length);
  }
  return next;
}

interface Resolved {
  before: string | null;
  after: string | null;
  baseRevision?: string;
  references: SkillReference[];
  patch?: SkillPatchEdit[];
}

function invalid(): never {
  throw new SkillAuthoringError("SKILL_AUTHORING_INVALID");
}

export class SkillAuthoringService {
  private readonly deciding = new Set<string>();
  private readonly now: () => number;
  private readonly newId: () => string;
  constructor(private readonly deps: SkillAuthoringDeps) {
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? randomUUID;
  }

  private target(p: Pick<StoredSkillProposal, "scope" | "projectId" | "skillName">): SkillTarget {
    return {
      scope: p.scope,
      ...(p.scope === "project" ? { projectId: p.projectId } : {}),
      name: p.skillName,
    };
  }

  /** Proposal-only. Nothing here writes a skill; the owner decides through approve/reject. */
  async submitSkillProposal(
    input: SkillProposalInput,
  ): Promise<{ proposalId: string; status: "pending" }> {
    this.validateShape(input);
    if (!(await this.deps.authorizeSubmit(input.proposedBy, input.scope)))
      throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
    if (input.requestId) {
      const existing = await this.deps.store.read((s) =>
        s.proposals.find(
          (p) =>
            p.requestId === input.requestId && p.proposedBy.agentId === input.proposedBy.agentId,
        ),
      );
      if (existing) return { proposalId: existing.proposalId, status: "pending" };
    }
    const projectId = input.proposedBy.projectId;
    const target: SkillTarget = {
      scope: input.scope,
      ...(input.scope === "project" ? { projectId } : {}),
      name: input.skillName,
    };
    const current = await this.deps.writer.read(target);
    const { before, after, baseRevision, references, patch } = this.resolve(input, current);
    const files = [
      ...(after === null ? [] : [{ path: "SKILL.md", content: after }]),
      ...references.map((file) => ({ path: file.path, content: file.content })),
    ];
    const scan: ScanOutcome =
      input.action === "archive"
        ? { status: "scanned", severity: "none", findings: [] }
        : await scanSkillFiles(this.deps.scanner, files);
    const proposal: StoredSkillProposal = {
      proposalId: this.newId(),
      ...(input.requestId ? { requestId: input.requestId } : {}),
      action: input.action,
      skillName: input.skillName,
      scope: input.scope,
      projectId,
      ...(baseRevision ? { baseRevision } : {}),
      beforeContent: before,
      afterContent: after,
      references,
      ...(patch ? { patch } : {}),
      rationale: input.rationale.trim(),
      evidence: input.evidence.map((e) => ({ kind: e.kind, ref: e.ref })),
      origin: input.origin,
      proposedBy: { agentId: input.proposedBy.agentId, projectId },
      createdAt: this.now(),
      status: "pending",
      digest: "",
      scan,
    };
    proposal.digest = proposalDigest(proposal);
    await this.deps.store.update((state) => {
      const pending = state.proposals.filter((p) => p.status === "pending");
      if (
        pending.filter((p) => p.proposedBy.agentId === proposal.proposedBy.agentId).length >=
          LIMITS.pendingPerAgent ||
        pending.filter((p) => p.projectId === projectId).length >= LIMITS.pendingPerProject
      )
        throw new SkillAuthoringError("SKILL_AUTHORING_LIMIT");
      // A newer pending proposal for the same skill replaces the proposer's older pending one.
      state.proposals = state.proposals.filter(
        (p) =>
          !(
            p.status === "pending" &&
            p.skillName === proposal.skillName &&
            p.scope === proposal.scope &&
            p.projectId === proposal.projectId &&
            p.proposedBy.agentId === proposal.proposedBy.agentId
          ),
      );
      state.proposals.push(proposal);
      const decided = state.proposals.filter((p) => p.status !== "pending");
      if (decided.length > LIMITS.retainedDecided) {
        const drop = new Set(
          decided
            .sort((a, b) => (a.decidedAt ?? a.createdAt) - (b.decidedAt ?? b.createdAt))
            .slice(0, decided.length - LIMITS.retainedDecided)
            .map((p) => p.proposalId),
        );
        state.proposals = state.proposals.filter((p) => !drop.has(p.proposalId));
      }
    });
    return { proposalId: proposal.proposalId, status: "pending" };
  }

  private validateShape(input: SkillProposalInput): void {
    if (
      !input ||
      !["create", "patch", "archive"].includes(input.action) ||
      !["project", "user"].includes(input.scope) ||
      !["learn", "refine", "curator", "agent"].includes(input.origin) ||
      typeof input.skillName !== "string" ||
      !(input.action === "create" ? CREATE_NAME : EXISTING_NAME).test(input.skillName) ||
      !input.proposedBy?.agentId ||
      !input.proposedBy.projectId ||
      input.proposedBy.agentId.length > 200 ||
      input.proposedBy.projectId.length > 200 ||
      (input.requestId !== undefined &&
        (typeof input.requestId !== "string" || input.requestId.length > 120))
    )
      invalid();
    this.validateNarrative(input);
  }

  private validateNarrative(input: SkillProposalInput): void {
    if (
      typeof input.rationale !== "string" ||
      !input.rationale.trim() ||
      input.rationale.length > LIMITS.rationale ||
      !Array.isArray(input.evidence) ||
      input.evidence.length > LIMITS.evidence ||
      input.evidence.some(
        (e) =>
          typeof e?.kind !== "string" ||
          typeof e?.ref !== "string" ||
          e.kind.length > 40 ||
          e.ref.length > 300,
      )
    )
      invalid();
  }

  private resolve(
    input: SkillProposalInput,
    current: Awaited<ReturnType<SkillWriterPort["read"]>>,
  ): Resolved {
    const references = (input.references ?? []).map((r) => ({ path: r.path, content: r.content }));
    if (input.action === "archive") return this.resolveArchive(input, current, references);
    const edited =
      input.action === "create"
        ? this.resolveCreate(input, current, references)
        : this.resolvePatch(input, current, references);
    if (SECRET.test(edited.after) || references.some((r) => SECRET.test(r.content)))
      throw new SkillAuthoringError("SKILL_AUTHORING_INVALID");
    this.assertConforms(input.skillName, edited.after, references);
    return {
      before: current?.content ?? null,
      after: edited.after,
      ...(current ? { baseRevision: current.revision } : {}),
      references,
      ...(edited.patch ? { patch: edited.patch } : {}),
    };
  }

  private resolveArchive(
    input: SkillProposalInput,
    current: Awaited<ReturnType<SkillWriterPort["read"]>>,
    references: SkillReference[],
  ): Resolved {
    if (!current) throw new SkillAuthoringError("SKILL_AUTHORING_NOT_FOUND");
    if (input.content !== undefined || input.patch || references.length) invalid();
    if (input.baseRevision && input.baseRevision !== current.revision)
      throw new SkillAuthoringError("SKILL_AUTHORING_STALE");
    return { before: current.content, after: null, baseRevision: current.revision, references };
  }

  private resolveCreate(
    input: SkillProposalInput,
    current: Awaited<ReturnType<SkillWriterPort["read"]>>,
    references: SkillReference[],
  ): { after: string; patch?: SkillPatchEdit[] } {
    if (typeof input.content !== "string" || input.patch || input.baseRevision) invalid();
    if (current) throw new SkillAuthoringError("SKILL_AUTHORING_EXISTS");
    this.validateReferences(references);
    return { after: input.content as string };
  }

  private resolvePatch(
    input: SkillProposalInput,
    current: Awaited<ReturnType<SkillWriterPort["read"]>>,
    references: SkillReference[],
  ): { after: string; patch?: SkillPatchEdit[] } {
    if (!current) throw new SkillAuthoringError("SKILL_AUTHORING_NOT_FOUND");
    if (references.length) invalid();
    if (input.baseRevision && input.baseRevision !== current.revision)
      throw new SkillAuthoringError("SKILL_AUTHORING_STALE");
    if ((input.content === undefined) === (input.patch === undefined)) invalid();
    let after = input.content ?? "";
    let patch: SkillPatchEdit[] | undefined;
    if (input.patch) {
      if (!input.patch.length || input.patch.length > LIMITS.patchEdits) invalid();
      patch = input.patch.map((e) => ({ oldText: e.oldText, newText: e.newText }));
      after = applyPatch(current.content, patch);
    }
    if (after === current.content) invalid();
    return { after, ...(patch ? { patch } : {}) };
  }

  private validateReferences(references: readonly SkillReference[]): void {
    if (references.length > LIMITS.references)
      throw new SkillAuthoringError("SKILL_AUTHORING_LIMIT");
    const seen = new Set<string>();
    for (const r of references) {
      if (
        typeof r?.path !== "string" ||
        typeof r.content !== "string" ||
        !REFERENCE_PATH.test(r.path) ||
        seen.has(r.path.toLowerCase()) ||
        !r.content.trim() ||
        r.content.includes("\0") ||
        Buffer.byteLength(r.content) > LIMITS.reference
      )
        invalid();
      seen.add(r.path.toLowerCase());
    }
  }

  private assertConforms(
    name: string,
    content: string,
    references: readonly SkillReference[],
  ): void {
    const result = validateSkillConformance({
      directoryName: name,
      content,
      companions: references.map((r) => r.path),
    });
    // A patch may keep referencing companions that already exist on disk, so only a create can
    // be missing a companion; patches are checked for shape and identity.
    const blocking = result.errors.filter(
      (issue) => issue.code !== "REFERENCE_MISSING" || references.length > 0,
    );
    if (blocking.length) throw new SkillAuthoringError("SKILL_AUTHORING_NONCONFORMANT");
  }

  async listProposals(filter?: {
    status?: StoredSkillProposal["status"];
    projectId?: string;
    agentId?: string;
  }): Promise<SkillProposalSummary[]> {
    return this.deps.store.read((s) =>
      s.proposals
        .filter(
          (p) =>
            (!filter?.status || p.status === filter.status) &&
            (!filter?.projectId || p.projectId === filter.projectId) &&
            (!filter?.agentId || p.proposedBy.agentId === filter.agentId),
        )
        .map(summarize)
        .sort((a, b) => b.createdAt - a.createdAt),
    );
  }

  /** Read-only view of installed skills for a scope, for the learning journey read model. */
  listSkills(scope: SkillScope, projectId?: string) {
    return this.deps.writer.list(scope, projectId);
  }

  async getReview(proposalId: string): Promise<SkillProposalReview> {
    const proposal = await this.find(proposalId);
    const current = await this.deps.writer.read(this.target(proposal));
    const currentRevision = current?.revision ?? null;
    const stale =
      proposal.action === "create"
        ? current !== null
        : current === null || current.revision !== proposal.baseRevision;
    return {
      proposal,
      diff: diffSkillContent(proposal.beforeContent, proposal.afterContent),
      digest: proposal.digest,
      currentRevision,
      stale: proposal.status === "pending" ? stale : proposal.status === "stale",
    };
  }

  private async find(proposalId: string): Promise<StoredSkillProposal> {
    const found = await this.deps.store.read((s) =>
      s.proposals.find((p) => p.proposalId === proposalId),
    );
    if (!found) throw new SkillAuthoringError("SKILL_AUTHORING_NOT_FOUND");
    return found;
  }

  private async requireOwner(owner: SkillOwner, proposal?: StoredSkillProposal): Promise<void> {
    if (
      !owner ||
      owner.kind !== "owner" ||
      !owner.ownerId ||
      (proposal && owner.ownerId === proposal.proposedBy.agentId) ||
      !(await owner.authorize())
    )
      throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
  }

  private async markStale(proposalId: string, ownerId: string): Promise<never> {
    await this.deps.store.update((s) => {
      const p = s.proposals.find((x) => x.proposalId === proposalId);
      if (p?.status === "pending") {
        p.status = "stale";
        p.decidedAt = this.now();
        p.decidedBy = ownerId;
      }
    });
    throw new SkillAuthoringError("SKILL_AUTHORING_STALE");
  }

  /**
   * Owner approval. Binds to the reviewed digest, re-checks the revision (compare-and-swap),
   * re-scans, and only then writes through the revision-guarded catalog.
   */
  async approve(
    owner: SkillOwner,
    proposalId: string,
    options: { reviewedDigest: string; acknowledgeScan?: boolean },
  ): Promise<{ status: "approved"; revision: string | null }> {
    const proposal = await this.find(proposalId);
    await this.requireOwner(owner, proposal);
    if (this.deciding.has(proposalId)) throw new SkillAuthoringError("SKILL_AUTHORING_NOT_PENDING");
    this.deciding.add(proposalId);
    try {
      const fresh = await this.find(proposalId);
      if (fresh.status !== "pending") throw new SkillAuthoringError("SKILL_AUTHORING_NOT_PENDING");
      if (proposalDigest(fresh) !== fresh.digest || options.reviewedDigest !== fresh.digest)
        throw new SkillAuthoringError("SKILL_AUTHORING_REVIEW_CHANGED");
      if (fresh.action !== "archive") {
        this.assertConforms(fresh.skillName, fresh.afterContent ?? "", fresh.references);
        const scan = await scanSkillFiles(this.deps.scanner, [
          { path: "SKILL.md", content: fresh.afterContent ?? "" },
          ...fresh.references,
        ]);
        if (
          (scan.status !== "scanned" || scan.severity !== "none") &&
          options.acknowledgeScan !== true
        )
          throw new SkillAuthoringError("SKILL_AUTHORING_SCAN_ACK_REQUIRED");
      }
      const target = this.target(fresh);
      const current = await this.deps.writer.read(target);
      if (fresh.action === "create") {
        if (current) await this.markStale(proposalId, owner.ownerId);
        if (
          (await this.deps.writer.create(target, fresh.afterContent!, fresh.references)) ===
          "exists"
        )
          await this.markStale(proposalId, owner.ownerId);
      } else {
        if (!current || current.revision !== fresh.baseRevision)
          await this.markStale(proposalId, owner.ownerId);
        const result =
          fresh.action === "patch"
            ? await this.deps.writer.replace(target, fresh.afterContent!, current!.revision)
            : await this.deps.writer.archive(target, current!.revision);
        if (result === "conflict" || result === "missing")
          await this.markStale(proposalId, owner.ownerId);
      }
      await this.deps.store.update((s) => {
        const p = s.proposals.find((x) => x.proposalId === proposalId)!;
        p.status = "approved";
        p.decidedAt = this.now();
        p.decidedBy = owner.ownerId;
      });
      return {
        status: "approved",
        revision: fresh.afterContent === null ? null : sha256(fresh.afterContent),
      };
    } finally {
      this.deciding.delete(proposalId);
    }
  }

  /**
   * COMPAT(botSuggestions): Owner edit of a pending proposal's resulting SKILL.md. Bound to the
   * digest the owner reviewed, re-validated and re-scanned, and it writes nothing to the catalog;
   * `approve` still has to bind to the new digest. An `archive` has no content to edit.
   */
  async revise(
    owner: SkillOwner,
    proposalId: string,
    options: { expectedDigest: string; content: string },
  ): Promise<{ proposalId: string; digest: string; scan: ScanOutcome }> {
    const proposal = await this.find(proposalId);
    await this.requireOwner(owner, proposal);
    if (this.deciding.has(proposalId)) throw new SkillAuthoringError("SKILL_AUTHORING_NOT_PENDING");
    this.deciding.add(proposalId);
    try {
      const fresh = await this.find(proposalId);
      if (fresh.status !== "pending") throw new SkillAuthoringError("SKILL_AUTHORING_NOT_PENDING");
      if (proposalDigest(fresh) !== fresh.digest || options.expectedDigest !== fresh.digest)
        throw new SkillAuthoringError("SKILL_AUTHORING_REVIEW_CHANGED");
      if (fresh.action === "archive" || typeof options.content !== "string") invalid();
      const content = options.content;
      if (!content.trim() || content.length > LIMITS.content || SECRET.test(content)) invalid();
      this.assertConforms(fresh.skillName, content, fresh.references);
      const current = await this.deps.writer.read(this.target(fresh));
      if (fresh.action === "create" ? current !== null : current?.revision !== fresh.baseRevision)
        await this.markStale(proposalId, owner.ownerId);
      if (fresh.action === "patch" && content === current?.content) invalid();
      const scan = await scanSkillFiles(this.deps.scanner, [
        { path: "SKILL.md", content },
        ...fresh.references,
      ]);
      const next: StoredSkillProposal = { ...fresh, afterContent: content, scan };
      delete next.patch;
      next.digest = proposalDigest(next);
      await this.deps.store.update((state) => {
        const stored = state.proposals.find((x) => x.proposalId === proposalId);
        if (!stored || stored.status !== "pending" || stored.digest !== fresh.digest)
          throw new SkillAuthoringError("SKILL_AUTHORING_REVIEW_CHANGED");
        stored.afterContent = content;
        stored.scan = scan;
        stored.digest = next.digest;
        delete stored.patch;
      });
      return { proposalId, digest: next.digest, scan };
    } finally {
      this.deciding.delete(proposalId);
    }
  }

  async reject(
    owner: SkillOwner,
    proposalId: string,
    note?: string,
  ): Promise<{ status: "rejected" }> {
    const proposal = await this.find(proposalId);
    await this.requireOwner(owner, proposal);
    await this.deps.store.update((s) => {
      const p = s.proposals.find((x) => x.proposalId === proposalId);
      if (!p || p.status !== "pending")
        throw new SkillAuthoringError("SKILL_AUTHORING_NOT_PENDING");
      p.status = "rejected";
      p.decidedAt = this.now();
      p.decidedBy = owner.ownerId;
      if (note) p.decisionNote = note.slice(0, 500);
    });
    return { status: "rejected" };
  }

  /** Owner-only switch for the optional "propose a skill" prompt nudges. Off by default. */
  async setNudgesEnabled(owner: SkillOwner, enabled: boolean): Promise<void> {
    await this.requireOwner(owner);
    await this.deps.store.update((s) => {
      s.nudgesEnabled = enabled === true;
    });
  }
  nudgesEnabled(): Promise<boolean> {
    return this.deps.store.read((s) => s.nudgesEnabled);
  }
}
