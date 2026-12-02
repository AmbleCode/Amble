import { createHash, randomUUID } from "node:crypto";
import {
  SongPagesRequestSchema,
  SongPagesResultSchema,
  type SongPage,
  type SongPageSource,
  type SongPagesRequest,
  type SongPagesResult,
  type SongPageReview,
} from "@getpaseo/protocol/song-pages";
import {
  BotsPagesError,
  BotsPagesStateSchema,
  type BotsPagesAccess,
  type BotsPagesPorts,
  type BotsPagesState,
  type BotsPageReceipt,
} from "./contracts.js";
import { BotsReviewWaits } from "./review-wait.js";

function fail(code: ConstructorParameters<typeof BotsPagesError>[0]): never {
  throw new BotsPagesError(code);
}
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const emptyState = (): BotsPagesState => ({
  version: 1,
  spaces: [],
  pages: [],
  bindings: [],
  reviews: [],
  receipts: [],
});
const pageResult = (value: SongPagesResult, changed = false) => ({ result: value, changed });

function conversationText(messages: ReadonlyArray<{ role: string; text: string }>): string {
  if (messages.length > 10000) fail("SONG_PAGES_LIMIT");
  const chunks: string[] = [];
  let size = 0;
  for (const message of messages) {
    if (!["user", "assistant"].includes(message.role) || !message.text.trim()) continue;
    const chunk = `## ${message.role === "user" ? "You" : "Assistant"}\n\n${message.text}`;
    size += chunk.length + (chunks.length ? 2 : 0);
    if (size > 100000) fail("SONG_PAGES_LIMIT");
    chunks.push(chunk);
  }
  const text = chunks.join("\n\n");
  if (!text) fail("SONG_PAGES_EMPTY_HISTORY");
  return text;
}

interface ResponseAdmission {
  ownerId: string;
  agentId: string;
  revision: number | null;
  currentRevision: number | null;
}

/** Host-owned metadata, independent of repositories and canonical agent lifecycles. */
export class BotsPagesService {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly reviewWaits = new BotsReviewWaits();
  private readonly responses = new Set<ResponseAdmission>();
  private closed = false;
  private readonly now: () => number;
  private readonly newId: () => string;
  constructor(private readonly ports: BotsPagesPorts) {
    this.now = ports.now ?? Date.now;
    this.newId = ports.newId ?? randomUUID;
  }

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.catch(() => undefined);
    return result;
  }

  private async check(
    access: BotsPagesAccess | null,
    signal?: AbortSignal,
  ): Promise<BotsPagesAccess> {
    if (this.closed || signal?.aborted) fail("SONG_PAGES_CANCELLED");
    if (
      !access ||
      !access.ownerId ||
      access.ownerId.length > 512 ||
      (access.actor !== "owner" && access.actor !== "agent") ||
      (access.actor === "agent" && !access.agentId) ||
      !(await access.authorize())
    )
      fail("SONG_PAGES_DENIED");
    if (this.closed || signal?.aborted) fail("SONG_PAGES_CANCELLED");
    return access;
  }

  private owner(access: BotsPagesAccess) {
    if (access.actor !== "owner") fail("SONG_PAGES_DENIED");
  }

  private async checkAgent(access: BotsPagesAccess, agentId: string, signal?: AbortSignal) {
    this.owner(access);
    if (!access.authorizeAgent || !(await access.authorizeAgent(agentId)))
      fail("SONG_PAGES_DENIED");
    await this.check(access, signal);
  }

  private space(state: BotsPagesState, access: BotsPagesAccess, spaceId: string, write = false) {
    if (access.actor === "agent") {
      const binding = state.bindings.find((row) => row.agentId === access.agentId);
      if (!binding?.spaceIds.includes(spaceId) || (write && binding.mode !== "write"))
        fail("SONG_PAGES_DENIED");
    }
    const space = state.spaces.find((row) => row.id === spaceId);
    if (!space) fail("SONG_PAGES_NOT_FOUND");
    return space;
  }

  private page(
    state: BotsPagesState,
    access: BotsPagesAccess,
    spaceId: string,
    pageId: string,
    write = false,
  ) {
    this.space(state, access, spaceId, write);
    const page = state.pages.find((row) => row.spaceId === spaceId && row.id === pageId);
    if (!page) fail("SONG_PAGES_NOT_FOUND");
    return page;
  }

  private parent(state: BotsPagesState, spaceId: string, parentId: string | null, pageId?: string) {
    const visited = new Set(pageId ? [pageId] : []);
    while (parentId) {
      if (visited.has(parentId)) fail("SONG_PAGES_INVALID");
      visited.add(parentId);
      const parent = state.pages.find((row) => row.id === parentId && row.spaceId === spaceId);
      if (!parent) fail("SONG_PAGES_INVALID");
      parentId = parent.parentId;
    }
  }

  private async load(access: BotsPagesAccess, signal?: AbortSignal): Promise<BotsPagesState> {
    const raw = await this.ports.persistence.load(access.ownerId);
    await this.check(access, signal);
    const parsed = BotsPagesStateSchema.safeParse(raw ?? emptyState());
    if (!parsed.success) fail("SONG_PAGES_UNAVAILABLE");
    const state = parsed.data;
    for (const rows of [state.spaces, state.pages, state.reviews]) {
      if (new Set(rows.map((row) => row.id)).size !== rows.length) fail("SONG_PAGES_UNAVAILABLE");
    }
    if (
      new Set(state.bindings.map((row) => row.agentId)).size !== state.bindings.length ||
      new Set(state.receipts.map((row) => row.requestId)).size !== state.receipts.length ||
      new Set(state.reviews.map((row) => row.requestId)).size !== state.reviews.length
    )
      fail("SONG_PAGES_UNAVAILABLE");
    try {
      for (const page of state.pages) {
        this.space(state, { ...access, actor: "owner" }, page.spaceId);
        this.parent(state, page.spaceId, page.parentId, page.id);
      }
      for (const binding of state.bindings) this.validateBinding(state, binding);
      for (const review of state.reviews) {
        this.space(state, { ...access, actor: "owner" }, review.draft.spaceId);
        if (review.digest !== digest({ draft: review.draft, source: review.source }))
          fail("SONG_PAGES_UNAVAILABLE");
        if (
          review.decision === "approved" &&
          (!review.pageId ||
            review.savedRevision === null ||
            (!review.deleted &&
              !state.pages.some(
                (page) => page.id === review.pageId && page.spaceId === review.draft.spaceId,
              )))
        )
          fail("SONG_PAGES_UNAVAILABLE");
      }
    } catch {
      fail("SONG_PAGES_UNAVAILABLE");
    }
    await this.assertAgentCeiling(state, access);
    return state;
  }

  private async assertAgentCeiling(state: BotsPagesState, access: BotsPagesAccess) {
    if (access.actor === "agent" && access.agentId) {
      const ceiling = await this.ports.agentCeiling?.(access.agentId);
      const binding = state.bindings.find((row) => row.agentId === access.agentId);
      if (
        ceiling &&
        (!binding ||
          binding.dotId !== ceiling.dotId ||
          binding.mode !== ceiling.mode ||
          binding.defaultSpaceId !== ceiling.defaultSpaceId ||
          binding.spaceIds.length !== ceiling.spaceIds.length ||
          !binding.spaceIds.every((id) => ceiling.spaceIds.includes(id)))
      )
        fail("SONG_PAGES_DENIED");
    }
  }

  private validateBinding(
    state: BotsPagesState,
    binding: { spaceIds: string[]; defaultSpaceId: string | null },
  ) {
    if (
      new Set(binding.spaceIds).size !== binding.spaceIds.length ||
      binding.spaceIds.some((id) => !state.spaces.some((space) => space.id === id)) ||
      (binding.defaultSpaceId !== null && !binding.spaceIds.includes(binding.defaultSpaceId))
    )
      fail("SONG_PAGES_INVALID");
  }

  private source(state: BotsPagesState, access: BotsPagesAccess): SongPageSource | null {
    if (access.actor !== "agent") return null;
    const binding = state.bindings.find((row) => row.agentId === access.agentId);
    if (!binding) fail("SONG_PAGES_DENIED");
    return {
      agentId: access.agentId!,
      kind: "agent",
      dotId: binding.dotId,
      bindingRevision: binding.revision,
    };
  }

  private admitResponse(
    state: BotsPagesState,
    access: BotsPagesAccess,
  ): ResponseAdmission | undefined {
    if (access.actor !== "agent") return undefined;
    const revision =
      state.bindings.find((binding) => binding.agentId === access.agentId)?.revision ?? null;
    const admission = {
      ownerId: access.ownerId,
      agentId: access.agentId!,
      revision,
      currentRevision: revision,
    };
    this.responses.add(admission);
    return admission;
  }

  private invalidateResponses(ownerId: string, agentId: string, revision: number): void {
    for (const admission of this.responses) {
      if (admission.ownerId === ownerId && admission.agentId === agentId)
        admission.currentRevision = revision;
    }
  }

  private proposalRetry(
    state: BotsPagesState,
    access: BotsPagesAccess,
    review: SongPageReview,
    draft: SongPageReview["draft"],
  ) {
    if (access.actor === "agent") {
      const binding = state.bindings.find((row) => row.agentId === access.agentId);
      if (
        !binding ||
        review.source?.kind !== "agent" ||
        review.source.agentId !== access.agentId ||
        review.source.dotId !== binding.dotId
      )
        fail("SONG_PAGES_DENIED");
    } else if (review.source !== null) fail("SONG_PAGES_DENIED");
    if (review.digest !== digest({ draft, source: review.source }))
      fail("SONG_PAGES_REVIEW_CHANGED");
  }

  private async receipt(
    state: BotsPagesState,
    access: BotsPagesAccess,
    requestId: string,
  ): Promise<BotsPageReceipt | null> {
    const receipt =
      state.receipts.find((row) => row.requestId === requestId) ??
      (await this.ports.persistence.archive?.receipt(access.ownerId, requestId));
    return receipt
      ? {
          ...receipt,
          deleted: receipt.deleted || !state.pages.some((page) => page.id === receipt.pageId),
        }
      : null;
  }

  private async review(
    state: BotsPagesState,
    access: BotsPagesAccess,
    key: string,
    byRequest = false,
  ): Promise<SongPageReview | null> {
    const archive = this.ports.persistence.archive;
    const review =
      state.reviews.find((row) => (byRequest ? row.requestId === key : row.id === key)) ??
      (byRequest
        ? await archive?.reviewRequest(access.ownerId, key)
        : await archive?.review(access.ownerId, key));
    if (!review) return null;
    if (review.digest !== digest({ draft: review.draft, source: review.source }))
      fail("SONG_PAGES_UNAVAILABLE");
    // Deletion is authoritative active state; IDs cannot be reused after retirement.
    if (review.decision === "approved" && !state.pages.some((page) => page.id === review.pageId))
      return { ...review, deleted: true };
    return review;
  }

  private async pageUsed(state: BotsPagesState, access: BotsPagesAccess, id: string) {
    return (
      state.pages.some((page) => page.id === id) ||
      state.receipts.some((row) => row.pageId === id) ||
      state.reviews.some((row) => row.pageId === id) ||
      !!(await this.ports.persistence.archive?.pageUsed(access.ownerId, id))
    );
  }

  /** Archive is durable before removing authoritative records from the next active snapshot. */
  private async makeRoom(
    state: BotsPagesState,
    access: BotsPagesAccess,
    kind: "receipts" | "reviews" | "bindings",
  ) {
    const archive = this.ports.persistence.archive;
    if (!archive) fail("SONG_PAGES_LIMIT");
    if (kind === "receipts") {
      while (state.receipts.length >= 512) {
        const record = state.receipts[0]!;
        await archive.rememberPage(
          access.ownerId,
          record.pageId,
          state.pages.find((page) => page.id === record.pageId)?.source,
        );
        await archive.putReceipt(access.ownerId, record);
        state.receipts.shift();
      }
    } else if (kind === "reviews") {
      while (state.reviews.length >= 128) {
        const index = state.reviews.findIndex((review) => review.decision !== "pending");
        if (index < 0) fail("SONG_PAGES_LIMIT");
        await archive.putReview(access.ownerId, state.reviews[index]!);
        state.reviews.splice(index, 1);
      }
    } else {
      while (state.bindings.length >= 512) {
        const index = state.bindings.findIndex((binding) => binding.spaceIds.length === 0);
        if (index < 0) fail("SONG_PAGES_LIMIT");
        const binding = state.bindings[index]!;
        await archive.rememberBindingRevision(access.ownerId, binding.agentId, binding.revision);
        state.bindings.splice(index, 1);
      }
    }
  }

  /** Root calls this from existing revocation/policy invalidation; no additional authority owner. */
  authorizationChanged(): void {
    this.reviewWaits.changed();
  }
  dispose(): void {
    this.closed = true;
    this.reviewWaits.dispose();
  }

  waitForReview(
    access: BotsPagesAccess | null,
    reviewId: string,
    expectedDigest: string,
    signal?: AbortSignal,
  ): Promise<SongPageReview> {
    return this.reviewWaits.wait({
      ownerId: access?.ownerId ?? "",
      agentId: access?.agentId,
      reviewId,
      digest: expectedDigest,
      signal,
      probe: () =>
        this.serial(async () => {
          const current = await this.check(access, signal);
          const state = await this.load(current, signal);
          const review = await this.review(state, current, reviewId);
          if (!review || (current.actor === "agent" && review.source?.agentId !== current.agentId))
            fail("SONG_PAGES_NOT_FOUND");
          this.space(state, current, review.draft.spaceId);
          if (current.actor === "agent" && review.source?.kind === "agent") {
            const binding = state.bindings.find((row) => row.agentId === current.agentId);
            if (
              !binding ||
              binding.dotId !== review.source.dotId ||
              (review.decision === "pending" &&
                (binding.mode !== "write" || binding.revision !== review.source.bindingRevision))
            )
              fail("SONG_PAGES_DENIED");
          }
          await this.check(current, signal);
          return structuredClone(review);
        }),
      onWaiting: (review) =>
        access?.agentId ? this.ports.onReviewWaiting?.(access.agentId, review) : undefined,
    });
  }

  async defaultSpace(access: BotsPagesAccess | null, signal?: AbortSignal): Promise<string> {
    return this.serial(async () => {
      const current = await this.check(access, signal);
      if (current.actor !== "agent") fail("SONG_PAGES_DENIED");
      const state = await this.load(current, signal);
      const id = state.bindings.find((row) => row.agentId === current.agentId)?.defaultSpaceId;
      if (!id) fail("SONG_PAGES_DENIED");
      this.space(state, current, id);
      await this.check(current, signal);
      return id;
    });
  }

  execute(
    access: BotsPagesAccess | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<SongPagesResult> {
    let admission: ResponseAdmission | undefined;
    const operation = this.serial(async () => {
      try {
        const current = await this.check(access, signal);
        const parsed = SongPagesRequestSchema.safeParse(input);
        if (!parsed.success) fail("SONG_PAGES_INVALID");
        const request = parsed.data;
        const state = await this.load(current, signal);
        admission = this.admitResponse(state, current);
        const { result, changed } = await this.apply(state, current, request, signal);
        await this.check(current, signal);
        const response = SongPagesResultSchema.parse(result);
        if (changed) {
          const bounded = BotsPagesStateSchema.safeParse(state);
          if (!bounded.success || Buffer.byteLength(JSON.stringify(state)) > 64 * 1024 * 1024)
            fail("SONG_PAGES_LIMIT");
          // Invalidate before the write await: a lost write acknowledgement must
          // not let an older response assume the binding was unchanged.
          if (request.action === "bind_agent" && response.type === "binding") {
            this.invalidateResponses(
              current.ownerId,
              response.binding.agentId,
              response.binding.revision,
            );
            this.ports.onBindingInvalidated?.(response.binding.agentId);
          }
          await this.ports.persistence.save(current.ownerId, bounded.data);
          await this.check(current, signal);
        }
        return { response, changed };
      } catch (error) {
        if (error instanceof BotsPagesError) throw error;
        fail("SONG_PAGES_UNAVAILABLE");
      }
    });
    return operation
      .then(async ({ response, changed }) => {
        // Foreign cancellation may need to reenter Pages. The serial lane is released here.
        try {
          if (changed && response.type === "review")
            this.reviewWaits.changed({ reviewId: response.review.id });
          if (changed && response.type === "binding")
            this.reviewWaits.changed({ agentId: response.binding.agentId });
          if (changed && response.type === "receipt" && response.receipt.kind === "deleted")
            this.reviewWaits.changed();
          if (response.type === "binding")
            await this.ports.onBindingChanged?.(response.binding.agentId);
          await this.check(access, signal);
          // No await after this comparison: host authority can remain valid while
          // a different owner request replaces this exact Song binding.
          if (admission && admission.currentRevision !== admission.revision)
            fail("SONG_PAGES_DENIED");
          return response;
        } catch (error) {
          if (error instanceof BotsPagesError) throw error;
          return fail("SONG_PAGES_UNAVAILABLE");
        }
      })
      .finally(() => {
        if (admission) this.responses.delete(admission);
      });
  }

  private async bindAgent(
    state: BotsPagesState,
    access: BotsPagesAccess,
    request: Extract<SongPagesRequest, { action: "bind_agent" }>,
    signal?: AbortSignal,
  ): Promise<{ result: SongPagesResult; changed: boolean }> {
    const result = (value: SongPagesResult, changed = false) => ({ result: value, changed });
    await this.checkAgent(access, request.agentId, signal);
    this.validateBinding(state, request);
    const existing = state.bindings.find((row) => row.agentId === request.agentId);
    if ((existing?.revision ?? 0) !== request.expectedRevision) fail("SONG_PAGES_CONFLICT");
    const previousRevision = Math.max(
      existing?.revision ?? 0,
      (await this.ports.persistence.archive?.bindingRevision(access.ownerId, request.agentId)) ?? 0,
    );
    if (!Number.isSafeInteger(previousRevision + 1)) fail("SONG_PAGES_LIMIT");
    if (!existing && state.bindings.length >= 512) await this.makeRoom(state, access, "bindings");
    const binding = {
      agentId: request.agentId,
      dotId: request.dotId,
      spaceIds: request.spaceIds,
      defaultSpaceId: request.defaultSpaceId,
      mode: request.mode,
      revision: previousRevision + 1,
    };
    state.bindings = state.bindings.filter((row) => row.agentId !== binding.agentId);
    state.bindings.push(binding);
    return result({ type: "binding", binding }, true);
  }

  private async mutatePage(
    state: BotsPagesState,
    access: BotsPagesAccess,
    request: Extract<SongPagesRequest, { action: "create_page" | "edit_page" | "delete_page" }>,
  ): Promise<{ result: SongPagesResult; changed: boolean }> {
    const result = (value: SongPagesResult, changed = false) => ({ result: value, changed });
    this.space(state, access, request.spaceId, true);
    if (request.action === "delete_page") this.owner(access);
    const requestDigest = digest(request);
    const old = await this.receipt(state, access, request.requestId);
    if (old) {
      if (old.digest !== requestDigest) fail("SONG_PAGES_CONFLICT");
      return result({ type: "receipt", receipt: old });
    }
    if (state.receipts.length >= 512) await this.makeRoom(state, access, "receipts");
    let page: SongPage;
    if (request.action === "create_page") {
      if (state.pages.length >= 256) fail("SONG_PAGES_LIMIT");
      const pageId = request.pageId ?? this.newId();
      if (await this.pageUsed(state, access, pageId)) fail("SONG_PAGES_CONFLICT");
      this.parent(state, request.spaceId, request.parentId, pageId);
      page = {
        id: pageId,
        spaceId: request.spaceId,
        parentId: request.parentId,
        title: request.title,
        content: request.content,
        revision: 1,
        updatedAt: this.now(),
        source: this.source(state, access),
      };
      state.pages.push(page);
    } else {
      page = this.page(state, access, request.spaceId, request.pageId, true);
      if (page.revision !== request.expectedRevision) fail("SONG_PAGES_CONFLICT");
      if (request.action === "edit_page") {
        this.parent(state, request.spaceId, request.parentId, page.id);
        Object.assign(page, {
          title: request.title,
          content: request.content,
          parentId: request.parentId,
          revision: page.revision + 1,
          updatedAt: this.now(),
          // The latest agent editor owns the page-to-chat link. An owner edit keeps the existing one.
          ...(access.actor === "agent" ? { source: this.source(state, access) } : {}),
        });
      } else {
        await this.ports.persistence.archive?.rememberPage(access.ownerId, page.id, page.source);
        state.pages = state.pages.filter((row) => row.id !== page.id);
        // Retain children at the deleted page's parent, with fresh revisions.
        for (const child of state.pages.filter((row) => row.parentId === page.id)) {
          child.parentId = page.parentId;
          child.revision += 1;
          child.updatedAt = this.now();
        }
        for (const review of state.reviews.filter((row) => row.pageId === page.id))
          review.deleted = true;
        for (const receipt of state.receipts.filter((row) => row.pageId === page.id))
          receipt.deleted = true;
      }
    }
    let kind: "created" | "edited" | "deleted" = "deleted";
    if (request.action === "create_page") kind = "created";
    else if (request.action === "edit_page") kind = "edited";
    const receipt = {
      requestId: request.requestId,
      digest: requestDigest,
      kind,
      pageId: page.id,
      spaceId: page.spaceId,
      revision: page.revision,
      deleted: request.action === "delete_page",
    };
    state.receipts.push(receipt);
    return result({ type: "receipt", receipt }, true);
  }

  private async proposePage(
    state: BotsPagesState,
    access: BotsPagesAccess,
    request: Extract<SongPagesRequest, { action: "propose_page" | "export_conversation" }>,
    signal?: AbortSignal,
  ): Promise<{ result: SongPagesResult; changed: boolean }> {
    const result = (value: SongPagesResult, changed = false) => ({ result: value, changed });
    this.space(state, access, request.spaceId, true);
    let source: SongPageSource | null = null;
    let text: string;
    if (request.action === "export_conversation") {
      await this.checkAgent(access, request.agentId, signal);
      if (!this.ports.readConversation) fail("SONG_PAGES_UNAVAILABLE");
      // Recover an existing export without fetching a newer, different history snapshot.
      const existing = await this.review(state, access, request.requestId, true);
      if (existing) {
        if (
          existing.source?.kind !== "conversation-export" ||
          existing.source.agentId !== request.agentId ||
          existing.draft.spaceId !== request.spaceId ||
          existing.draft.title !== request.title ||
          existing.draft.parentId !== request.parentId
        )
          fail("SONG_PAGES_REVIEW_CHANGED");
        return result({ type: "review", review: existing });
      }
      const history = await this.ports.readConversation(access, request.agentId, signal);
      await this.checkAgent(access, request.agentId, signal);
      text = conversationText(history.messages);
      source = {
        agentId: request.agentId,
        kind: "conversation-export",
        epoch: history.epoch,
        sequence: history.sequence,
      };
    } else text = request.content;
    const draft = {
      spaceId: request.spaceId,
      title: request.title,
      content: text,
      parentId: request.parentId,
    };
    const existing = await this.review(state, access, request.requestId, true);
    if (existing) {
      if (request.action === "propose_page") this.proposalRetry(state, access, existing, draft);
      else if (existing.digest !== digest({ draft, source })) fail("SONG_PAGES_REVIEW_CHANGED");
      return result({ type: "review", review: existing });
    }
    if (request.action === "propose_page") source = this.source(state, access);
    const proposalDigest = digest({ draft, source });
    if (state.reviews.length >= 128) await this.makeRoom(state, access, "reviews");
    this.parent(state, request.spaceId, request.parentId);
    const review = {
      id: this.newId(),
      requestId: request.requestId,
      digest: proposalDigest,
      draft,
      source,
      createdAt: this.now(),
      decision: "pending" as const,
      pageId: null,
      savedRevision: null,
      deleted: false,
    };
    state.reviews.push(review);
    return result({ type: "review", review }, true);
  }

  private async decideReview(
    state: BotsPagesState,
    access: BotsPagesAccess,
    request: Extract<SongPagesRequest, { action: "get_review" | "decide_review" }>,
    signal?: AbortSignal,
  ): Promise<{ result: SongPagesResult; changed: boolean }> {
    const result = (value: SongPagesResult, changed = false) => ({ result: value, changed });
    const review = await this.review(state, access, request.reviewId);
    if (!review || (access.actor === "agent" && review.source?.agentId !== access.agentId))
      fail("SONG_PAGES_NOT_FOUND");
    this.space(state, access, review.draft.spaceId);
    if (request.action === "get_review") return result({ type: "review", review });
    this.owner(access);
    if (review.digest !== request.expectedDigest) fail("SONG_PAGES_REVIEW_CHANGED");
    if (review.decision !== "pending") {
      if ((review.decision === "approved") !== (request.decision === "approve"))
        fail("SONG_PAGES_CONFLICT");
      return result({ type: "review", review });
    }
    if (request.decision === "decline") review.decision = "declined";
    else {
      if (review.source) {
        await this.checkAgent(access, review.source.agentId, signal);
        // Proposals from an agent cannot outlive the explicit Space grant.
        if (review.source.kind === "agent") {
          this.space(
            state,
            { ...access, actor: "agent", agentId: review.source.agentId },
            review.draft.spaceId,
            true,
          );
          const binding = state.bindings.find((row) => row.agentId === review.source!.agentId);
          if (
            !binding ||
            binding.revision !== review.source.bindingRevision ||
            binding.dotId !== review.source.dotId
          )
            fail("SONG_PAGES_DENIED");
        }
      }
      if (state.pages.length >= 256) fail("SONG_PAGES_LIMIT");
      this.parent(state, review.draft.spaceId, review.draft.parentId);
      const pageId = this.newId();
      if (await this.pageUsed(state, access, pageId)) fail("SONG_PAGES_CONFLICT");
      const page = {
        ...review.draft,
        id: pageId,
        revision: 1,
        updatedAt: this.now(),
        source: review.source,
      };
      state.pages.push(page);
      review.decision = "approved";
      review.pageId = page.id;
      review.savedRevision = page.revision;
    }
    return result({ type: "review", review }, true);
  }

  private async apply(
    state: BotsPagesState,
    access: BotsPagesAccess,
    request: SongPagesRequest,
    signal?: AbortSignal,
  ): Promise<{ result: SongPagesResult; changed: boolean }> {
    switch (request.action) {
      case "link_space": {
        this.owner(access);
        const existing = state.spaces.find((space) => space.id === request.spaceId);
        if (existing) {
          if (existing.name !== request.name || existing.description !== request.description)
            fail("SONG_PAGES_CONFLICT");
          return pageResult({ type: "space", space: existing });
        }
        const space = { id: request.spaceId, name: request.name, description: request.description };
        state.spaces.push(space);
        return pageResult({ type: "space", space }, true);
      }
      case "list_spaces": {
        const binding = state.bindings.find((row) => row.agentId === access.agentId);
        return pageResult({
          type: "spaces",
          spaces: state.spaces.filter(
            (space) => access.actor === "owner" || binding?.spaceIds.includes(space.id),
          ),
        });
      }
      case "list_bindings": {
        this.owner(access);
        return pageResult({ type: "bindings", bindings: state.bindings });
      }
      case "bind_agent":
        return this.bindAgent(state, access, request, signal);
      case "list_pages": {
        this.space(state, access, request.spaceId);
        return pageResult({
          type: "pages",
          pages: state.pages
            .filter((page) => page.spaceId === request.spaceId)
            .map(({ content: _content, ...metadata }) => metadata),
        });
      }
      case "read_page":
        return pageResult({
          type: "page",
          page: this.page(state, access, request.spaceId, request.pageId),
        });
      case "create_page":
      case "edit_page":
      case "delete_page":
        return this.mutatePage(state, access, request);
      case "propose_page":
      case "export_conversation":
        return this.proposePage(state, access, request, signal);
      case "list_reviews": {
        this.space(state, access, request.spaceId);
        return pageResult({
          type: "reviews",
          reviews: state.reviews.filter(
            (review) =>
              review.draft.spaceId === request.spaceId &&
              (access.actor === "owner" || review.source?.agentId === access.agentId),
          ),
        });
      }
      case "get_review":
      case "decide_review":
        return this.decideReview(state, access, request, signal);
    }
  }
}
