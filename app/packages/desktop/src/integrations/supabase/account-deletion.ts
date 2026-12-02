import {
  AccountDeletionResultSchema,
  type AccountDeletionRequest,
  type AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";
import { createSupabaseAuthClient } from "./auth-client.js";

const failures = new Set([
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_DELETION_SETUP_REQUIRED",
  "ACCOUNT_DELETION_REQUEST_INVALID",
  "ACCOUNT_DELETION_ALREADY_REQUESTED",
  "ACCOUNT_DELETION_RECEIPT_INVALID",
  "ACCOUNT_DELETION_BUSY",
  "ACCOUNT_DELETION_RETRY_REQUIRED",
]);
/** Main-only fixed-origin service adapter. No arbitrary URL, user ID or admin key. */
export function createAccountDeletionTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  createSupabaseAuthClient(config); // Reuse the established hosted-project/public-key validation.
  return async (
    input: AccountDeletionRequest,
    credentials: { accessToken?: string; receipt?: string },
    lifetime: AbortSignal,
  ): Promise<AccountDeletionResult> => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    lifetime.addEventListener("abort", abort, { once: true });
    if (lifetime.aborted) abort();
    const timer = setTimeout(abort, 15000);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const path = input.action === "status" ? "/receipt" : "";
    try {
      const response = await fetcher(
        `${config.projectUrl}/functions/v1/amble-account-deletion${path}`,
        {
          method: "POST",
          redirect: "error",
          signal: controller.signal,
          headers: {
            apikey: config.publishableKey,
            "Content-Type": "application/json",
            ...(input.action === "status"
              ? {
                  "x-amble-deletion-receipt": credentials.receipt ?? "",
                  // COMPAT(lyreWireNames): a pre-rename backend reads the old spelling; remove after 2027-05-16.
                  "x-lyre-deletion-receipt": credentials.receipt ?? "",
                }
              : { Authorization: `Bearer ${credentials.accessToken ?? ""}` }),
          },
          body: JSON.stringify(
            input.action === "status"
              ? {}
              : { ...input, ...(credentials.receipt ? { receipt: credentials.receipt } : {}) },
          ),
        },
      );
      reader = response.body?.getReader();
      if (!reader) throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
      const result = await readResponseBody(reader);
      return validateResponse(result, response.ok, input);
    } catch (error) {
      requestFailure(error);
    } finally {
      clearTimeout(timer);
      lifetime.removeEventListener("abort", abort);
      controller.abort();
      void reader?.cancel().catch(() => {});
    }
  };
}

async function readResponseBody(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function requestFailure(error: unknown): never {
  if (error instanceof Error && failures.has(error.message)) throw error;
  throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
}

function validateResponse(
  result: unknown,
  ok: boolean,
  input: AccountDeletionRequest,
): AccountDeletionResult {
  if (!ok) {
    const code = (result as { code?: unknown })?.code;
    throw new Error(
      typeof code === "string" && failures.has(code) ? code : "ACCOUNT_DELETION_RETRY_REQUIRED",
    );
  }
  const parsed = AccountDeletionResultSchema.safeParse(result);
  if (
    !parsed.success ||
    parsed.data.phase === "none" ||
    (input.action === "prepare" ? parsed.data.phase !== "review" : parsed.data.phase === "review")
  )
    throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
  return parsed.data;
}
