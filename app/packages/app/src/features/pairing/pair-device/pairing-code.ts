import { OWNER_V1_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { z } from "zod";
import {
  OwnerInvitationSchema,
  RemoteOfferSchema,
  ReceivedPermissionsSchema,
  type OwnerInvitation,
} from "@getpaseo/protocol/remote-access";

export function normalizePairingCode(value: string): string {
  const code = value.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(code)) throw new Error("PAIRING_CODE_INVALID");
  return code;
}

const OfferResponseSchema = z
  .object({ offer: RemoteOfferSchema, permissions: ReceivedPermissionsSchema })
  .strict();

type PairingFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function fetchOwnerInvitationForCode(
  baseUrl: string,
  rawCode: string,
  fetcher: PairingFetch = fetch,
): Promise<OwnerInvitation> {
  const code = normalizePairingCode(rawCode);
  let endpoint: URL;
  try {
    const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(baseUrl) ? baseUrl : `http://${baseUrl}`;
    endpoint = new URL("/api/remote-access/offer", candidate);
  } catch {
    throw new Error("PAIRING_HOST_INVALID");
  }
  if (endpoint.protocol !== "http:" && endpoint.protocol !== "https:") {
    throw new Error("PAIRING_HOST_INVALID");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetcher(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("PAIRING_HOST_UNAVAILABLE");
    const body = await response.text();
    if (body.length > 64 * 1024) throw new Error("PAIRING_HOST_UNAVAILABLE");
    const parsed = OfferResponseSchema.parse(JSON.parse(body));
    return OwnerInvitationSchema.parse({
      kind: OWNER_V1_EMIT,
      code,
      offer: parsed.offer,
      permissions: parsed.permissions,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("PAIRING_")) throw error;
    throw new Error("PAIRING_HOST_UNAVAILABLE", { cause: error });
  } finally {
    clearTimeout(timeout);
  }
}
