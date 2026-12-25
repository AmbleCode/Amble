import { sha256 } from "@noble/hashes/sha2.js";
import type { AccountStatus } from "@/desktop/host";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DOMAIN = "amble-account-reference:v1\0";

/** A display reference, never authentication or entitlement authority.
 * Compare only authenticated subjects from the same Amble account service.
 * The ASCII input avoids requiring TextEncoder or any native/browser API. */
export function accountReference(status: Pick<AccountStatus, "phase" | "userId">): string | null {
  if (
    status.phase !== "connected" ||
    typeof status.userId !== "string" ||
    !UUID.test(status.userId)
  )
    return null;
  const input = DOMAIN + status.userId.toLowerCase();
  const digest = sha256(Uint8Array.from(input, (character) => character.charCodeAt(0)));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `AMBLE1 ${hex.match(/.{8}/g)!.join(" ")}`;
}
