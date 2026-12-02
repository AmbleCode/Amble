import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  ManagedVoiceLeaseSchema,
  isManagedVoiceUsageCurrent,
} from "@getpaseo/protocol/managed-voice";
import { ControlPlaneRpcError, MissingControlPlaneRpc, controlPlaneRpc } from "./rpc.js";

/** Re-probe a missing control-plane RPC after thirty minutes. */
const RPC_ABSENT_MS = 30 * 60_000;
const denialCodes: Record<string, string> = {
  auth: "VOICE_AUTH_REQUIRED",
  host: "VOICE_HOST_REQUIRED",
  request: "VOICE_REQUEST_INVALID",
  quota: "VOICE_QUOTA_EXHAUSTED",
  rate: "VOICE_BUSY",
  replay: "VOICE_REQUEST_REPLAYED",
  unavailable: "VOICE_UNAVAILABLE",
  verification: "VOICE_VERIFICATION_REQUIRED",
};

/** Main-only transport. The renderer never supplies the URL, host identity or Auth token. */
export function createManagedVoiceTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(config.publishableKey);
  if (config.publishableKey.startsWith("eyJ") && config.publishableKey.length <= 8192) {
    try {
      publicKey =
        JSON.parse(Buffer.from(config.publishableKey.split(".")[1]!, "base64url").toString())
          .role === "anon";
    } catch {
      publicKey = false;
    }
  }
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.projectUrl) || !publicKey)
    throw new Error("VOICE_SETUP_REQUIRED");
  let rpcAbsentUntil = 0;
  const invalidToken = (token: string) =>
    !/^[A-Za-z0-9._-]{20,8192}$/.test(token) || token.startsWith("lv1_");
  function denial(value: unknown): never | void {
    const denied = (value as { denied?: unknown } | null)?.denied;
    if (denied === undefined) return;
    throw new Error(
      typeof denied === "string" && Object.hasOwn(denialCodes, denied)
        ? denialCodes[denied]!
        : "VOICE_UNAVAILABLE",
    );
  }
  function rpcFailure(error: unknown): never {
    if (error instanceof ControlPlaneRpcError) {
      if (
        error.status === 401 ||
        error.status === 403 ||
        ["ACCOUNT_AUTH_REQUIRED", "ACCOUNT_SUSPENDED", "VOICE_AUTH_REQUIRED"].includes(
          error.message,
        )
      )
        throw new Error("VOICE_AUTH_REQUIRED");
      if (error.status === 404 || error.message === "PGRST202")
        throw new Error("VOICE_SETUP_REQUIRED");
      if (error.status === 429) throw new Error("VOICE_QUOTA_EXHAUSTED");
    }
    throw new Error("VOICE_UNAVAILABLE");
  }
  async function request(
    route: "lease" | "revoke",
    body: unknown,
    token: string,
    lifetime: AbortSignal,
  ) {
    if (invalidToken(token)) throw new Error("VOICE_AUTH_REQUIRED");
    const controller = new AbortController();
    const abort = () => controller.abort();
    lifetime.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 15_000);
    timer.unref?.();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let rejectAbort!: (error: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const cancelled = () => {
      void reader?.cancel().catch(() => {});
      rejectAbort(new Error("VOICE_UNAVAILABLE"));
    };
    controller.signal.addEventListener("abort", cancelled, { once: true });
    const url = `${config.projectUrl}/functions/v1/amble-voice/${route}`;
    const work = async () => {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      reader = response.body?.getReader();
      if (
        controller.signal.aborted ||
        !reader ||
        response.redirected ||
        (response.url && response.url !== url) ||
        !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
      )
        throw new Error("VOICE_UNAVAILABLE");
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (controller.signal.aborted) throw new Error("VOICE_UNAVAILABLE");
        if (done) break;
        size += value.byteLength;
        if (size > 8192) throw new Error("VOICE_UNAVAILABLE");
        chunks.push(value);
      }
      const raw: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!response.ok) throw new Error("VOICE_UNAVAILABLE");
      return raw;
    };
    try {
      if (lifetime.aborted) throw new Error("VOICE_UNAVAILABLE");
      return await Promise.race([work(), stopped]);
    } catch {
      throw new Error("VOICE_UNAVAILABLE");
    } finally {
      clearTimeout(timer);
      lifetime.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", cancelled);
      controller.abort();
      void reader?.cancel().catch(() => {});
    }
  }
  /** The SQL issuer owns host/session/tier/quota checks; Main only mints the
   * opaque credential and its hash, exactly what the Edge service did before. */
  async function issueOverRpc(hostId: string, accessToken: string, signal: AbortSignal) {
    const token = "lv1_" + randomBytes(32).toString("hex");
    const leaseId = randomUUID();
    const raw = await controlPlaneRpc(
      config,
      "lyre_voice_issue",
      {
        p_host_id: hostId,
        p_lease_id: leaseId,
        p_token_hash: createHash("sha256").update(token).digest("hex"),
      },
      accessToken,
      signal,
      fetcher,
      8192,
    );
    denial(raw);
    if (!raw || typeof raw !== "object") throw new Error("VOICE_UNAVAILABLE");
    const state = raw as Record<string, unknown>;
    return ManagedVoiceLeaseSchema.parse({
      tier: state.tier,
      remainingMs: state.remainingMs,
      resetAt: state.resetAt,
      expiresAt: state.expiresAt,
      maxAudioMs: state.maxAudioMs,
      allowed: state.tier === "pro" || Number(state.remainingMs) > 0,
      leaseId,
      hostId,
      token,
    });
  }
  async function revokeOverRpc(leaseId: string, accessToken: string, signal: AbortSignal) {
    const raw = await controlPlaneRpc(
      config,
      "lyre_voice_revoke",
      { p_lease_id: leaseId },
      accessToken,
      signal,
      fetcher,
      8192,
    );
    denial(raw);
    if (!raw || typeof raw !== "object" || (raw as { revoked?: unknown }).revoked !== true)
      throw new Error("VOICE_UNAVAILABLE");
  }
  return {
    async issue(hostId: string, accessToken: string, signal: AbortSignal) {
      if (invalidToken(accessToken)) throw new Error("VOICE_AUTH_REQUIRED");
      if (Date.now() >= rpcAbsentUntil) {
        try {
          const lease = await issueOverRpc(hostId, accessToken, signal);
          if (lease.hostId !== hostId || !isManagedVoiceUsageCurrent(lease))
            throw new Error("VOICE_UNAVAILABLE");
          return lease;
        } catch (error) {
          if (!(error instanceof MissingControlPlaneRpc)) {
            if (error instanceof ControlPlaneRpcError) rpcFailure(error);
            throw error;
          }
          rpcAbsentUntil = Date.now() + RPC_ABSENT_MS;
        }
      }
      const lease = ManagedVoiceLeaseSchema.parse(
        await request("lease", { hostId }, accessToken, signal),
      );
      if (lease.hostId !== hostId || !isManagedVoiceUsageCurrent(lease))
        throw new Error("VOICE_UNAVAILABLE");
      return lease;
    },
    async revoke(leaseId: string, accessToken: string, signal: AbortSignal) {
      if (invalidToken(accessToken)) throw new Error("VOICE_AUTH_REQUIRED");
      if (Date.now() >= rpcAbsentUntil) {
        try {
          await revokeOverRpc(leaseId, accessToken, signal);
          return;
        } catch (error) {
          if (!(error instanceof MissingControlPlaneRpc)) {
            if (error instanceof ControlPlaneRpcError) rpcFailure(error);
            throw error;
          }
          rpcAbsentUntil = Date.now() + RPC_ABSENT_MS;
        }
      }
      await request("revoke", { leaseId }, accessToken, signal);
    },
  };
}
