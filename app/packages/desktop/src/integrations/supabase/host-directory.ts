import { createHash } from "node:crypto";
import {
  HostDirectoryRegistrationSchema,
  HostDirectoryChallengeSchema,
  HostDirectoryResponseSchema,
  HostDirectoryLeaseSchema,
  HostDirectoryEntriesSchema,
  HostDirectoryWithdrawSchema,
  type HostDirectoryRegistration,
  type HostDirectoryChallenge,
  type HostDirectoryResponse,
  type HostDirectoryLease,
  type HostDirectoryEntries,
} from "@getpaseo/protocol/host-directory";
import { ControlPlaneRpcError, MissingControlPlaneRpc, controlPlaneRpc } from "./rpc.js";

interface Configuration {
  projectUrl: string;
  publishableKey: string;
}
const codes = new Set([
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_ACCESS_SETUP_REQUIRED",
  "ACCOUNT_ACCESS_REQUEST_INVALID",
  "ACCOUNT_ACCESS_PROOF_INVALID",
  "ACCOUNT_ACCESS_BUSY",
  "ACCOUNT_ACCESS_UNAVAILABLE",
]);
/** Re-probe a missing control-plane RPC after thirty minutes. */
const RPC_ABSENT_MS = 30 * 60_000;
const unavailable = (): never => {
  throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
};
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
function validResponseMetadata(response: Response, url: string) {
  const declared = response.headers.get("content-length");
  return (
    !response.redirected &&
    (!response.url || response.url === url) &&
    /^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "") &&
    (declared === null || (/^(0|[1-9][0-9]{0,9})$/.test(declared) && Number(declared) <= 32768))
  );
}
async function exchange(
  config: Configuration,
  action: string,
  input: unknown,
  token: string,
  lifetime: AbortSignal,
  fetcher: typeof fetch,
): Promise<unknown> {
  if (!/^[A-Za-z0-9._-]{20,8192}$/.test(token)) throw new Error("ACCOUNT_AUTH_REQUIRED");
  const controller = new AbortController(),
    abort = () => controller.abort();
  lifetime.addEventListener("abort", abort, { once: true });
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let rejectAbort!: (error: Error) => void;
  const stopped = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => {
    void reader?.cancel().catch(() => {});
    rejectAbort(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
  };
  controller.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(abort, 15000);
  const url = config.projectUrl + "/functions/v1/amble-host-directory/" + action;
  const operation = async () => {
    try {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          apikey: config.publishableKey,
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(input),
      });
      reader = response.body?.getReader();
      if (controller.signal.aborted || !reader || !validResponseMetadata(response, url))
        return unavailable();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (controller.signal.aborted) return unavailable();
        if (done) break;
        size += value.byteLength;
        if (size > 32768) return unavailable();
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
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
    if (lifetime.aborted) return unavailable();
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
const denialCodes: Record<string, string> = {
  auth: "ACCOUNT_AUTH_REQUIRED",
  request: "ACCOUNT_ACCESS_REQUEST_INVALID",
  proof: "ACCOUNT_ACCESS_PROOF_INVALID",
  rate: "ACCOUNT_ACCESS_BUSY",
};
function rpcDenial(value: unknown) {
  const denied = (value as { denied?: unknown } | null)?.denied;
  if (denied === undefined) return;
  const code =
    typeof denied === "string" && Object.hasOwn(denialCodes, denied)
      ? denialCodes[denied]!
      : "ACCOUNT_ACCESS_UNAVAILABLE";
  throw new Error(code);
}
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
function credential(token: string) {
  if (!/^[A-Za-z0-9._-]{20,8192}$/.test(token)) throw new Error("ACCOUNT_AUTH_REQUIRED");
}
/** Main-owned authenticated calls. The renderer sees neither these tokens nor
 * the local host's encrypted key-possession response. */
export function createHostDirectoryTransport(config: Configuration, fetcher: typeof fetch = fetch) {
  validateConfig(config);
  let legacyReadUntil = 0;
  let rpcAbsentUntil = 0;
  return {
    async begin(
      input: HostDirectoryRegistration,
      token: string,
      signal: AbortSignal,
    ): Promise<HostDirectoryChallenge> {
      credential(token);
      const parsed = HostDirectoryRegistrationSchema.safeParse(input);
      if (!parsed.success) throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
      // Begin seals the challenge to the daemon's public key, so it stays on the
      // Edge service; only a service that holds the sealing key can mint it.
      const result = HostDirectoryChallengeSchema.safeParse(
        await exchange(config, "begin", parsed.data, token, signal, fetcher),
      );
      if (!result.success) return unavailable();
      return result.data;
    },
    async commit(
      input: HostDirectoryResponse,
      token: string,
      signal: AbortSignal,
    ): Promise<HostDirectoryLease> {
      credential(token);
      const parsed = HostDirectoryResponseSchema.safeParse(input);
      if (!parsed.success) throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
      if (Date.now() >= rpcAbsentUntil) {
        try {
          const raw = await controlPlaneRpc(
            config,
            "lyre_host_directory_commit",
            {
              p_challenge_id: parsed.data.challengeId,
              p_response_hash: createHash("sha256").update(parsed.data.response).digest("hex"),
            },
            token,
            signal,
            fetcher,
          );
          rpcDenial(raw);
          const result = HostDirectoryLeaseSchema.safeParse(raw);
          if (!result.success || result.data.leaseId !== input.challengeId) return unavailable();
          return result.data;
        } catch (error) {
          if (!(error instanceof MissingControlPlaneRpc)) {
            if (error instanceof ControlPlaneRpcError) rpcFailure(error);
            throw error;
          }
          rpcAbsentUntil = Date.now() + RPC_ABSENT_MS;
        }
      }
      const result = HostDirectoryLeaseSchema.safeParse(
        await exchange(config, "commit", parsed.data, token, signal, fetcher),
      );
      if (!result.success || result.data.leaseId !== input.challengeId) return unavailable();
      return result.data;
    },
    async withdraw(input: { leaseId: string }, token: string, signal: AbortSignal): Promise<void> {
      credential(token);
      const parsed = HostDirectoryWithdrawSchema.safeParse(input);
      if (!parsed.success) throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
      if (Date.now() >= rpcAbsentUntil) {
        try {
          const raw = await controlPlaneRpc(
            config,
            "lyre_host_directory_withdraw",
            { p_lease_id: parsed.data.leaseId },
            token,
            signal,
            fetcher,
          );
          rpcDenial(raw);
          if (
            !raw ||
            typeof raw !== "object" ||
            Object.keys(raw).join(",") !== "withdrawn" ||
            (raw as { withdrawn: unknown }).withdrawn !== true
          )
            return unavailable();
          return;
        } catch (error) {
          if (!(error instanceof MissingControlPlaneRpc)) {
            if (error instanceof ControlPlaneRpcError) rpcFailure(error);
            throw error;
          }
          rpcAbsentUntil = Date.now() + RPC_ABSENT_MS;
        }
      }
      const result = await exchange(config, "withdraw", parsed.data, token, signal, fetcher);
      if (
        !result ||
        typeof result !== "object" ||
        Object.keys(result).join(",") !== "withdrawn" ||
        (result as { withdrawn: unknown }).withdrawn !== true
      )
        return unavailable();
    },
    async list(token: string, signal: AbortSignal): Promise<HostDirectoryEntries> {
      credential(token);
      if (Date.now() >= legacyReadUntil) {
        try {
          const raw = await controlPlaneRpc(
            config,
            "lyre_host_directory_list",
            {},
            token,
            signal,
            fetcher,
          );
          const result = HostDirectoryEntriesSchema.safeParse(raw);
          if (!result.success) return unavailable();
          return result.data;
        } catch (error) {
          if (!(error instanceof MissingControlPlaneRpc)) {
            if (error instanceof ControlPlaneRpcError) rpcFailure(error);
            throw error;
          }
          legacyReadUntil = Date.now() + RPC_ABSENT_MS;
        }
      }
      const result = HostDirectoryEntriesSchema.safeParse(
        await exchange(config, "list", {}, token, signal, fetcher),
      );
      if (!result.success) return unavailable();
      return result.data;
    },
  };
}
export type HostDirectoryTransport = ReturnType<typeof createHostDirectoryTransport>;
