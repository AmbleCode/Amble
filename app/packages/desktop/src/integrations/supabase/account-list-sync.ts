import { z } from "zod";
import {
  ACCOUNT_LIST_SYNC_MAX_BYTES,
  AccountListEntrySchema,
  AccountListSyncRequestSchema,
  AccountListSyncResponseSchema,
  accountListEntryKey,
} from "@getpaseo/protocol/account-list-sync";

export const ACCOUNT_SYNC_LIMIT = "ACCOUNT_SYNC_LIMIT";

/**
 * The wire entry schema with only its aggregate bounds relaxed, taken from the shared
 * `AccountListEntrySchema` and canonical key so shape and identity cannot drift.
 */
const unboundedEntries = z
  .record(z.string().min(1).max(4096), AccountListEntrySchema)
  .refine((entries) =>
    Object.entries(entries).every(([key, entry]) => key === accountListEntryKey(entry)),
  );

/** Structurally valid presentation state with no aggregate bound applied. */
const structurallyValidEntries = (value: unknown): boolean =>
  unboundedEntries.safeParse(value).success;

/**
 * True when the state is well-formed and merely too large to exchange, using the shared wire
 * budget. Main reports the same permanent capacity condition the service would, instead of
 * flattening a durable local backlog into a transient refusal.
 */
const exceedsWireBudget = (value: unknown): boolean => {
  if (!structurallyValidEntries(value)) return false;
  return (
    Object.keys(value as Record<string, unknown>).length > 2048 ||
    new TextEncoder().encode(JSON.stringify(value)).length > ACCOUNT_LIST_SYNC_MAX_BYTES
  );
};

/**
 * The request's own shape — required fields, no unknown keys, and the exact UUID rule the
 * shared schema accepts — decided by the shared schema itself. `changes` and `seed` are
 * substituted with an empty map, which always satisfies it, so this call can only fail on
 * the top level. A hand-written UUID regex here was narrower than the contract and ignored
 * unknown keys, which misclassified real requests.
 */
const topLevelValid = (input: unknown): boolean => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const request = input as Record<string, unknown>;
  return AccountListSyncRequestSchema.safeParse({
    ...request,
    changes: {},
    ...(request.seed !== undefined ? { seed: {} } : {}),
  }).success;
};

/**
 * Classify before parsing, so a request that is merely too large reports the same permanent
 * capacity condition the service would, while a malformed one still fails as invalid.
 *
 * Order matters: payload maps first, so a missing or non-object `changes` is invalid rather
 * than hidden by the substitution; top level second; budget last.
 */
const classifyRequest = (raw: unknown): "capacity" | "invalid" | "valid" => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "invalid";
  const request = raw as Record<string, unknown>;
  if (!structurallyValidEntries(request.changes)) return "invalid";
  if (request.seed !== undefined && !structurallyValidEntries(request.seed)) return "invalid";
  if (!topLevelValid(raw)) return "invalid";
  return exceedsWireBudget(request.changes) || exceedsWireBudget(request.seed)
    ? "capacity"
    : "valid";
};

/**
 * PostgREST reports a raised function error as a JSON body carrying its message. This
 * one code is permanent for the account rather than transient, so it is forwarded to the
 * renderer instead of being flattened into "unavailable". Only the code crosses: no body
 * text, no provider detail. A missing or older service answers 404/426 and stays
 * unavailable, so it is never reported as capacity.
 */
function serviceRefusal(body: string): never {
  if (body.length <= 4096) {
    let message: unknown;
    try {
      const parsed: unknown = JSON.parse(body);
      message =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as { message?: unknown }).message
          : undefined;
    } catch {
      message = undefined;
    }
    if (message === ACCOUNT_SYNC_LIMIT) throw new Error(ACCOUNT_SYNC_LIMIT);
  }
  // The body is discarded, not attached: Main's errors cross to the renderer and into
  // diagnostics, so no service text or identifier may survive in error metadata.
  throw new Error("ACCOUNT_SYNC_UNAVAILABLE");
}

export function createAccountListSyncTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  return async (
    raw: unknown,
    identity: { userId: string; accessToken: string; signal: AbortSignal },
  ) => {
    // Classified before parsing, so a durable local backlog past the wire budget reports
    // the same permanent capacity condition the service would, instead of a ZodError the
    // renderer cannot tell from a malformed payload. Identity is still checked first by the
    // handler that owns authorization.
    const classification = classifyRequest(raw);
    if (classification === "capacity") throw new Error(ACCOUNT_SYNC_LIMIT);
    const request = AccountListSyncRequestSchema.parse(raw);
    if (request.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const response = await fetcher(`${config.projectUrl}/rest/v1/rpc/exchange_account_list_state`, {
      method: "POST",
      signal: AbortSignal.any([identity.signal, AbortSignal.timeout(15000)]),
      headers: {
        apikey: config.publishableKey,
        Authorization: `Bearer ${identity.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_changes: request.changes, p_seed: request.seed ?? null }),
    });
    if (!response.ok) serviceRefusal(await readBoundedResponse(response));
    const body = await readBoundedResponse(response);
    if (body.length > 524288) throw new Error("ACCOUNT_SYNC_INVALID");
    const result = AccountListSyncResponseSchema.parse(JSON.parse(body));
    if (result.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    return result;
  };
}

async function readBoundedResponse(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > 524288) throw new Error("ACCOUNT_SYNC_INVALID");
    return text;
  }
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 524288) {
        await reader.cancel();
        throw new Error("ACCOUNT_SYNC_INVALID");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}
