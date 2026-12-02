import { createHash } from "node:crypto";
import { z } from "zod";
import {
  SongPageReceiptSchema,
  SongPageReviewSchema,
  SongPageSourceSchema,
  type SongPageReview,
  type SongPageSource,
} from "@getpaseo/protocol/song-pages";
import { BotsArchiveFiles } from "./archive-files.js";
import { BotsPagesError, type BotsPageReceipt, type BotsPagesArchive } from "./contracts.js";

const id = z.string().min(1).max(120);
const reference = z.strictObject({ requestId: id, reviewId: id });
const pageFence = z.strictObject({ pageId: id });
const pageSource = z.strictObject({ pageId: id, source: SongPageSourceSchema.nullable() });
const bindingFence = z.strictObject({
  agentId: id,
  revision: z.number().int().safe().nonnegative(),
});
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Full immutable closed outcomes, indexed without lifetime-sized in-memory arrays. */
export class FileBotsPagesArchive implements BotsPagesArchive {
  private readonly files: BotsArchiveFiles;
  constructor(directory: string) {
    this.files = new BotsArchiveFiles(directory);
  }

  private key(ownerId: string, kind: string, key: string) {
    if (!ownerId || ownerId.length > 512 || !id.safeParse(key).success)
      throw new BotsPagesError("SONG_PAGES_INVALID");
    const fingerprint = hash(key);
    return [`${hash(ownerId)}.archive`, kind, fingerprint.slice(0, 2), `${fingerprint}.json`];
  }

  async receipt(ownerId: string, requestId: string) {
    const raw = await this.files.read(this.key(ownerId, "receipts", requestId));
    if (raw === null) return null;
    const parsed = SongPageReceiptSchema.safeParse(raw);
    if (!parsed.success || parsed.data.requestId !== requestId)
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    return parsed.data;
  }

  async review(ownerId: string, reviewId: string) {
    const raw = await this.files.read(this.key(ownerId, "reviews", reviewId));
    if (raw === null) return null;
    const parsed = SongPageReviewSchema.safeParse(raw);
    if (!parsed.success || parsed.data.id !== reviewId || parsed.data.decision === "pending")
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    return parsed.data;
  }

  async reviewRequest(ownerId: string, requestId: string) {
    const raw = await this.files.read(this.key(ownerId, "review-requests", requestId));
    if (raw === null) return null;
    const parsed = reference.safeParse(raw);
    if (!parsed.success || parsed.data.requestId !== requestId)
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    const review = await this.review(ownerId, parsed.data.reviewId);
    if (!review || review.requestId !== requestId)
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    return review;
  }

  async putReceipt(ownerId: string, receipt: BotsPageReceipt) {
    await this.rememberPage(ownerId, receipt.pageId);
    await this.files.write(
      this.key(ownerId, "receipts", receipt.requestId),
      SongPageReceiptSchema.parse({ ...receipt, deleted: receipt.kind === "deleted" }),
    );
  }

  async putReview(ownerId: string, review: SongPageReview) {
    if (review.decision === "pending") throw new BotsPagesError("SONG_PAGES_INVALID");
    if (review.pageId) await this.rememberPage(ownerId, review.pageId, review.source);
    const value = SongPageReviewSchema.parse({ ...review, deleted: false });
    await this.files.write(this.key(ownerId, "reviews", review.id), value);
    await this.files.write(this.key(ownerId, "review-requests", review.requestId), {
      requestId: review.requestId,
      reviewId: review.id,
    });
  }

  async pageUsed(ownerId: string, pageId: string) {
    const raw = await this.files.read(this.key(ownerId, "pages", pageId));
    if (raw === null) return false;
    const parsed = pageFence.safeParse(raw);
    if (!parsed.success || parsed.data.pageId !== pageId)
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    return true;
  }
  async rememberPage(ownerId: string, pageId: string, source?: SongPageSource | null) {
    await this.files.write(this.key(ownerId, "pages", pageId), { pageId });
    if (source !== undefined)
      await this.files.write(
        this.key(ownerId, "page-sources", pageId),
        pageSource.parse({ pageId, source }),
      );
  }
  async bindingRevision(ownerId: string, agentId: string) {
    const raw = await this.files.read(this.key(ownerId, "bindings", agentId));
    if (raw === null) return 0;
    const parsed = bindingFence.safeParse(raw);
    if (!parsed.success || parsed.data.agentId !== agentId)
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    return parsed.data.revision;
  }
  async rememberBindingRevision(ownerId: string, agentId: string, revision: number) {
    const current = await this.bindingRevision(ownerId, agentId);
    if (current >= revision) return;
    const value = bindingFence.parse({ agentId, revision });
    await this.files.write(this.key(ownerId, "bindings", agentId), value, false);
  }
}
