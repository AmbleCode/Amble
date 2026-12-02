import { z } from "zod";

const id = z.string().min(1).max(120);
const revision = z.number().int().safe().nonnegative();
const title = z.string().max(160);
const content = z.string().max(100000);
export const SongPageSourceSchema = z.strictObject({
  agentId: id,
  kind: z.enum(["agent", "conversation-export"]),
  dotId: id.optional(),
  bindingRevision: revision.optional(),
  epoch: z.string().min(1).max(160).optional(),
  sequence: revision.optional(),
});
export const SongSpaceSchema = z.strictObject({
  id,
  name: z.string().max(160),
  description: z.string().max(2000),
});
export const SongPageSchema = z.strictObject({
  id,
  spaceId: id,
  parentId: id.nullable(),
  title,
  content,
  revision: revision.refine((value) => value > 0),
  updatedAt: revision,
  source: SongPageSourceSchema.nullable(),
});
export const SongAgentBindingSchema = z.strictObject({
  agentId: id,
  dotId: id,
  spaceIds: z.array(id).max(64),
  defaultSpaceId: id.nullable(),
  mode: z.enum(["read", "write"]),
  revision,
});
export const SongPageDraftSchema = z.strictObject({
  spaceId: id,
  title: title.refine((value) => value.trim().length > 0),
  content: z.string().min(1).max(100000),
  parentId: id.nullable(),
});
export const SongPageReviewSchema = z.strictObject({
  id,
  requestId: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  draft: SongPageDraftSchema,
  source: SongPageSourceSchema.nullable(),
  createdAt: revision,
  decision: z.enum(["pending", "approved", "declined"]),
  pageId: id.nullable(),
  savedRevision: revision.nullable(),
  deleted: z.boolean(),
});
export const SongPageReceiptSchema = z.strictObject({
  requestId: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  kind: z.enum(["created", "edited", "deleted"]),
  pageId: id,
  spaceId: id,
  revision,
  deleted: z.boolean(),
});
export const SongPagesRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("link_space"),
    spaceId: id,
    name: z.string().max(160),
    description: z.string().max(2000),
  }),
  z.strictObject({ action: z.literal("list_spaces") }),
  z.strictObject({ action: z.literal("list_bindings") }),
  z.strictObject({
    action: z.literal("bind_agent"),
    agentId: id,
    dotId: id,
    spaceIds: z.array(id).max(64),
    defaultSpaceId: id.nullable(),
    mode: z.enum(["read", "write"]),
    expectedRevision: revision,
  }),
  z.strictObject({ action: z.literal("list_pages"), spaceId: id }),
  z.strictObject({ action: z.literal("read_page"), spaceId: id, pageId: id }),
  z.strictObject({
    action: z.literal("create_page"),
    requestId: id,
    pageId: id.optional(),
    spaceId: id,
    parentId: id.nullable(),
    title,
    content,
  }),
  z.strictObject({
    action: z.literal("edit_page"),
    requestId: id,
    spaceId: id,
    pageId: id,
    expectedRevision: revision,
    parentId: id.nullable(),
    title,
    content,
  }),
  z.strictObject({
    action: z.literal("delete_page"),
    requestId: id,
    spaceId: id,
    pageId: id,
    expectedRevision: revision,
  }),
  z.strictObject({
    action: z.literal("propose_page"),
    requestId: id,
    ...SongPageDraftSchema.shape,
  }),
  z.strictObject({ action: z.literal("list_reviews"), spaceId: id }),
  z.strictObject({ action: z.literal("get_review"), reviewId: id }),
  z.strictObject({
    action: z.literal("decide_review"),
    reviewId: id,
    expectedDigest: z.string().regex(/^[a-f0-9]{64}$/),
    decision: z.enum(["approve", "decline"]),
  }),
  z.strictObject({
    action: z.literal("export_conversation"),
    requestId: id,
    agentId: id,
    spaceId: id,
    title: title.refine((value) => value.trim().length > 0),
    parentId: id.nullable(),
  }),
]);
export const SongPagesResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("space"), space: SongSpaceSchema }),
  z.strictObject({ type: z.literal("spaces"), spaces: z.array(SongSpaceSchema).max(64) }),
  z.strictObject({ type: z.literal("binding"), binding: SongAgentBindingSchema }),
  z.strictObject({
    type: z.literal("bindings"),
    bindings: z.array(SongAgentBindingSchema).max(512),
  }),
  z.strictObject({ type: z.literal("page"), page: SongPageSchema }),
  z.strictObject({
    type: z.literal("pages"),
    pages: z.array(SongPageSchema.omit({ content: true })).max(256),
  }),
  z.strictObject({ type: z.literal("review"), review: SongPageReviewSchema }),
  z.strictObject({ type: z.literal("reviews"), reviews: z.array(SongPageReviewSchema).max(128) }),
  z.strictObject({ type: z.literal("receipt"), receipt: SongPageReceiptSchema }),
]);
export const SongPagesSessionRequestSchema = z.strictObject({
  type: z.literal("song.pages.request"),
  requestId: z.string().min(1).max(200),
  request: SongPagesRequestSchema,
});
export const SongPagesSessionResponseSchema = z.strictObject({
  type: z.literal("song.pages.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongPagesResultSchema,
  }),
});
export type SongPagesRequest = z.infer<typeof SongPagesRequestSchema>;
export type SongPagesResult = z.infer<typeof SongPagesResultSchema>;
export type SongSpace = z.infer<typeof SongSpaceSchema>;
export type SongPage = z.infer<typeof SongPageSchema>;
export type SongPageSource = z.infer<typeof SongPageSourceSchema>;
export type SongAgentBinding = z.infer<typeof SongAgentBindingSchema>;
export type SongPageReview = z.infer<typeof SongPageReviewSchema>;
