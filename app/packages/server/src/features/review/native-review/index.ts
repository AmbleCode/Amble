import { randomUUID } from "node:crypto";
import type { NativeReviewTarget } from "@getpaseo/protocol/native-review";
export { NativeReviewFindings } from "./findings.js";
export { retainNativeReview } from "./retention.js";

export interface NativeReviewBinding {
  sessionId: string;
  runtimeKey: string;
}
export class NativeReviewStartUnknown extends Error {
  constructor(readonly turnId: string) {
    super("NATIVE_REVIEW_START_UNKNOWN");
  }
}

/** Ephemeral actor/runtime bindings, never durable credentials or source authority. */
export class NativeReviewClaims {
  private readonly actors = new WeakMap<
    object,
    Map<string, { binding: object; expires: number }>
  >();
  issue(actor: object, binding: object): string {
    const claims = this.actors.get(actor) ?? new Map();
    this.actors.set(actor, claims);
    for (const [key, claim] of claims) if (claim.expires < Date.now()) claims.delete(key);
    while (claims.size >= 16) claims.delete(claims.keys().next().value!);
    const token = randomUUID();
    claims.set(token, { binding, expires: Date.now() + 5 * 60_000 });
    return token;
  }
  consume<T extends object>(actor: object, token: string): T {
    const claims = this.actors.get(actor);
    const claim = claims?.get(token);
    claims?.delete(token);
    if (!claim || claim.expires < Date.now()) throw new Error("NATIVE_REVIEW_REFRESH_REQUIRED");
    return claim.binding as T;
  }
}

interface ReviewRpc {
  request(method: string, params: unknown, timeoutMs?: number): Promise<unknown>;
}
const observations = new WeakMap<
  ReviewRpc,
  { key: string; supported: Promise<"supported" | "unsupported" | "unknown"> }
>();
/** No valid thread identifier can pass this probe. Rust deserializes ClientRequest
 * before dispatch (0.159.2 common.rs / message_processor.rs); null fails its String
 * field. Match that exact schema rejection, never an arbitrary RPC/server error.
 * One bounded observation per native transport, including failed/unknown results. */
export function inspectNativeReviewRuntime(client: ReviewRpc) {
  let observation = observations.get(client);
  if (!observation) {
    const supported = client
      .request(
        "review/start",
        {
          threadId: null,
          target: { type: "uncommittedChanges" },
        },
        2_000,
      )
      .then(
        () => "unknown" as const,
        (error: unknown) => {
          if (!error || typeof error !== "object") return "unknown" as const;
          const rpc = error as { code?: unknown; message?: unknown };
          if (rpc.code === -32601) return "unsupported" as const;
          return rpc.code === -32600 &&
            rpc.message === "Invalid request: invalid type: null, expected a string"
            ? ("supported" as const)
            : ("unknown" as const);
        },
      );
    observation = { key: randomUUID(), supported };
    observations.set(client, observation);
  }
  return observation;
}

export function nativeReviewParams(binding: NativeReviewBinding, target: NativeReviewTarget) {
  return { threadId: binding.sessionId, delivery: "inline", target };
}
export { handleNativeReviewRequest, type NativeReviewSessionContext } from "./session-handler.js";
