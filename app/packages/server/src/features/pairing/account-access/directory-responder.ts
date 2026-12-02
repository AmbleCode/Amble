import { createHash } from "node:crypto";
import {
  HostDirectoryChallengeSchema,
  HostDirectoryLocalContextSchema,
  HostDirectoryOfferSchema,
  HostDirectorySealedPayloadSchema,
  type HostDirectoryLocalContext,
  type HostDirectoryOffer,
  type HostDirectoryResponse,
} from "@getpaseo/protocol/host-directory";
import type { AccountHostBinding, VerifiedLocalHostBinding } from "./runtime.js";
import { ACCOUNT_ACCESS_LEASE_MS } from "./lease.js";

interface Dependencies {
  binding: Pick<AccountHostBinding, "currentBinding">;
  offer(): HostDirectoryOffer;
  /** Bootstrap retains the private daemon key and clears the derived shared key. */
  openBox(ephemeralPublicKeyB64: string, sealedBytes: Uint8Array): Uint8Array | Promise<Uint8Array>;
  now?: () => number;
}
const denied = (): never => {
  throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
};
const digestOffer = (offer: HostDirectoryOffer) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        offer.serverId,
        offer.daemonPublicKeyB64,
        offer.relayEndpoint,
        offer.relayUseTls,
      ]),
    )
    .digest("hex");

/** A constrained local directory responder, never a generic decrypt operation or
 * remote enrollment authority. Only current host-owned metadata may be proved. */
export function createHostDirectoryResponder(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  let closed = false;
  let busy = false;
  let activeSignal: AbortSignal | undefined;
  let pending: AbortController | undefined;
  const used = new Set<string>();
  const retire = () => {
    activeSignal?.removeEventListener("abort", retire);
    activeSignal = undefined;
    pending?.abort();
    used.clear();
  };
  function current(): VerifiedLocalHostBinding {
    const value = deps.binding.currentBinding();
    if (closed || !value || value.signal.aborted || Date.parse(value.expiresAt) <= now())
      return denied();
    if (activeSignal !== value.signal) {
      retire();
      activeSignal = value.signal;
      activeSignal.addEventListener("abort", retire, { once: true });
    }
    return value;
  }
  function metadata(value: VerifiedLocalHostBinding): HostDirectoryLocalContext {
    const parsed = HostDirectoryOfferSchema.safeParse(deps.offer());
    if (!parsed.success) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    const result = HostDirectoryLocalContextSchema.safeParse({
      context: value.context,
      bindingProofHash: value.bindingProofHash,
      offer: parsed.data,
      expiresAt: value.expiresAt,
      proofExpiresAt: value.proofExpiresAt,
    });
    if (!result.success) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    return result.data;
  }
  function context(): HostDirectoryLocalContext {
    return metadata(current());
  }
  async function respond(raw: unknown, lifetime?: AbortSignal): Promise<HostDirectoryResponse> {
    if (busy) throw new Error("ACCOUNT_ACCESS_BUSY");
    const value = current(),
      data = metadata(value);
    const parsed = HostDirectoryChallengeSchema.safeParse(raw);
    if (!parsed.success || lifetime?.aborted || value.signal.aborted) return denied();
    const packet = parsed.data;
    const expiry = Date.parse(packet.expiresAt);
    if (
      expiry <= now() ||
      expiry > Date.parse(value.proofExpiresAt) ||
      expiry > now() + ACCOUNT_ACCESS_LEASE_MS ||
      used.has(packet.challengeId)
    )
      return denied();
    if (used.size >= 64) throw new Error("ACCOUNT_ACCESS_BUSY");
    used.add(packet.challengeId);
    const controller = new AbortController();
    pending = controller;
    const abort = () => controller.abort();
    lifetime?.addEventListener("abort", abort, { once: true });
    let rejectAbort!: (error: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const onAbort = () => rejectAbort(new Error("ACCOUNT_ACCESS_PROOF_INVALID"));
    controller.signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(
      abort,
      Math.max(1, Math.min(15000, expiry - now(), Date.parse(value.expiresAt) - now())),
    );
    timer.unref?.();
    busy = true;
    const operation = async () => {
      let bytes: Uint8Array | undefined;
      try {
        if (controller.signal.aborted) return denied();
        bytes = await deps.openBox(
          packet.ephemeralPublicKeyB64,
          new Uint8Array(Buffer.from(packet.sealedB64, "base64")),
        );
        if (controller.signal.aborted || bytes.byteLength > 3072) return denied();
        const payload = HostDirectorySealedPayloadSchema.safeParse(
          JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
        );
        const latest = current();
        if (
          !payload.success ||
          latest.signal !== value.signal ||
          latest.bindingProofHash !== value.bindingProofHash ||
          payload.data.userId !== value.userId ||
          payload.data.sessionId !== value.sessionId ||
          payload.data.bindingProofHash !== value.bindingProofHash ||
          payload.data.challengeId !== packet.challengeId ||
          payload.data.expiresAt !== packet.expiresAt ||
          Object.keys(value.context).some(
            (key) =>
              payload.data.context[key as keyof typeof value.context] !==
              value.context[key as keyof typeof value.context],
          ) ||
          payload.data.offerDigest !== digestOffer(data.offer) ||
          digestOffer(metadata(latest).offer) !== payload.data.offerDigest ||
          expiry <= now()
        )
          return denied();
        return { challengeId: packet.challengeId, response: payload.data.response };
      } finally {
        bytes?.fill(0);
      }
    };
    try {
      return await Promise.race([operation(), stopped]);
    } catch {
      return denied();
    } finally {
      clearTimeout(timer);
      lifetime?.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", onAbort);
      controller.abort();
      if (pending === controller) pending = undefined;
      busy = false;
    }
  }
  function close() {
    closed = true;
    retire();
  }
  return { context, respond, close };
}
export type HostDirectoryResponder = ReturnType<typeof createHostDirectoryResponder>;
