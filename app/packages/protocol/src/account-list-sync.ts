import { z } from "zod";

/**
 * Network budget for one account's presentation state, shared with
 * `supabase/account-list-sync.sql`. The server measures the SAME canonical compact JSON
 * (`public.jsonb_compact_length`), so a request this passes is not refused by the server
 * for size. Both sides count compact JSON: keys and values in UTF-8, no whitespace.
 *
 * Local persistence is deliberately NOT bounded by this. Pending edits, the cached account
 * snapshot and the device backup must survive even when they exceed the network budget;
 * see `features/account-billing/account-list-sync/storage.ts`.
 */
export const ACCOUNT_LIST_SYNC_MAX_BYTES = 262144;
const id = z.string().min(1).max(2048);
const keys = z.array(id).max(1024);
export const AccountListEntrySchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("chat"),
    workspaceKey: id,
    agentId: id,
    open: z.boolean(),
    hidden: z.boolean(),
    pinned: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("order"),
    scope: z.enum(["projects", "pinnedProjects", "pinnedWorkspaces", "workspaces"]),
    projectKey: id.optional(),
    keys,
  }),
]);
export type AccountListEntry = z.infer<typeof AccountListEntrySchema>;
export function accountListEntryKey(entry: AccountListEntry): string {
  return entry.kind === "chat"
    ? JSON.stringify(["chat", entry.workspaceKey, entry.agentId])
    : JSON.stringify(["order", entry.scope, entry.projectKey ?? ""]);
}
export const AccountListEntriesSchema = z
  .record(z.string().min(1).max(4096), AccountListEntrySchema)
  .refine((entries) => Object.keys(entries).length <= 2048)
  .refine((entries) =>
    Object.entries(entries).every(([key, entry]) => key === accountListEntryKey(entry)),
  )
  .refine(
    (entries) =>
      new TextEncoder().encode(JSON.stringify(entries)).length <= ACCOUNT_LIST_SYNC_MAX_BYTES,
  );
export type AccountListEntries = z.infer<typeof AccountListEntriesSchema>;
export const AccountListSyncRequestSchema = z.strictObject({
  userId: z.string().uuid(),
  changes: AccountListEntriesSchema,
  seed: AccountListEntriesSchema.optional(),
});
export const AccountListSyncResponseSchema = z.strictObject({
  userId: z.string().uuid(),
  entries: AccountListEntriesSchema,
});
export type AccountListSyncRequest = z.infer<typeof AccountListSyncRequestSchema>;
export type AccountListSyncResponse = z.infer<typeof AccountListSyncResponseSchema>;
