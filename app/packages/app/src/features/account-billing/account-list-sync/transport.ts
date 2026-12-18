import {
  AccountListSyncRequestSchema,
  AccountListSyncResponseSchema,
  type AccountListSyncRequest,
} from "@getpaseo/protocol/account-list-sync";
import {
  accountServiceConfiguration,
  getAccountAccessToken,
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";

import { ACCOUNT_SYNC_LIMIT, isCapacityRefusal } from "./engine";
import { classifyRequest } from "./wire-budget";

/**
 * PostgREST reports a raised function error as a JSON body carrying the message. Only
 * this one code is recognised, and only as a code. The body itself is discarded entirely:
 * it is not returned, logged, shown, or attached as error metadata, so a service error
 * carrying a query fragment, an identifier or a credential detail cannot reach a
 * diagnostic export through `cause` or any other enumerable property.
 *
 * Anything else stays the generic unavailable condition, so a missing or older service
 * (404/426) can never be reported as capacity.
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
  throw new Error("ACCOUNT_SYNC_UNAVAILABLE");
}

/**
 * A refusal from the optional Main bridge, as a bare code.
 *
 * The caught error is deliberately not attached anywhere, not even as `cause`: Main's
 * failures may carry service text or an identifier, and renderer-side diagnostics walk
 * the `cause` chain. Losing the original is the intended trade — the renderer is told
 * the code, and nothing else survives it.
 */
function bridgeFailure(error: unknown): Error {
  return new Error(isCapacityRefusal(error) ? ACCOUNT_SYNC_LIMIT : "ACCOUNT_SYNC_UNAVAILABLE");
}

/**
 * Classify before dispatch, so a structurally valid but oversized request is reported as
 * the permanent capacity condition rather than as a malformed request.
 *
 * Without this, local persistence legitimately retaining pending edits beyond the wire
 * budget would make `AccountListSyncRequestSchema` throw, and the engine would back off and
 * retry a request that can never be accepted. A genuinely malformed request still fails as
 * invalid; nothing here weakens or replaces the shared schema.
 */
function parseRequest(input: unknown): AccountListSyncRequest {
  const classification = classifyRequest(input);
  if (classification === "capacity") throw new Error(ACCOUNT_SYNC_LIMIT);
  return AccountListSyncRequestSchema.parse(input);
}

export async function exchangeAccountLists(input: AccountListSyncRequest) {
  const request = parseRequest(input);
  // Pins and list order sync through the person's own hosts. The account copy is only read.
  if (Object.keys(request.changes).length || request.seed !== undefined)
    throw new Error("ACCOUNT_SYNC_READ_ONLY");
  const bridge = getAccountBridge();
  if (bridge?.listSync) {
    try {
      return AccountListSyncResponseSchema.parse(await bridge.listSync(request));
    } catch (error) {
      // Main forwards the capacity code it already verified; everything else is generic.
      throw bridgeFailure(error);
    }
  }
  const generation = getAccountSessionGeneration();
  const config = accountServiceConfiguration();
  const token = await getAccountAccessToken();
  if (!config || !token || !isAccountSessionCurrent(request.userId, generation))
    throw new Error("ACCOUNT_AUTH_REQUIRED");
  // Captured so the narrowing above survives into the dispatch closure below.
  const service = config;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    return await dispatch();
  } finally {
    clearTimeout(timeout);
  }

  async function dispatch() {
    const response = await fetch(`${service.url}/rest/v1/rpc/exchange_account_list_state`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        apikey: service.key,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_changes: request.changes, p_seed: request.seed ?? null }),
    });
    if (!response.ok) serviceRefusal(await readBoundedResponse(response));
    const text = await readBoundedResponse(response);
    if (text.length > 524288) throw new Error("ACCOUNT_SYNC_INVALID");
    const result = AccountListSyncResponseSchema.parse(JSON.parse(text));
    if (result.userId !== request.userId || !isAccountSessionCurrent(request.userId, generation))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    return result;
  }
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
