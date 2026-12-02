import { z } from 'zod';

export const CONVERSATION_SHARE_CODES = [
  'ACCOUNT_AUTH_REQUIRED',
  'SESSION_LINK_INVALID',
  'SESSION_LINK_UNAVAILABLE',
  'SESSION_LINK_NOT_FOUND',
  'SESSION_LINK_LIMIT',
  'SESSION_LINK_CONFLICT',
  'SESSION_LINK_SETUP_REQUIRED',
] as const;
export const ConversationShareIdSchema = z.string().regex(/^[a-f0-9]{32}$/);
export const ConversationShareRecordSchema = z
  .object({
    id: ConversationShareIdSchema,
    title: z.string().max(1000),
    createdAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const CreatedConversationShareSchema = ConversationShareRecordSchema.extend({
  url: z.string().refine((value) => {
    try {
      const u = new URL(value);
      return (
        (u.origin === 'https://app.amblecode.com' || u.origin === 'https://app.lyrestudio.net') &&
        !u.username &&
        !u.password &&
        !u.search &&
        /^\/share\/[a-f0-9]{32}$/.test(u.pathname) &&
        /^#[A-Za-z0-9_-]{43}$/.test(u.hash)
      );
    } catch {
      return false;
    }
  }),
})
  .strict()
  .refine((value) => new URL(value.url).pathname === `/share/${value.id}`);
export const ConversationShareCommandSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('create'),
      requestId: z.uuid(),
      bundle: z.string().max(2 * 1024 * 1024),
      expiresIn: z.union([z.literal(3600), z.literal(86400), z.literal(604800)]),
    })
    .strict(),
  z.object({ action: z.literal('list') }).strict(),
  z.object({ action: z.literal('revoke'), id: ConversationShareIdSchema }).strict(),
]);
export const ConversationShareListSchema = z
  .object({ links: z.array(ConversationShareRecordSchema).max(100) })
  .strict();
export const ConversationShareRevokedSchema = z.object({ revoked: z.literal(true) }).strict();
export const ConversationShareResolvedSchema = z
  .object({
    bundle: z.string().max(2 * 1024 * 1024),
    createdAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const ConversationShareResultSchema = z.union([
  CreatedConversationShareSchema,
  ConversationShareListSchema,
  ConversationShareRevokedSchema,
]);
export type ConversationShareCommand = z.infer<typeof ConversationShareCommandSchema>;
export type ConversationShareResult = z.infer<typeof ConversationShareResultSchema>;
export type CreatedConversationShare = z.infer<typeof CreatedConversationShareSchema>;
export type ConversationShareResolved = z.infer<typeof ConversationShareResolvedSchema>;
export function conversationShareFailure(error: unknown): Error {
  const message = error instanceof Error ? error.message : '';
  return new Error(
    CONVERSATION_SHARE_CODES.find((code) => code === message) ?? 'SESSION_LINK_UNAVAILABLE',
  );
}
