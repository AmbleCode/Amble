import { randomBytes } from "node:crypto";
import {
  GitToolsRemoteBranchCleanupSchema,
  GitToolsRemoteBranchCleanupResultSchema,
  type GitToolsRemoteBranchCleanup,
  type GitToolsRemoteBranchDeletion,
  type GitToolsRemotePublication,
  type GitToolsOperation,
  type GitToolsQuery,
} from "@getpaseo/protocol/git-tools";
import type { RemotePublication, RemotePublicationContext } from "./remote-publication.js";
import type { RemoteBranchDeletion } from "./remote-branch-deletion.js";

type Query = Extract<GitToolsQuery, { kind: "remoteBranchCleanupPreview" }>;
type Operation = Extract<GitToolsOperation, { kind: "remoteBranchCleanupDelete" }>;
type DeleteOperation = Extract<GitToolsOperation, { kind: "remoteBranchDeleteReviewed" }>;
type Eligibility = GitToolsRemoteBranchCleanup["eligibility"];
interface Selection {
  context: RemotePublicationContext;
  page: GitToolsRemoteBranchCleanup;
  deletion: GitToolsRemoteBranchDeletion;
  base: GitToolsRemotePublication;
}
interface Reservation {
  selected: Selection;
  deletion: DeleteOperation;
}
interface Ports {
  git(
    context: RemotePublicationContext,
    args: string[],
    maximum: number,
    codes?: number[],
  ): Promise<string>;
}
const identity = (context: RemotePublicationContext) =>
  JSON.stringify([
    context.workspaceId,
    context.cwd,
    context.common,
    context.gitDir,
    context.head,
    context.sourceGeneration,
    context.stateToken,
  ]);
function fail(reason: string): never {
  throw new Error(`GIT_TOOLS_REMOTE_CLEANUP_${reason}`);
}
const flags = ["--no-lazy-fetch", "--no-replace-objects", "-c", "core.commitGraph=false"];

/** One merged candidate; existing policy, observation, repository and process owners retain authority. */
export class RemoteBranchCleanup {
  private closed = false;
  private readonly selections = new Map<string, Selection>();
  private reservations = new WeakMap<Operation, Reservation>();
  constructor(
    private readonly deletion: RemoteBranchDeletion,
    private readonly publication: RemotePublication,
    private readonly ports: Ports,
  ) {}
  dispose() {
    this.closed = true;
    for (const selected of this.selections.values()) this.retire(selected);
    this.selections.clear();
    this.reservations = new WeakMap();
  }
  private retire(selected: Selection) {
    this.deletion.retireReview(selected.deletion.reviewToken);
    this.publication.retireReview(selected.base.reviewToken);
  }
  private available(selected?: Selection) {
    if (this.closed) fail("UNAVAILABLE");
    if (selected && Date.parse(selected.page.expiresAt) <= Date.now()) fail("STALE");
  }
  private async ancestry(
    context: RemotePublicationContext,
    branch: string,
    base: string,
  ): Promise<Eligibility> {
    for (const oid of [branch, base]) {
      const kind = await this.ports.git(context, [...flags, "cat-file", "-t", oid], 1024, [0, 128]);
      if (kind.trim() !== "commit") return "objects-unavailable";
    }
    const merged = (
      await this.ports.git(context, [...flags, "merge-base", branch, base], 1024, [0, 1])
    ).trim();
    if (merged && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(merged)) fail("INVALID_ANCESTRY");
    return merged === branch ? "ready" : "not-merged";
  }
  private async eligibility(
    context: RemotePublicationContext,
    branch: GitToolsRemoteBranchDeletion,
    base: GitToolsRemotePublication,
  ): Promise<Eligibility> {
    if (!branch.remoteOid) return "branch-absent";
    if (!base.remoteOid) return "base-absent";
    if (branch.ref === base.ref) return "base-is-candidate";
    if (branch.status === "unknown" || !branch.revision) return "protection-unknown";
    if (branch.status !== "unprotected") return "protected";
    return this.ancestry(context, branch.remoteOid, base.remoteOid);
  }
  async preview(context: RemotePublicationContext, query: Query) {
    this.available();
    const deletion = await this.deletion.preview(context, {
      kind: "remoteBranchDeletionPreview",
      remote: query.remote,
      ref: query.ref,
    });
    let base: GitToolsRemotePublication | undefined;
    let parentToken: string | undefined;
    try {
      base = await this.publication.preview(context, {
        kind: "remotePublicationPreview",
        action: "remoteBranchDelete",
        remote: query.remote,
        ref: query.baseRef,
      });
      if (
        this.publication.reviewDestinationIdentity(context, base) !== deletion.destinationIdentity
      )
        fail("STALE");
      const page = GitToolsRemoteBranchCleanupSchema.parse({
        ...deletion,
        purpose: "remote-branch-cleanup",
        baseRef: query.baseRef,
        baseOid: base.remoteOid,
        eligibility: await this.eligibility(context, deletion, base),
        reviewToken: randomBytes(32).toString("hex"),
        expiresAt: new Date(
          Math.min(Date.parse(deletion.expiresAt), Date.parse(base.expiresAt)),
        ).toISOString(),
      });
      for (const [token, selected] of this.selections) {
        if (Date.parse(selected.page.expiresAt) <= Date.now()) {
          this.selections.delete(token);
          this.retire(selected);
        }
      }
      while (this.selections.size >= 128) {
        const token = this.selections.keys().next().value!;
        this.retire(this.selections.get(token)!);
        this.selections.delete(token);
      }
      parentToken = page.reviewToken;
      this.selections.set(page.reviewToken, { context, page, deletion, base });
      await this.confirmRead(context, page);
      return page;
    } catch (error) {
      if (parentToken) this.selections.delete(parentToken);
      this.deletion.retireReview(deletion.reviewToken);
      if (base) this.publication.retireReview(base.reviewToken);
      throw error;
    }
  }
  private selected(context: RemotePublicationContext, page: GitToolsRemoteBranchCleanup) {
    const selected = this.selections.get(page.reviewToken);
    if (!selected || selected.page !== page || identity(selected.context) !== identity(context))
      fail("STALE");
    this.available(selected);
    return selected;
  }
  async confirmRead(context: RemotePublicationContext, page: GitToolsRemoteBranchCleanup) {
    const selected = this.selected(context, page);
    await this.deletion.confirmAdvertisedRead(context, selected.deletion);
    await this.publication.confirmAdvertisedReadDelivery(context, selected.base);
    if ((await this.eligibility(context, selected.deletion, selected.base)) !== page.eligibility)
      fail("STALE");
    await this.deletion.confirmAdvertisedRead(context, selected.deletion);
    this.selected(context, page);
  }
  reserve(workspaceId: string, operation: Operation) {
    const selected = this.selections.get(operation.reviewToken);
    if (
      !selected ||
      selected.page.workspaceId !== workspaceId ||
      selected.page.projectId !== operation.projectId ||
      selected.page.remote !== operation.remote ||
      selected.page.destinationIdentity !== operation.destinationIdentity ||
      selected.page.ref !== operation.ref ||
      selected.page.remoteOid !== operation.remoteOid ||
      selected.page.baseRef !== operation.baseRef ||
      selected.page.baseOid !== operation.baseOid ||
      selected.page.revision !== operation.policyRevision
    )
      fail("STALE");
    this.selections.delete(operation.reviewToken);
    try {
      this.available(selected);
      if (selected.page.eligibility !== "ready") fail("NOT_ELIGIBLE");
      const deletion: DeleteOperation = {
        kind: "remoteBranchDeleteReviewed",
        remote: operation.remote,
        ref: operation.ref,
        projectId: operation.projectId,
        destinationIdentity: operation.destinationIdentity,
        remoteOid: operation.remoteOid,
        policyRevision: operation.policyRevision,
        reviewToken: selected.deletion.reviewToken,
        confirm: true,
      };
      this.deletion.reserve(workspaceId, deletion);
      this.reservations.set(operation, { selected, deletion });
    } catch (error) {
      this.retire(selected);
      throw error;
    }
  }
  release(operation: Operation) {
    const reserved = this.reservations.get(operation);
    if (reserved) {
      this.deletion.release(reserved.deletion);
      this.publication.retireReview(reserved.selected.base.reviewToken);
    }
    this.reservations.delete(operation);
  }
  private async confirmBase(selected: Selection) {
    this.available(selected);
    const baseFence = await this.publication.confirmAdvertisedReadDelivery(
      selected.context,
      selected.base,
    );
    if (
      !selected.page.remoteOid ||
      !selected.page.baseOid ||
      (await this.ancestry(selected.context, selected.page.remoteOid, selected.page.baseOid)) !==
        "ready"
    )
      fail("NOT_ELIGIBLE");
    const fence = () => {
      this.available(selected);
      baseFence();
    };
    fence();
    return fence;
  }
  async execute(context: RemotePublicationContext, operation: Operation) {
    const reserved = this.reservations.get(operation);
    if (!reserved || identity(reserved.selected.context) !== identity(context)) fail("STALE");
    const { selected } = reserved;
    const effect = await this.deletion.execute(context, reserved.deletion, () =>
      this.confirmBase(selected),
    );
    const result = GitToolsRemoteBranchCleanupResultSchema.parse({
      ...effect.result,
      purpose: "remote-branch-cleanup",
      effect: "deleted-merged-branch",
      baseRef: operation.baseRef,
      baseOid: operation.baseOid,
    });
    const confirm = async () => {
      try {
        await effect.confirm();
        await this.confirmBase(selected);
      } catch {
        throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
    };
    await confirm();
    return { ...effect, result, confirm };
  }
}
