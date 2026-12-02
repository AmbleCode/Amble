import { createHash, randomBytes } from "node:crypto";
import {
  AccountHostBindingContextSchema,
  AccountHostProofIssuedSchema,
  type AccountHostBindingContext,
  type AccountHostProofIssued,
} from "@getpaseo/protocol/account-access";
import { ControlPlaneRpcError, MissingControlPlaneRpc, controlPlaneRpc } from "./rpc.js";

const codes = new Set([
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_ACCESS_SETUP_REQUIRED",
  "ACCOUNT_ACCESS_REQUEST_INVALID",
  "ACCOUNT_ACCESS_PROOF_INVALID",
  "ACCOUNT_ACCESS_BUSY",
  "ACCOUNT_ACCESS_UNAVAILABLE",
]);
/** A missing RPC is re-probed after thirty minutes, like the existing read path. */
const RPC_ABSENT_MS = 30 * 60_000;
/** Proof issue is a ten-minute capability plus the shared clock lead (ADR 0142). */
const PROOF_MAX_AHEAD_MS = 600_000 + 120_000;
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
  context: AccountHostBindingContext,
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
        body: JSON.stringify(context),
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
      if (!response.ok)
        throw new Error(codes.has(value?.code) ? value.code : "ACCOUNT_ACCESS_UNAVAILABLE");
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

/**
 * The database already owns proof issue: it applies the per-minute quota, the
 * live-proof cap, the live session check and the ten-minute bound. The Edge
 * service only generated the random receipt and hashed it. Generating that
 * receipt in Main and calling the authenticated RPC removes the Edge
 * invocation without changing who can issue or consume a proof.
 */
function rpcFailure(error: unknown): never {
  if (error instanceof ControlPlaneRpcError) {
    if (error.code === "PGRST301" || error.code === "PGRST302")
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (error.code !== null) {
      if (codes.has(error.code)) throw new Error(error.code);
      return unavailable();
    }
    if (error.status === 401) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (error.status === 429) throw new Error("ACCOUNT_ACCESS_BUSY");
  }
  return unavailable();
}

/** Main-only fixed-service issuer. Tokens are never part of local host IPC. */
export function createAccountHostProofIssuer(config: Configuration, fetcher: typeof fetch = fetch) {
  validateConfig(config);
  let rpcAbsentUntil = 0;
  async function issueOverRpc(
    context: AccountHostBindingContext,
    accessToken: string,
    signal: AbortSignal,
  ): Promise<AccountHostProofIssued> {
    const proof = randomBytes(32).toString("hex");
    const proofHash = createHash("sha256").update(proof).digest("hex");
    const raw = await controlPlaneRpc(
      config,
      "lyre_account_access_issue",
      { p_context: context, p_proof_hash: proofHash },
      accessToken,
      signal,
      fetcher,
      8192,
    );
    const denied = (raw as { denied?: unknown } | null)?.denied;
    if (denied !== undefined) {
      const mapped: Record<string, string> = {
        auth: "ACCOUNT_AUTH_REQUIRED",
        request: "ACCOUNT_ACCESS_REQUEST_INVALID",
        proof: "ACCOUNT_ACCESS_PROOF_INVALID",
        rate: "ACCOUNT_ACCESS_BUSY",
      };
      const code =
        typeof denied === "string" && Object.hasOwn(mapped, denied)
          ? mapped[denied]!
          : "ACCOUNT_ACCESS_UNAVAILABLE";
      throw new Error(code);
    }
    if (!raw || Object.keys(raw as object).join(",") !== "expiresAt")
      throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    const result = AccountHostProofIssuedSchema.safeParse({
      proof,
      expiresAt: (raw as { expiresAt?: unknown }).expiresAt,
    });
    if (!result.success) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    const expiry = Date.parse(result.data.expiresAt);
    if (!(expiry > Date.now()) || expiry > Date.now() + PROOF_MAX_AHEAD_MS)
      throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
    return result.data;
  }
  return async (
    input: AccountHostBindingContext,
    accessToken: string,
    signal: AbortSignal,
  ): Promise<AccountHostProofIssued> => {
    const context = AccountHostBindingContextSchema.safeParse(input);
    if (!context.success || !/^[A-Za-z0-9._-]{20,8192}$/.test(accessToken))
      throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
    if (Date.now() >= rpcAbsentUntil) {
      try {
        return await issueOverRpc(context.data, accessToken, signal);
      } catch (error) {
        if (!(error instanceof MissingControlPlaneRpc)) {
          if (error instanceof ControlPlaneRpcError) rpcFailure(error);
          throw error;
        }
        // COMPAT(controlPlaneRpc): the RPC shipped with account-access.sql; drop
        // this Edge fallback after the supported-service floor includes it.
        rpcAbsentUntil = Date.now() + RPC_ABSENT_MS;
      }
    }
    const raw = await exchange(
      config.projectUrl + "/functions/v1/amble-account-access/issue",
      { apikey: config.publishableKey, Authorization: "Bearer " + accessToken },
      context.data,
      signal,
      fetcher,
    );
    const result = AccountHostProofIssuedSchema.safeParse(raw);
    if (!result.success) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    return result.data;
  };
}
