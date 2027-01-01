import { OWNER_LAN_ENROLLMENT_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { z } from "zod";
import { startNearbyClient } from "@getpaseo/relay/nearby-pairing";
import { OwnerLanOfferSchema, type OwnerLanInvitationSchema } from "@getpaseo/protocol/owner-lan";
import {
  OWNER_NEARBY_START,
  OWNER_NEARBY_REQUEST,
  OWNER_NEARBY_FINISH,
  OwnerNearbyChallengeSchema,
  OwnerNearbyResultSchema,
  OwnerNearbyClientInfoSchema,
  type OwnerNearbyClientInfo,
  ownerNearbyContext,
} from "@getpaseo/protocol/owner-nearby";

const BaseInput = z.object({ baseUrl: z.string().max(200) }).strict();
const Input = BaseInput.extend({ code: z.string().regex(/^\d{6}$/) });
const RequestInput = BaseInput.extend({ client: OwnerNearbyClientInfoSchema.optional() });

/** Display metadata only; it is never identity or enrollment authority. */
export function describeNearbyClient(name: string, platform: string): OwnerNearbyClientInfo {
  return OwnerNearbyClientInfoSchema.parse({
    name:
      name
        .replace(/[^\p{L}\p{N} ._'’()-]/gu, " ")
        .trim()
        .slice(0, 64) || "Amble device",
    platform: ["ios", "android", "macos", "windows", "linux"].includes(platform)
      ? platform
      : "unknown",
  });
}
export async function verifyNearbyOwner(
  raw: unknown,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<z.infer<typeof OwnerLanInvitationSchema>> {
  const { baseUrl, code } = Input.parse(raw);
  return withNearbyHttp(baseUrl, signal, request, async (post, endpoint, current) => {
    const received = await post(OWNER_NEARBY_START, {});
    const challenge = OwnerNearbyChallengeSchema.parse(received);
    // The computer bound the proof to the list it sent, including names this app does not know.
    const sent = (received as { permissions: string[] }).permissions;
    if (
      challenge.offer.endpoint.address !== endpoint.address ||
      challenge.offer.endpoint.port !== endpoint.port
    )
      throw new Error("OWNER_INVITATION_DENIED");
    const client = await startNearbyClient(
      ownerNearbyContext(challenge.offer, sent, challenge.kind),
      code,
      challenge.salt,
      challenge.B,
    );
    current();
    const result = OwnerNearbyResultSchema.parse(
      await post(OWNER_NEARBY_FINISH, {
        session: challenge.session,
        A: client.A,
        M1: client.M1,
      }),
    );
    await client.verify(result.M2);
    current();
    // The SRP proof authenticates the exact pin and permission set. Only now may
    // the caller send this code through the existing pinned encrypted enrollment.
    return {
      kind: OWNER_LAN_ENROLLMENT_EMIT,
      offer: challenge.offer,
      code,
      permissions: challenge.permissions,
    };
  });
}

/** A bounded public notification, never a code, invitation or enrollment. */
export async function requestNearbyOwner(
  raw: unknown,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<void> {
  const { baseUrl, client } = RequestInput.parse(raw);
  return withNearbyHttp(baseUrl, signal, request, async (post) => {
    z.object({ requested: z.literal(true) })
      .strict()
      .parse(
        await post(
          OWNER_NEARBY_REQUEST,
          {},
          client
            ? {
                "X-Amble-Client-Name": encodeURIComponent(client.name),
                "X-Amble-Client-Platform": client.platform,
                // COMPAT(lyreWireNames): a pre-rename host reads the old spellings; remove after 2027-05-16.
                "X-Lyre-Client-Name": encodeURIComponent(client.name),
                "X-Lyre-Client-Platform": client.platform,
              }
            : undefined,
        ),
      );
  });
}

async function withNearbyHttp<T>(
  baseUrl: string,
  signal: AbortSignal | undefined,
  request: typeof fetch,
  operation: (
    post: (path: string, body: unknown, headers?: Record<string, string>) => Promise<unknown>,
    endpoint: z.infer<typeof OwnerLanOfferSchema>["endpoint"],
    current: () => void,
  ) => Promise<T>,
): Promise<T> {
  const url = new URL(baseUrl);
  if (
    url.protocol !== "http:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("OWNER_INVITATION_DENIED");
  const endpoint = OwnerLanOfferSchema.shape.endpoint.parse({
    address: url.hostname,
    port: Number(url.port || 80),
  });
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(abort, 20_000);
  const current = () => {
    if (controller.signal.aborted) throw new Error("OWNER_INVITATION_DENIED");
  };
  const post = async (path: string, body: unknown, headers?: Record<string, string>) => {
    current();
    const response = await request(new URL(path, url).toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    if (response.status === 404) throw new Error("OWNER_REPAIR_REQUIRED");
    if (response.status !== 200 || response.redirected)
      throw new Error(await nearbyDenialCode(response));
    const text = await boundedText(response);
    current();
    return JSON.parse(text) as unknown;
  };
  try {
    return await operation(post, endpoint, current);
  } finally {
    controller.abort();
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
async function boundedText(response: Response, limit = 4096): Promise<string> {
  if (Number(response.headers.get("content-length") ?? 0) > limit)
    throw new Error("OWNER_INVITATION_DENIED");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > limit) throw new Error("OWNER_INVITATION_DENIED");
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) throw new Error("OWNER_INVITATION_DENIED");
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } finally {
    await reader.cancel();
  }
}

/**
 * Denials carry a bounded verdict. Preserve a host-issued `OWNER_*` code so a
 * rate limit or type mismatch is not reported as a bad code, and fall back to the
 * generic denial for anything malformed, oversized or unrecognised.
 */
async function nearbyDenialCode(response: Response): Promise<string> {
  try {
    const text = await boundedText(response, 256);
    const parsed = JSON.parse(text) as { code?: unknown };
    return typeof parsed?.code === "string" && /^OWNER_[A-Z0-9_]{2,63}$/.test(parsed.code)
      ? parsed.code
      : "OWNER_INVITATION_DENIED";
  } catch {
    return "OWNER_INVITATION_DENIED";
  }
}

function directRequestBase(raw: unknown): string {
  try {
    const { baseUrl } = BaseInput.parse(raw);
    const url = new URL(baseUrl);
    if (
      url.protocol !== "http:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    )
      throw new Error("Invalid owner LAN endpoint");
    OwnerLanOfferSchema.shape.endpoint.parse({
      address: url.hostname,
      port: Number(url.port || 80),
    });
    return baseUrl;
  } catch {
    throw new DirectPairingRequestFailure("endpoint");
  }
}

/** Safe failure stage for Main diagnostics. Never include a URL, response body or code. */
export class DirectPairingRequestFailure extends Error {
  constructor(
    readonly stage: "endpoint" | "transport" | "timeout" | "http_status" | "acknowledgement",
    readonly status?: number,
    cause?: unknown,
  ) {
    super("PAIRING_REQUEST_FAILED", { cause });
  }
}

/** Requests a host-only prompt; this response carries no invitation or device authority. */
export async function requestDirectOwner(
  raw: unknown,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<void> {
  const baseUrl = directRequestBase(raw);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timeout = setTimeout(abort, 10_000);
  let stage: DirectPairingRequestFailure["stage"] = "transport";
  try {
    if (controller.signal.aborted) throw new Error("PAIRING_REQUEST_CANCELLED");
    const response = await request(new URL("/api/direct-pairing/request", baseUrl).toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: controller.signal,
      redirect: "error",
    });
    stage = "http_status";
    if (response.status === 429) throw new Error("OWNER_PAIRING_RATE_LIMITED");
    if (response.status !== 202)
      throw new DirectPairingRequestFailure("http_status", response.status);
    stage = "acknowledgement";
    const body = await boundedText(response, 256);
    if (controller.signal.aborted) throw new Error("PAIRING_REQUEST_CANCELLED");
    z.object({ requested: z.literal(true) })
      .strict()
      .parse(JSON.parse(body));
  } catch (error) {
    if (signal?.aborted) throw new Error("PAIRING_REQUEST_CANCELLED", { cause: error });
    if (error instanceof Error && error.message === "OWNER_PAIRING_RATE_LIMITED") throw error;
    if (error instanceof DirectPairingRequestFailure) throw error;
    throw new DirectPairingRequestFailure(
      controller.signal.aborted ? "timeout" : stage,
      undefined,
      error,
    );
  } finally {
    controller.abort();
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
