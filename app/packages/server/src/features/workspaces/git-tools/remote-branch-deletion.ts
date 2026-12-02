import { randomBytes } from "node:crypto";
import {
  GitToolsRemoteBranchDeletionSchema,
  GitToolsRemoteBranchDeletionResultSchema,
  GitToolsRemoteTagDeletionSchema,
  GitToolsRemoteTagDeletionResultSchema,
  type GitToolsRemoteTagDeletion,
  type GitToolsRemoteTagDeletionResult,
  type GitToolsRemoteBranchDeletion,
  type GitToolsRemoteBranchDeletionResult,
  type GitToolsRemoteProtectionKey,
  type GitToolsRemotePublication,
  type GitToolsRemotePublicationResult,
  type GitToolsOperation,
  type GitToolsQuery,
} from "@getpaseo/protocol/git-tools";
import type { RemotePublication, RemotePublicationContext } from "./remote-publication.js";
import type { RemoteProtectionStore } from "./remote-protection.js";

type BranchQuery = Extract<GitToolsQuery, { kind: "remoteBranchDeletionPreview" }>;
type TagQuery = Extract<GitToolsQuery, { kind: "remoteTagDeletionPreview" }>;
type BranchOperation = Extract<GitToolsOperation, { kind: "remoteBranchDeleteReviewed" }>;
type TagOperation = Extract<GitToolsOperation, { kind: "remoteTagDeleteReviewed" }>;
type Operation = BranchOperation | TagOperation;
type Page = GitToolsRemoteBranchDeletion | GitToolsRemoteTagDeletion;
interface Selection {
  context: RemotePublicationContext;
  sourceToken: string;
  publication: GitToolsRemotePublication;
  page: Page;
  assertCurrent?: () => void;
}
export interface RemoteBranchDeletionEffect {
  context: RemotePublicationContext;
  publication: GitToolsRemotePublicationResult;
  result: GitToolsRemoteBranchDeletionResult;
  confirm(): Promise<void>;
  assertCurrent(): void;
}
export interface RemoteTagDeletionEffect extends Omit<RemoteBranchDeletionEffect, "result"> {
  result: GitToolsRemoteTagDeletionResult;
}
const keyOf = (value: GitToolsRemoteProtectionKey): GitToolsRemoteProtectionKey => ({
  remote: value.remote,
  destinationIdentity: value.destinationIdentity,
  ref: value.ref,
});
const binding = (value: RemotePublicationContext) =>
  JSON.stringify([
    value.workspaceId,
    value.cwd,
    value.common,
    value.gitDir,
    value.head,
    value.sourceGeneration,
    value.stateToken,
  ]);
function fail(reason: string): never {
  throw new Error(`GIT_TOOLS_REMOTE_DELETION_${reason}`);
}

/** One reviewed exact deletion; storage/lifecycle and network disposal retain existing owners. */
export class RemoteBranchDeletion {
  private readonly selections = new Map<string, Selection>();
  private reservations = new WeakMap<Operation, Selection>();
  private closed = false;
  constructor(
    private readonly publication: RemotePublication,
    private readonly store: Pick<RemoteProtectionStore, "capture" | "read"> | undefined,
    private readonly authorize: (
      context: RemotePublicationContext,
      write: boolean,
    ) => Promise<void>,
    private readonly family: "branch" | "tag" = "branch",
  ) {}
  dispose() {
    this.closed = true;
    for (const selected of this.selections.values())
      this.publication.retireReview(selected.publication.reviewToken);
    this.selections.clear();
    this.reservations = new WeakMap();
  }
  private async admit(context: RemotePublicationContext, write: boolean) {
    if (this.closed || !this.store) fail("UNAVAILABLE");
    await this.authorize(context, write);
    if (this.closed || !this.store) fail("UNAVAILABLE");
  }
  private requireStore() {
    if (!this.store) fail("UNAVAILABLE");
    return this.store;
  }
  private retire(token: string, selected: Selection) {
    this.selections.delete(token);
    this.publication.retireReview(selected.publication.reviewToken);
  }
  retireReview(token: string) {
    const selected = this.selections.get(token);
    if (selected) this.retire(token, selected);
  }
  preview(
    context: RemotePublicationContext,
    query: BranchQuery,
  ): Promise<GitToolsRemoteBranchDeletion>;
  preview(context: RemotePublicationContext, query: TagQuery): Promise<GitToolsRemoteTagDeletion>;
  async preview(context: RemotePublicationContext, query: BranchQuery | TagQuery): Promise<Page> {
    await this.admit(context, false);
    if (
      query.kind !==
      (this.family === "tag" ? "remoteTagDeletionPreview" : "remoteBranchDeletionPreview")
    )
      fail("INVALID_REQUEST");
    const sourceToken = await this.requireStore().capture(context.workspaceId);
    const publication = await this.publication.preview(context, {
      kind: "remotePublicationPreview",
      action: this.family === "tag" ? "remoteTagDelete" : "remoteBranchDelete",
      remote: query.remote,
      ref: query.ref,
    });
    try {
      const key = {
        remote: query.remote,
        ref: query.ref,
        destinationIdentity: this.publication.reviewDestinationIdentity(context, publication),
      };
      const stored = await this.requireStore().read(context.workspaceId, key);
      if (stored.sourceToken !== sourceToken) fail("STALE");
      const page = (
        this.family === "tag" ? GitToolsRemoteTagDeletionSchema : GitToolsRemoteBranchDeletionSchema
      ).parse({
        ...key,
        workspaceId: context.workspaceId,
        projectId: stored.projectId,
        remoteOid: publication.remoteOid,
        source: "host-owner-remote",
        purpose: this.family === "tag" ? "remote-tag-deletion" : "remote-branch-deletion",
        status: stored.decision?.status ?? "unknown",
        revision: stored.decision?.revision ?? null,
        reviewToken: randomBytes(32).toString("hex"),
        expiresAt: publication.expiresAt,
      });
      for (const [token, selected] of this.selections)
        if (Date.parse(selected.page.expiresAt) <= Date.now()) this.retire(token, selected);
      while (this.selections.size >= 128) {
        const token = this.selections.keys().next().value!;
        this.retire(token, this.selections.get(token)!);
      }
      this.selections.set(page.reviewToken, { context, sourceToken, publication, page });
      await this.confirmRead(context, page);
      return page;
    } catch (error) {
      this.publication.retireReview(publication.reviewToken);
      throw error;
    }
  }
  private selected(context: RemotePublicationContext, page: Page) {
    const selected = this.selections.get(page.reviewToken);
    if (!selected || selected.page !== page || binding(selected.context) !== binding(context))
      fail("STALE");
    return selected;
  }
  private async confirmPolicy(selected: Selection, write: boolean) {
    const { context, page } = selected;
    await this.admit(context, write);
    if (Date.parse(page.expiresAt) <= Date.now()) fail("STALE");
    const current = await this.requireStore().read(context.workspaceId, keyOf(page));
    if (
      current.sourceToken !== selected.sourceToken ||
      current.projectId !== page.projectId ||
      (current.decision?.revision ?? null) !== page.revision ||
      (current.decision?.status ?? "unknown") !== page.status
    )
      fail("STALE");
    if (write) {
      if (!page.remoteOid) fail("REF_ABSENT");
      if (page.status === "unknown" || page.revision === null) fail("PROTECTION_UNKNOWN");
      if (page.status !== "unprotected") fail("PROTECTED");
    }
    if (!current.assertCurrent) fail("UNAVAILABLE");
    selected.assertCurrent = current.assertCurrent;
    await this.admit(context, write);
    return this.dispatchFence(selected);
  }
  private dispatchFence(selected: Selection) {
    const check = () => {
      if (this.closed || !selected.assertCurrent) fail("UNAVAILABLE");
      if (Date.parse(selected.page.expiresAt) <= Date.now()) fail("STALE");
      selected.assertCurrent();
    };
    check();
    return check;
  }
  async confirmRead(context: RemotePublicationContext, page: Page) {
    const selected = this.selected(context, page);
    await this.publication.confirmReadDelivery(context, selected.publication);
    await this.confirmPolicy(selected, false);
    await this.publication.confirmRetainedReadDelivery(context, selected.publication);
    await this.confirmPolicy(selected, false);
    this.selected(context, page);
  }
  async confirmAdvertisedRead(context: RemotePublicationContext, page: Page) {
    const selected = this.selected(context, page);
    await this.confirmRead(context, page);
    const observationFence = await this.publication.confirmAdvertisedReadDelivery(
      context,
      selected.publication,
    );
    const policyFence = await this.confirmPolicy(selected, false);
    observationFence();
    policyFence();
    return () => {
      this.selected(context, page);
      observationFence();
      policyFence();
    };
  }
  reserve(workspaceId: string, operation: Operation) {
    if (
      operation.kind !==
      (this.family === "tag" ? "remoteTagDeleteReviewed" : "remoteBranchDeleteReviewed")
    )
      fail("INVALID_REQUEST");
    const selected = this.selections.get(operation.reviewToken);
    if (
      !selected ||
      selected.page.workspaceId !== workspaceId ||
      selected.page.projectId !== operation.projectId ||
      selected.page.remote !== operation.remote ||
      selected.page.ref !== operation.ref ||
      selected.page.destinationIdentity !== operation.destinationIdentity ||
      selected.page.remoteOid !== operation.remoteOid ||
      selected.page.revision !== operation.policyRevision ||
      Date.parse(selected.page.expiresAt) <= Date.now()
    )
      fail("STALE");
    // Consume before any outer resolution/guard await. Restoration cannot revive an admitted review.
    this.selections.delete(operation.reviewToken);
    this.reservations.set(operation, selected);
    if (selected.page.status !== "unprotected") {
      this.publication.retireReview(selected.publication.reviewToken);
      this.reservations.delete(operation);
      fail(selected.page.status === "unknown" ? "PROTECTION_UNKNOWN" : "PROTECTED");
    }
  }
  release(operation: Operation) {
    const selected = this.reservations.get(operation);
    if (selected) this.publication.retireReview(selected.publication.reviewToken);
    this.reservations.delete(operation);
  }
  execute(
    context: RemotePublicationContext,
    operation: BranchOperation,
    admitAdditionalEffect?: () => Promise<(() => void) | void>,
  ): Promise<RemoteBranchDeletionEffect>;
  execute(
    context: RemotePublicationContext,
    operation: TagOperation,
    admitAdditionalEffect?: () => Promise<(() => void) | void>,
  ): Promise<RemoteTagDeletionEffect>;
  async execute(
    context: RemotePublicationContext,
    operation: Operation,
    admitAdditionalEffect?: () => Promise<(() => void) | void>,
  ): Promise<RemoteBranchDeletionEffect | RemoteTagDeletionEffect> {
    const selected = this.reservations.get(operation);
    if (!selected || binding(selected.context) !== binding(context)) fail("STALE");
    const authorizeEffect = async () => {
      const additionalFence = await admitAdditionalEffect?.();
      const policyFence = await this.confirmPolicy(selected, true);
      return () => {
        policyFence();
        if (typeof additionalFence === "function") additionalFence();
      };
    };
    await authorizeEffect();
    const publication = await this.publication.execute(
      context,
      {
        kind: this.family === "tag" ? "remoteTagDelete" : "remoteBranchDelete",
        remote: operation.remote,
        ref: operation.ref,
        remoteOid: operation.remoteOid,
        reviewToken: selected.publication.reviewToken,
        confirm: true,
      },
      authorizeEffect,
    );
    const result = (
      this.family === "tag"
        ? GitToolsRemoteTagDeletionResultSchema
        : GitToolsRemoteBranchDeletionResultSchema
    ).parse({
      ...keyOf(selected.page),
      workspaceId: context.workspaceId,
      projectId: operation.projectId,
      source: "host-owner-remote",
      purpose: this.family === "tag" ? "remote-tag-deletion" : "remote-branch-deletion",
      status: "unprotected",
      revision: operation.policyRevision,
      selectedRemoteOid: operation.remoteOid,
      remoteOid: null,
      effect: "deleted",
    });
    const confirm = async () => {
      try {
        await authorizeEffect();
        await this.publication.confirmDelivery(context, publication);
        await this.publication.confirmRetainedDelivery(context, publication);
        await authorizeEffect();
      } catch {
        throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
    };
    await confirm();
    const effect = { context, publication, confirm, assertCurrent: this.dispatchFence(selected) };
    if (result.purpose === "remote-tag-deletion") return { ...effect, result };
    return { ...effect, result };
  }
}
