import { i18n } from "@/i18n/i18next";
import { describeConnectionFailure } from "@/utils/connection-failure";

const DIFFERENT_VERSION =
  "This pairing code is from a different version of Amble. Update Amble on this device and on the computer, then try again.";
const UNREACHABLE =
  "Could not reach the computer. Check that Amble is running on it. On the same Wi-Fi, try Nearby.";

/** Schema errors serialize as JSON, which is never something to put in front of a person. */
function isSchemaFailure(error: unknown, text: string): boolean {
  return (error instanceof Error && error.name === "ZodError") || /^\s*[[{]/.test(text);
}

/** What to show when pairing fails: a plain sentence for bounded codes and schema errors. */
export function pairingErrorMessage(error: unknown, fallback: string): string {
  const text = error instanceof Error ? error.message : String(error);
  if (isSchemaFailure(error, text)) return DIFFERENT_VERSION;
  if (!/^[A-Z][A-Z0-9_]{2,63}$/.test(text)) return text || fallback;
  if (text === "PREVIEW_TRANSPORT_DISCONNECTED" || text === "PREVIEW_DISCONNECTED")
    return UNREACHABLE;
  if (text === "RELAY_PLAN_REQUIRED") return i18n.t("deviceList.connect.relayNeedsPremium");
  return describeConnectionFailure(text)?.message ?? fallback;
}

/**
 * A failed Nearby request. Only a request that never got an answer is "couldn't reach"; a computer
 * that answered and said no is reported as that, so people do not go looking at the network.
 */
export function directRequestFailureMessage(failure: unknown): string {
  const stage = (failure as { stage?: unknown } | null)?.stage;
  if (stage === "http_status" || stage === "acknowledgement")
    return "This computer answered but did not accept the request. Check that both devices are on the same Wi-Fi and have the latest Amble. (PAIRING_REQUEST_FAILED)";
  return "Couldn't reach this computer. Check that Amble is open there and its firewall allows Amble. (PAIRING_REQUEST_FAILED)";
}
