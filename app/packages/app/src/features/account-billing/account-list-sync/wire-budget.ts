import { z } from "zod";
import {
  ACCOUNT_LIST_SYNC_MAX_BYTES,
  AccountListEntrySchema,
  AccountListSyncRequestSchema,
  accountListEntryKey,
} from "@getpaseo/protocol/account-list-sync";

/**
 * The wire budget, classified before dispatch.
 *
 * Local persistence deliberately retains pending edits that exceed the wire budget, so a
 * request handed to this layer can be structurally valid and still too large to exchange.
 * `AccountListSyncRequestSchema` encodes the aggregate wire bound, so parsing such a
 * request throws a ZodError indistinguishable from a genuinely malformed payload — and the
 * engine would then treat a permanent condition as transient and retry forever. Reporting
 * the same code the service would report makes the capacity path permanent on the client as
 * well.
 *
 * Shape is taken from the shared `AccountListEntrySchema`, and the byte budget from the
 * shared `ACCOUNT_LIST_SYNC_MAX_BYTES`, so this cannot drift from the contract. Nothing
 * here weakens the schema: a request that is merely too large is classified, and everything
 * else still goes through the schema unchanged.
 */

/**
 * The wire entry schema with only its aggregate bounds relaxed.
 *
 * Taken from the shared `AccountListEntrySchema` and the shared canonical key, so entry
 * shape and key identity cannot drift from the contract. The one rule the protocol does not
 * export is the key/entry identity check, which is restated here.
 */
const unboundedEntries = z
  .record(z.string().min(1).max(4096), AccountListEntrySchema)
  .refine((entries) =>
    Object.entries(entries).every(([key, entry]) => key === accountListEntryKey(entry)),
  );

/**
 * Presentation state that is structurally valid, with no aggregate size or count bound.
 * This is the difference from the wire schema, and it is the whole point: an account that
 * outgrew the network budget must still be recognisable as valid.
 */
const structurallyValidEntries = (value: unknown): boolean =>
  unboundedEntries.safeParse(value).success;

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * True when the state is well-formed and merely too large to exchange: more than 2,048
 * entries, or more than 256 KiB as compact JSON. The client-side twin of the server's
 * refusal, using the same budget.
 */
export function exceedsWireBudget(value: unknown): boolean {
  if (!structurallyValidEntries(value)) return false;
  return (
    Object.keys(value as Record<string, unknown>).length > 2048 ||
    bytes(value) > ACCOUNT_LIST_SYNC_MAX_BYTES
  );
}

/**
 * The request's own shape — required fields, no unknown keys, and the exact UUID rule the
 * shared schema accepts — decided by the shared schema itself rather than a local regex.
 *
 * `changes` and `seed` are substituted with an empty map, which always satisfies the schema,
 * so this call can only fail on the top level. Hand-writing that check here previously used a
 * narrower UUID rule than the contract and ignored unknown keys, which misclassified real
 * requests.
 */
function topLevelValid(input: unknown): boolean {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const request = input as Record<string, unknown>;
  return AccountListSyncRequestSchema.safeParse({
    ...request,
    changes: {},
    ...(request.seed !== undefined ? { seed: {} } : {}),
  }).success;
}

/**
 * Classify a request the wire schema would reject.
 *
 * `capacity` means structurally valid and too large — permanent, and reported as such.
 * `invalid` means genuinely malformed and keeps failing as invalid. `valid` means the schema
 * will accept it.
 *
 * Order matters: the payload maps are checked first, so a missing or non-object `changes` is
 * `invalid` rather than being hidden by the substitution; the top level second, so unknown
 * keys and the shared UUID rule decide; the budget last.
 */
export function classifyRequest(input: unknown): "capacity" | "invalid" | "valid" {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "invalid";
  const request = input as Record<string, unknown>;
  if (!structurallyValidEntries(request.changes)) return "invalid";
  if (request.seed !== undefined && !structurallyValidEntries(request.seed)) return "invalid";
  if (!topLevelValid(input)) return "invalid";
  return exceedsWireBudget(request.changes) || exceedsWireBudget(request.seed)
    ? "capacity"
    : "valid";
}
