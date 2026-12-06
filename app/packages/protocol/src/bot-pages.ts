import { z } from "zod";

const id = z.string().min(1).max(120);
const revision = z.number().int().safe().nonnegative();
const title = z.string().max(160);
const content = z.string().max(100000);
export const BotPageSourceSchema = z.strictObject({
  agentId: id,
  kind: z.enum(["agent", "conversation-export"]),
  dotId: id.optional(),
  bindingRevision: revision.optional(),
  epoch: z.string().min(1).max(160).optional(),
  sequence: revision.optional(),
});
export const BotsSpaceSchema = z.strictObject({
  id,
  name: z.string().max(160),
  description: z.string().max(2000),
});
export const BotPageSchema = z.strictObject({
  id,
  spaceId: id,
  parentId: id.nullable(),
  title,
  content,
  revision: revision.refine((value) => value > 0),
  updatedAt: revision,
  source: BotPageSourceSchema.nullable(),
});
export const BotAgentBindingSchema = z.strictObject({
  agentId: id,
  dotId: id,
  spaceIds: z.array(id).max(64),
  defaultSpaceId: id.nullable(),
  mode: z.enum(["read", "write"]),
  revision,
});
export const BotPageDraftSchema = z.strictObject({
  spaceId: id,
  title: title.refine((value) => value.trim().length > 0),
  content: z.string().min(1).max(100000),
  parentId: id.nullable(),
});
export const BotPageReviewSchema = z.strictObject({
  id,
  requestId: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  draft: BotPageDraftSchema,
  source: BotPageSourceSchema.nullable(),
  createdAt: revision,
  decision: z.enum(["pending", "approved", "declined"]),
  pageId: id.nullable(),
  savedRevision: revision.nullable(),
  deleted: z.boolean(),
});
export const BotPageReceiptSchema = z.strictObject({
  requestId: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  kind: z.enum(["created", "edited", "deleted"]),
  pageId: id,
  spaceId: id,
  revision,
  deleted: z.boolean(),
});
export const BotPagesRequestSchema = z.discriminatedUnion("action", [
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
    ...BotPageDraftSchema.shape,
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
export const BotPagesResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("space"), space: BotsSpaceSchema }),
  z.strictObject({ type: z.literal("spaces"), spaces: z.array(BotsSpaceSchema).max(64) }),
  z.strictObject({ type: z.literal("binding"), binding: BotAgentBindingSchema }),
  z.strictObject({
    type: z.literal("bindings"),
    bindings: z.array(BotAgentBindingSchema).max(512),
  }),
  z.strictObject({ type: z.literal("page"), page: BotPageSchema }),
  z.strictObject({
    type: z.literal("pages"),
    pages: z.array(BotPageSchema.omit({ content: true })).max(256),
  }),
  z.strictObject({ type: z.literal("review"), review: BotPageReviewSchema }),
  z.strictObject({ type: z.literal("reviews"), reviews: z.array(BotPageReviewSchema).max(128) }),
  z.strictObject({ type: z.literal("receipt"), receipt: BotPageReceiptSchema }),
]);
export const BotPagesSessionRequestSchema = z.strictObject({
  type: z.literal("song.pages.request"),
  requestId: z.string().min(1).max(200),
  request: BotPagesRequestSchema,
});
export const BotPagesSessionResponseSchema = z.strictObject({
  type: z.literal("song.pages.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotPagesResultSchema,
  }),
});
export type BotPagesRequest = z.infer<typeof BotPagesRequestSchema>;
export type BotPagesResult = z.infer<typeof BotPagesResultSchema>;
export type BotsSpace = z.infer<typeof BotsSpaceSchema>;
export type BotPage = z.infer<typeof BotPageSchema>;
export type BotPageSource = z.infer<typeof BotPageSourceSchema>;
export type BotAgentBinding = z.infer<typeof BotAgentBindingSchema>;
export type BotPageReview = z.infer<typeof BotPageReviewSchema>;
