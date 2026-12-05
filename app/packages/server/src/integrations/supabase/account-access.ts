import { z } from "zod";
import {
  AccountHostBindingContextSchema,
  AccountHostProofVerifiedSchema,
  type AccountHostBindingContext,
  type AccountHostProofVerified,
} from "@getpaseo/protocol/account-access";

const codes = new Set([
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_ACCESS_SETUP_REQUIRED",
  "ACCOUNT_ACCESS_REQUEST_INVALID",
  "ACCOUNT_ACCESS_PROOF_INVALID",
  "ACCOUNT_ACCESS_BUSY",
  "ACCOUNT_ACCESS_UNAVAILABLE",
]);
interface Configuration {
  projectUrl: string;
  publishableKey: string;
}
function unavailable(): never {
  throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
}
function validateResponse(response: Response, url: string) {
  if (
    response.redirected ||
    (response.url && response.url !== url) ||
    !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
  )
    unavailable();
  const declared = response.headers.get("content-length");
  if (declared !== null && (!/^(0|[1-9][0-9]{0,9})$/.test(declared) || Number(declared) > 8192))
    unavailable();
}
function validateConfig(config: Configuration) {
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(config.publishableKey);
  if (config.publishableKey.startsWith("eyJ") && config.publishableKey.length <= 8192) {
    try {
      const parts = config.publishableKey.split(".");
      publicKey =
        parts.length === 3 &&
        JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")).role === "anon";
    } catch {
      publicKey = false;
    }
  }
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.projectUrl) || !publicKey)
    throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
}
async function exchange(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  lifetime: AbortSignal,
  fetcher: typeof fetch,
): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  lifetime.addEventListener("abort", abort, { once: true });
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let rejectAbort!: (reason: Error) => void;
  const stopped = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => {
    void reader?.cancel().catch(() => {});
    rejectAbort(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
  };
  controller.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(abort, 15000);
  const operation = async () => {
    try {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      reader = response.body?.getReader();
      if (controller.signal.aborted || !reader) unavailable();
      validateResponse(response, url);
      const chunks: Uint8Array[] = [];
      let length = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (controller.signal.aborted) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
        if (done) break;
        length += value.byteLength;
        if (length > 8192) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
        chunks.push(value);
      }
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!response.ok) {
        // PostgREST reports the raised fixed code in `message`; this file's own
        // service reports it in `code`. Never surface an unmapped provider string.
        const code =
          (typeof value?.code === "string" && codes.has(value.code) && value.code) ||
          (typeof value?.message === "string" && codes.has(value.message) && value.message) ||
          "ACCOUNT_ACCESS_UNAVAILABLE";
        throw new Error(code);
      }
      return value;
    } finally {
      void reader?.cancel().catch(() => {});
    }
  };
  try {
    if (lifetime.aborted) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    return await Promise.race([operation(), stopped]);
  } catch (error) {
    if (error instanceof Error && codes.has(error.message)) throw error;
    return unavailable();
  } finally {
    clearTimeout(timer);
    lifetime.removeEventListener("abort", abort);
    controller.signal.removeEventListener("abort", onAbort);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}

/** Trusted host public configuration. The daemon never receives account credentials. */
export function createAccountHostProofVerifier(
  config: Configuration,
  fetcher: typeof fetch = fetch,
) {
  validateConfig(config);
  return async (
    input: AccountHostBindingContext,
    proof: string,
    signal: AbortSignal,
  ): Promise<AccountHostProofVerified> => {
    const context = AccountHostBindingContextSchema.safeParse(input);
    if (!context.success || !/^[a-f0-9]{64}$/.test(proof))
      throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
    const raw = await exchange(
      config.projectUrl + "/functions/v1/amble-account-access/consume",
      {
        apikey: config.publishableKey,
        "x-amble-account-proof": proof,
        "x-lyre-account-proof": proof,
      },
      context.data,
      signal,
      fetcher,
    );
    const result = AccountHostProofVerifiedSchema.safeParse(raw);
    if (
      !result.success ||
      Object.keys(context.data).some(
        (key) =>
          result.data[key as keyof AccountHostBindingContext] !==
          context.data[key as keyof AccountHostBindingContext],
      )
    )
      throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    return result.data;
  };
}

const AccountSessionSchema = z
  .object({ userId: z.string().uuid(), sessionId: z.string().uuid() })
  .strict();

/**
 * Resolve a live account session from a client-presented bearer. The account
 * service owns JWT validation; this only forwards the bounded token to the fixed
 * project and returns the validated identity. The token is never logged or stored.
 */
export function createAccountSessionVerifier(config: Configuration, fetcher: typeof fetch = fetch) {
  validateConfig(config);
  return async (
    accessToken: string,
    signal: AbortSignal,
  ): Promise<{ userId: string; sessionId: string }> => {
    if (!/^[A-Za-z0-9._-]{20,8192}$/.test(accessToken)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const raw = await exchange(
      config.projectUrl + "/rest/v1/rpc/lyre_account_access_context",
      { apikey: config.publishableKey, Authorization: "Bearer " + accessToken },
      {},
      signal,
      fetcher,
    );
    const result = AccountSessionSchema.safeParse(raw);
    if (!result.success) throw new Error("ACCOUNT_AUTH_REQUIRED");
    return result.data;
  };
}
