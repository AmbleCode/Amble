import { randomBytes } from "node:crypto";
import {
  GitToolsRemoteProtectionSchema,
  GitToolsRemoteProtectionResultSchema,
  GitToolsRemoteTagProtectionSchema,
  GitToolsRemoteTagProtectionResultSchema,
  type GitToolsRemoteTagProtection,
  type GitToolsRemoteTagProtectionResult,
  type GitToolsRemoteProtectionKey,
  type GitToolsRemoteProtectionDecision,
  type GitToolsRemoteProtection,
  type GitToolsRemoteProtectionResult,
  type GitToolsRemotePublication,
  type GitToolsOperation,
  type GitToolsQuery,
} from "@getpaseo/protocol/git-tools";
import type { RemotePublication, RemotePublicationContext } from "./remote-publication.js";

export interface RemoteProtectionStore {
  dispose(): void;
  capture(workspaceId: string): Promise<string>;
  read(
    workspaceId: string,
    key: GitToolsRemoteProtectionKey,
  ): Promise<{
    projectId: string;
    sourceToken: string;
    decision: GitToolsRemoteProtectionDecision | null;
    /** Private live lifecycle/policy fence; never transported to a client. */
    assertCurrent?(): void;
  }>;
  set(
    workspaceId: string,
    projectId: string,
    key: GitToolsRemoteProtectionKey,
    expectedRevision: string | null,
    status: GitToolsRemoteProtectionDecision["status"],
    authorize: () => Promise<void>,
    sourceToken: string,
  ): Promise<GitToolsRemoteProtectionDecision>;
}
type BranchQuery = Extract<GitToolsQuery, { kind: "remoteProtectionPreview" }>;
type TagQuery = Extract<GitToolsQuery, { kind: "remoteTagProtectionPreview" }>;
type BranchOperation = Extract<GitToolsOperation, { kind: "remoteProtectionSet" }>;
type TagOperation = Extract<GitToolsOperation, { kind: "remoteTagProtectionSet" }>;
type Operation = BranchOperation | TagOperation;
type Page = GitToolsRemoteProtection | GitToolsRemoteTagProtection;
type Result = GitToolsRemoteProtectionResult | GitToolsRemoteTagProtectionResult;
interface Saved<T> {
  result: T;
  confirm(): Promise<void>;
  assertCurrent(): void;
}
interface Selection {
  sourceToken: string;
  context: RemotePublicationContext;
  publication: GitToolsRemotePublication;
  page: Page;
}
function fail(reason: string): never {
  throw new Error(`GIT_TOOLS_REMOTE_PROTECTION_${reason}`);
}
const keyOf = (page: GitToolsRemoteProtectionKey): GitToolsRemoteProtectionKey => ({
  remote: page.remote,
  destinationIdentity: page.destinationIdentity,
  ref: page.ref,
});
const binding = (context: RemotePublicationContext) =>
  JSON.stringify([
    context.workspaceId,
    context.cwd,
    context.common,
    context.gitDir,
    context.head,
    context.sourceGeneration,
    context.stateToken,
  ]);

/** Explicit Owner decisions, independent of local protection and unavailable deletion. */
export class RemoteProtection {
  private readonly selections = new Map<string, Selection>();
  private reservations = new WeakMap<Operation, Selection>();
  private readonly pending = new Set<Promise<unknown>>();
  private closed = false;
  constructor(
    private readonly publication: RemotePublication,
    private readonly store: RemoteProtectionStore | undefined,
    private readonly authorize: (
      context: RemotePublicationContext,
      write: boolean,
    ) => Promise<void>,
    private readonly family: "branch" | "tag" = "branch",
  ) {}

  async dispose() {
    this.closed = true;
    this.store?.dispose();
    this.selections.clear();
    this.reservations = new WeakMap();
    await Promise.allSettled(this.pending);
  }
  private async admit(context: RemotePublicationContext, write: boolean) {
    if (this.closed) fail("UNAVAILABLE");
    await this.authorize(context, write);
    if (this.closed) fail("UNAVAILABLE");
  }
  private requireStore() {
    if (!this.store) fail("UNAVAILABLE");
    return this.store;
  }
  preview(context: RemotePublicationContext, query: BranchQuery): Promise<GitToolsRemoteProtection>;
  preview(context: RemotePublicationContext, query: TagQuery): Promise<GitToolsRemoteTagProtection>;
  async preview(context: RemotePublicationContext, query: BranchQuery | TagQuery): Promise<Page> {
    await this.admit(context, false);
    if (
      query.kind !==
      (this.family === "tag" ? "remoteTagProtectionPreview" : "remoteProtectionPreview")
    )
      fail("INVALID_REQUEST");
    const sourceToken = await this.requireStore().capture(context.workspaceId);
    const publication = await this.publication.preview(context, {
      kind: "remotePublicationPreview",
      action: this.family === "tag" ? "remoteTagDelete" : "remoteBranchDelete",
      remote: query.remote,
      ref: query.ref,
    });
    if (!publication.remoteOid) fail("REF_UNAVAILABLE");
    const key = {
      remote: query.remote,
      ref: query.ref,
      destinationIdentity: this.publication.reviewDestinationIdentity(context, publication),
    };
    const stored = await this.requireStore().read(context.workspaceId, key);
    if (stored.sourceToken !== sourceToken) {
      this.publication.retireReview(publication.reviewToken);
      fail("SOURCE_UNAVAILABLE");
    }
    const page = (
      this.family === "tag" ? GitToolsRemoteTagProtectionSchema : GitToolsRemoteProtectionSchema
    ).parse({
      ...key,
      ...(this.family === "tag" ? { purpose: "remote-tag-protection" } : {}),
      workspaceId: context.workspaceId,
      projectId: stored.projectId,
      remoteOid: publication.remoteOid,
      source: "host-owner-remote",
      status: stored.decision?.status ?? "unknown",
      revision: stored.decision?.revision ?? null,
      reviewToken: randomBytes(32).toString("hex"),
      expiresAt: publication.expiresAt,
    });
    for (const [token, selected] of this.selections)
      if (Date.parse(selected.page.expiresAt) <= Date.now()) this.selections.delete(token);
    while (this.selections.size >= 128)
      this.selections.delete(this.selections.keys().next().value!);
    this.selections.set(page.reviewToken, {
      context,
      publication,
      page,
      sourceToken: stored.sourceToken,
    });
    await this.confirmRead(context, page);
    return page;
  }
  private selected(context: RemotePublicationContext, page: Page) {
    const selected = this.selections.get(page.reviewToken);
    if (
      !selected ||
      selected.page !== page ||
      binding(selected.context) !== binding(context) ||
      Date.parse(page.expiresAt) <= Date.now()
    )
      fail("STALE");
    return selected;
  }
  async confirmRead(context: RemotePublicationContext, page: Page) {
    const selected = this.selected(context, page);
    await this.publication.confirmReadDelivery(context, selected.publication);
    const stored = await this.requireStore().read(context.workspaceId, keyOf(page));
    if (
      stored.projectId !== page.projectId ||
      stored.sourceToken !== selected.sourceToken ||
      (stored.decision?.revision ?? null) !== page.revision ||
      (stored.decision?.status ?? "unknown") !== page.status
    )
      fail("STALE");
    await this.publication.confirmRetainedReadDelivery(context, selected.publication);
    await this.admit(context, false);
    this.selected(context, page);
  }
  async confirmAdvertisedRead(context: RemotePublicationContext, page: Page) {
    const selected = this.selected(context, page);
    await this.confirmRead(context, page);
    const observationFence = await this.publication.confirmAdvertisedReadDelivery(
      context,
      selected.publication,
    );
    const current = await this.requireStore().read(context.workspaceId, keyOf(page));
    if (
      !current.assertCurrent ||
      current.projectId !== page.projectId ||
      current.sourceToken !== selected.sourceToken ||
      (current.decision?.revision ?? null) !== page.revision ||
      (current.decision?.status ?? "unknown") !== page.status
    )
      fail("STALE");
    const policyFence = current.assertCurrent;
    const fence = () => {
      this.selected(context, page);
      observationFence();
      policyFence();
    };
    fence();
    return fence;
  }
  reserve(workspaceId: string, operation: Operation) {
    if (
      operation.kind !== (this.family === "tag" ? "remoteTagProtectionSet" : "remoteProtectionSet")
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
      selected.page.revision !== operation.expectedRevision ||
      Date.parse(selected.page.expiresAt) <= Date.now()
    )
      fail("STALE");
    this.selections.delete(operation.reviewToken);
    this.reservations.set(operation, selected);
  }
  release(operation: Operation) {
    const selected = this.reservations.get(operation);
    if (selected) this.publication.retireReview(selected.publication.reviewToken);
    this.reservations.delete(operation);
  }
  set(
    context: RemotePublicationContext,
    operation: BranchOperation,
  ): Promise<Saved<GitToolsRemoteProtectionResult>>;
  set(
    context: RemotePublicationContext,
    operation: TagOperation,
  ): Promise<Saved<GitToolsRemoteTagProtectionResult>>;
  async set(context: RemotePublicationContext, operation: Operation): Promise<Saved<Result>> {
    await this.admit(context, true);
    const selected = this.reservations.get(operation);
    if (
      !selected ||
      binding(selected.context) !== binding(context) ||
      selected.page.projectId !== operation.projectId ||
      selected.page.remote !== operation.remote ||
      selected.page.ref !== operation.ref ||
      selected.page.destinationIdentity !== operation.destinationIdentity ||
      selected.page.remoteOid !== operation.remoteOid ||
      selected.page.revision !== operation.expectedRevision ||
      Date.parse(selected.page.expiresAt) <= Date.now()
    )
      fail("STALE");
    const proof = await this.publication.consumeProtectionReview(context, selected.publication);
    if (proof.destinationIdentity !== operation.destinationIdentity) fail("STALE");
    const admit = async () => {
      await proof.confirm();
      await this.admit(context, true);
    };
    const pending = this.requireStore().set(
      context.workspaceId,
      operation.projectId,
      keyOf(selected.page),
      operation.expectedRevision,
      operation.status,
      admit,
      selected.sourceToken,
    );
    this.pending.add(pending);
    const decision = await pending.finally(() => this.pending.delete(pending));
    const result = (
      this.family === "tag"
        ? GitToolsRemoteTagProtectionResultSchema
        : GitToolsRemoteProtectionResultSchema
    ).parse({
      ...keyOf(selected.page),
      ...(this.family === "tag" ? { purpose: "remote-tag-protection" } : {}),
      workspaceId: context.workspaceId,
      projectId: operation.projectId,
      remoteOid: operation.remoteOid,
      source: "host-owner-remote",
      status: decision.status,
      revision: decision.revision,
    });
    let finalFence: (() => void) | undefined;
    const confirm = async () => {
      try {
        await admit();
        const current = await this.requireStore().read(context.workspaceId, keyOf(result));
        if (
          current.projectId !== result.projectId ||
          current.sourceToken !== selected.sourceToken ||
          current.decision?.revision !== result.revision ||
          current.decision.status !== result.status
        )
          fail("STALE");
        if (this.family === "tag") {
          if (!current.assertCurrent) fail("UNAVAILABLE");
          finalFence = current.assertCurrent;
        }
        await this.admit(context, true);
      } catch {
        throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
    };
    await confirm();
    return {
      result,
      confirm,
      assertCurrent: () => {
        if (this.closed || !finalFence || Date.parse(selected.page.expiresAt) <= Date.now())
          throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        finalFence();
      },
    };
  }
}
