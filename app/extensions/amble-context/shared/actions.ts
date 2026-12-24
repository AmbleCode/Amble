import {
  defineRpc,
  defineAttachmentSource,
  PluginAttachmentSearchPayloadSchema,
} from "@amble/plugin";
import { z } from "zod";

export const providerSchema = z.enum([
  "slack",
  "microsoft-teams",
  "discord",
  "linear",
  "github",
  "notion",
]);
export type Provider = z.infer<typeof providerSchema>;
const scope = z.object({ workspaceId: z.string().min(1).max(256) });
export const documentSchema = z.object({
  provider: providerSchema,
  url: z
    .url()
    .max(4096)
    .refine((value) => {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    }),
  title: z.string().max(4096),
  markdown: z.string().max(40_000),
  messageCount: z.number().int().min(0).max(50),
  truncated: z.boolean(),
  readAt: z.string().datetime(),
});
export type Document = z.infer<typeof documentSchema>;
export const excerptSchema = z.object({ id: z.string().uuid(), document: documentSchema });
export type Excerpt = z.infer<typeof excerptSchema>;
export const shelfSchema = z.object({
  workspaceId: z.string(),
  workspaceName: z.string(),
  items: z.array(excerptSchema).max(100),
  connections: z.array(z.object({ provider: providerSchema, connected: z.boolean() })).max(6),
});
export type Shelf = z.infer<typeof shelfSchema>;
export const resultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("resolved"), review: excerptSchema }),
  z.object({
    status: z.literal("unavailable"),
    code: z.string().max(64),
    message: z.string().max(1024),
  }),
]);
export const readShelf = defineRpc({ name: "context.list", input: scope, output: shelfSchema });
export const previewLink = defineRpc({
  name: "context.preview",
  input: scope.extend({ url: z.string().trim().min(1).max(4096) }),
  output: resultSchema,
});
export const saveReview = defineRpc({
  name: "context.save",
  input: scope.extend({ id: z.string().uuid() }),
  output: shelfSchema,
});
export const removeExcerpt = defineRpc({
  name: "context.remove",
  input: scope.extend({ id: z.string().uuid() }),
  output: shelfSchema,
});
export const discardReview = defineRpc({
  name: "context.discard",
  input: scope.extend({ id: z.string().uuid() }),
  output: z.null(),
});
export const searchExcerpts = defineRpc({
  name: "context.search",
  input: scope.extend({ query: z.string().max(1000) }),
  output: PluginAttachmentSearchPayloadSchema,
});
export const savedContext = defineAttachmentSource({
  id: "saved-context",
  title: "Saved context",
  icon: "BookOpen",
  pickerTitle: "Attach saved context",
  searchPlaceholder: "Search this workspace's excerpts",
  search: searchExcerpts,
});
