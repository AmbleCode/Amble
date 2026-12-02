import { z } from "zod";
import { DIRECT_KEY_SOURCES, type DirectKeyProvider } from "./direct-key-sources.js";
import { NATIVE_ACCOUNT_PROVIDERS } from "./native-cli-accounts.js";

export const NativeAccountProviderSchema = z.enum(NATIVE_ACCOUNT_PROVIDERS);
export const NativeAccountServiceSchema = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,99}$/);

const Id = z.string().min(1).max(200);
export const DirectKeyProviderSchema = z.enum(
  DIRECT_KEY_SOURCES.map((source) => source.id) as [DirectKeyProvider, ...DirectKeyProvider[]],
);
export const ProviderKeysRequestSchema = z.discriminatedUnion("operation", [
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("list"),
    catalogVersion: z.literal(2).optional(),
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("list-accounts"),
    catalogVersion: z.literal(3).optional(),
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("save-account"),
    provider: NativeAccountProviderSchema.optional(),
    service: NativeAccountServiceSchema.optional(),
    name: z.string().trim().min(1).max(100),
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("edit-account"),
    id: Id,
    name: z.string().trim().min(1).max(100),
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("remove-account"),
    id: Id,
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("verify-account"),
    id: Id,
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("save"),
    catalogVersion: z.literal(2).optional(),
    provider: DirectKeyProviderSchema,
    name: z.string().trim().min(1).max(100),
    apiKey: z.string().trim().min(1).max(4096),
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("edit"),
    catalogVersion: z.literal(2).optional(),
    id: Id,
    name: z.string().trim().min(1).max(100),
    apiKey: z.string().trim().min(1).max(4096).optional(),
  }),
  z.object({
    type: z.literal("provider.keys.request"),
    requestId: Id,
    operation: z.literal("remove"),
    catalogVersion: z.literal(2).optional(),
    id: Id,
  }),
]);
export const ProviderApiKeyEntrySchema = z.object({
  id: Id,
  provider: DirectKeyProviderSchema,
  name: z.string().max(100),
  enabled: z.boolean(),
  kind: z.undefined().optional(),
});
export const ProviderAccountEntrySchema = ProviderApiKeyEntrySchema.extend({
  provider: NativeAccountProviderSchema,
  kind: z.literal("cli-account"),
  service: NativeAccountServiceSchema.optional(),
  // Sign-in was copied here by the retired owner account transfer and is a plaintext file.
  copiedLogin: z.literal(true).optional(),
});
export type ProviderApiKeyEntry = z.infer<typeof ProviderApiKeyEntrySchema>;
export type ProviderAccountEntry = z.infer<typeof ProviderAccountEntrySchema>;
export type ProviderKeyEntry = ProviderAccountEntry | ProviderApiKeyEntry;
export const ProviderKeyEntrySchema: z.ZodType<ProviderKeyEntry> = z.union([
  ProviderAccountEntrySchema,
  ProviderApiKeyEntrySchema,
]);
export const ProviderKeysResponseSchema = z.object({
  type: z.literal("provider.keys.response"),
  payload: z.object({
    requestId: Id,
    entries: z.array(ProviderKeyEntrySchema).max(100),
    /** Absent on older hosts. Do not offer newer source IDs to such hosts. */
    sources: z.array(DirectKeyProviderSchema).max(DIRECT_KEY_SOURCES.length).optional(),
    diagnostic: z.string().max(200).optional(),
  }),
});
type Request = z.infer<typeof ProviderKeysRequestSchema>;
export type ProviderKeysInput = Request extends infer T
  ? T extends Request
    ? Omit<T, "type" | "requestId">
    : never
  : never;
export type ProviderApiKeysInput = Exclude<
  ProviderKeysInput,
  {
    operation:
      | "list-accounts"
      | "save-account"
      | "edit-account"
      | "remove-account"
      | "verify-account";
  }
>;
