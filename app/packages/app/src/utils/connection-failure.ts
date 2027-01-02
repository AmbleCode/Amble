/**
 * Host-connection failure taxonomy. One place maps a bounded failure code to the
 * user-facing sentence, so host-offline, relay-unreachable, unpaired, wrong
 * account, expired lease and revoked entitlement each read differently instead
 * of collapsing into a permanent "connecting…".
 *
 * Only codes matching the bounded shape are recognised. Raw error text is never
 * surfaced: an unrecognised failure gets a safe, actionable fallback. A legacy code is
 * normalized to its descriptive successor (docs/error-codes.md) before lookup and
 * before it is surfaced, so the code a user or log sees names the condition fully.
 */
import {
  HOST_UNRESPONSIVE_CODE,
  isHostUnresponsiveReason,
} from "@getpaseo/client/internal/liveness-policy";
import { diagnosticCodeFor } from "./diagnostic-codes";
import { isRelayQuotaMessage } from "@/runtime/probe-quota";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";

export interface ConnectionFailure {
  code: string;
  message: string;
}

const MESSAGES: Record<string, string> = {
  // Admission: the account is not this host's owner.
  OWNER_ACCOUNT_DENIED:
    "This Amble account does not own this computer. Sign in with the account that set it up, or ask someone with Full Access to pair this device.",
  OWNER_PERMISSIONS_DENIED:
    "This device cannot change another device's permissions. Use a device that has the Change permissions permission, or change them on the computer.",
  OWNER_ACCOUNT_TIMEOUT: "The account service did not answer. Check your connection and try again.",
  // Admission: host side refused or could not verify the device.
  OWNER_ADMISSION_DENIED:
    "The computer refused this connection. Pair this device again from Devices & Access.",
  OWNER_ADMISSION_UNAVAILABLE:
    "The computer could not finish connecting just now. Amble keeps trying on its own.",
  OWNER_CREDENTIAL_DENIED:
    "This device's saved access is no longer valid. Pair this device again from Devices & Access.",
  OWNER_INVITATION_DENIED:
    "This pairing code is no longer valid. Ask someone with Full Access for a new one.",
  OWNER_INVITATION_TYPE_MISMATCH:
    "This pairing code is for a different kind of access. Ask someone with Full Access for a Full Access invitation.",
  OWNER_PAIRING_RATE_LIMITED: "Too many pairing attempts. Wait a minute, then try again.",
  OWNER_ACCESS_LIMIT:
    "This computer has reached its paired-device limit. Remove an unused device, then try again.",
  OWNER_ACCESS_REVOKED:
    "This device's access was removed. Pair it again from Devices & Access on the computer.",
  OWNER_BUFFER_LIMIT: "The connection was interrupted. Try again.",
  OWNER_CONNECTION_FAILED: "The connection closed before it finished. Try again.",
  OWNER_HOST_LIMIT: "This device has reached its saved-computer limit. Remove one, then try again.",
  OWNER_RECORD_LIMIT:
    "This device has reached its saved-computer limit. Remove one, then try again.",
  OWNER_LAN_DENIED:
    "The computer only accepts this from its own local network. Join the same Wi-Fi, then try again.",
  OWNER_NATIVE_CLIENT_REQUIRED: "Use the Amble phone or desktop app for this.",
  PAIRING_RUNTIME_UPDATE_REQUIRED: "Update Amble on the computer, then try again.",
  OWNER_HOST_UPDATE_REQUIRED:
    "This pairing code cannot add a device. Update Amble on the computer, then use Devices > Add a device.",
  OWNER_PERMISSION_DENIED:
    "The computer granted different access than the code asked for. Update Amble on the computer and this device, then use a new code.",
  OWNER_INVITATION_INVALID:
    "This is not a valid pairing code. Ask the computer for a new one with Devices > Add a device.",
  OWNER_CLIENT_UPDATE_REQUIRED: "Update Amble on this device, then pair the computer again.",
  OWNER_ACCOUNT_REPAIR_UNAVAILABLE:
    "This computer is not paired through your account. Pair it again from Devices & Access.",
  OWNER_ENROLLMENT_BUSY:
    "A pairing for this computer is already running. Wait a moment, then try again.",
  OWNER_ENROLLMENT_IN_PROGRESS:
    "A pairing for this computer is already running. Wait a moment, then try again.",
  OWNER_ENROLLMENT_HOST_MISMATCH:
    "The computer answered with a different identity than the one discovered. Update Amble on both devices, then try again.",
  OWNER_ENROLLMENT_UNSAVED_FILES: "Save or close changed files before pairing this computer again.",
  OWNER_ENROLLMENT_ROUTE_DENIED:
    "This computer only accepts reconnections over its overlay network. Pair this device over the relay or local network first.",
  OWNER_OVERLAY_DENIED: "This computer could not save the overlay reconnect setting. Try again.",
  OWNER_OVERLAY_UNAVAILABLE:
    "Overlay reconnect is unavailable on this computer. Check that Tailscale is connected there, then try again.",
  OWNER_CONNECTION_CLOSED: "The connection closed before it finished. Try again.",
  OWNER_CONNECTION_UNAVAILABLE: "The connection is not ready yet. Try again in a moment.",
  OWNER_CONNECTION_DENIED_REPAIR_REQUIRED:
    "The computer refused the connection. Pair this device again, or update Amble on the computer.",
  OWNER_IDENTITY_DENIED:
    "The computer's identity does not match the saved connection. Review it in Devices & Access.",
  // Local pairing state on this device.
  OWNER_STORAGE_UNAVAILABLE:
    "This device's saved pairing could not be read just now. Unlock the device if it is locked; Amble tries again on its own.",
  OWNER_REPAIR_REQUIRED:
    "This computer is linked without a usable pairing. Remove it in Devices & Access, then add it again.",
  PAIRING_IDENTITY_DENIED: "The computer could not verify this device. Pair this device again.",
  PAIRING_IDENTITY_REQUIRED:
    "This connection is not paired. Pair this device from Devices & Access.",
  PAIRING_STORAGE_REPAIR_REQUIRED:
    "This device's saved pairing is damaged. Remove the computer, then pair again.",
  PAIRING_LIMIT_REACHED:
    "This computer has reached its paired-device limit. Remove an unused device, then try again.",
  PAIRING_REAPPROVAL_REQUIRED:
    "This computer needs this device approved again. Approve the request on the computer.",
  PAIRING_REQUEST_CANCELLED: "Pairing was cancelled.",
  PAIRING_REQUEST_FAILED:
    "The computer could not be paired. Make sure Amble is running and online on it, then try again.",
  // Transport: host offline or relay unreachable.
  PREVIEW_DISCONNECTED:
    "The computer is offline or the relay could not be reached. Make sure Amble is running on the computer and it is online, then try again.",
  // Descriptive successor of PREVIEW_DISCONNECTED (docs/error-codes.md).
  PREVIEW_TRANSPORT_DISCONNECTED:
    "The computer is offline or the relay could not be reached. Make sure Amble is running on the computer and it is online, then try again.",
  PREVIEW_CONNECTION_TIMEOUT:
    "The computer did not answer in time. Check its network connection, then try again.",
  // The socket is up or reachable but the computer's Amble did not answer a connect or
  // liveness check in time (a busy host event loop), unlike a refused or offline host.
  HOST_UNRESPONSIVE:
    "The computer is on, but did not answer in time. Its Amble app may be busy. Wait a moment, then try again; if it keeps happening, restart Amble on the computer.",
  PREVIEW_CONNECTION_FAILED:
    "The secure channel to the computer failed. Check the network on both devices, then try again.",
  E2EE_UPDATE_REQUIRED: "Update Amble on both devices to connect securely.",
  // Entitlement and access.
  ACCOUNT_AUTH_REQUIRED: "Sign in to Amble on this device, then pair the computer again.",
  ACCOUNT_CLIENT_LIMIT:
    "This computer has reached your plan's concurrent-client limit. Disconnect another device, or upgrade the plan, then reconnect.",
  PREVIEW_ACCESS_REVOKED:
    "Access to this computer was revoked. Ask someone with Full Access to grant access again.",
  // Local: a newer preview open replaced this one. Not a host decision.
  PREVIEW_SUPERSEDED: "A newer preview request replaced this one. Open the preview again.",
  PREVIEW_PAID_REQUIRED:
    "Remote viewing is unavailable. Check the host connection and sign-in. Remote viewing off the local network is available on Amble Premium and above; the local network still works. Reconnect to try again.",
  PREVIEW_ACCESS_UNAVAILABLE:
    "Remote access is turned off or unavailable on this computer. Turn it on there, then try again.",
  PREVIEW_ACCESS_DENIED:
    "The computer denied access to this device. Check this host's permissions in Devices & Access.",
};

/**
 * The relay refused because the account's relay allowance is spent. Retrying cannot help
 * until the window resets (midnight UTC), but a local connection is not metered.
 */
export const RELAY_ALLOWANCE_EXHAUSTED_CODE = "RELAY_ALLOWANCE_EXHAUSTED";
const RELAY_ALLOWANCE_EXHAUSTED_MESSAGE =
  "Your account's relay allowance is used up, so this device can't reach the computer over the internet until it resets at midnight UTC. Connect on the same Wi-Fi as the computer to keep working now.";

const FALLBACK_MESSAGE =
  "The connection to this computer failed. Try again, or open Settings and run diagnostics.";

export function connectionFailureCode(raw: unknown): string | null {
  const match = (typeof raw === "string" ? raw : "").trim().match(/\b([A-Z][A-Z0-9_]{2,63})\b/);
  return match?.[1] ?? null;
}

/**
 * Returns `null` when there is no failure to show. An unrecognised but bounded
 * code still produces an actionable sentence, identified by its own code, so a
 * support person can read the exact reason without the app leaking raw text.
 */
export function describeConnectionFailure(
  raw: unknown,
  options?: { hostLabel?: string | null },
): ConnectionFailure | null {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return null;
  // The client's connect and liveness timeouts carry no code in their text; classify
  // them before the generic fallback so Recovery says the computer did not answer.
  if (isHostUnresponsiveReason(text)) {
    const label = options?.hostLabel?.trim();
    return {
      code: HOST_UNRESPONSIVE_CODE,
      message: label
        ? `${label} is on, but did not answer in time. Its Amble app may be busy. Wait a moment, then try again; if it keeps happening, restart Amble on ${label}.`
        : MESSAGES[HOST_UNRESPONSIVE_CODE]!,
    };
  }
  if (isRelayQuotaMessage(text)) {
    return { code: RELAY_ALLOWANCE_EXHAUSTED_CODE, message: RELAY_ALLOWANCE_EXHAUSTED_MESSAGE };
  }
  const code = connectionFailureCode(text);
  if (!code) return { code: "CONNECTION_FAILED", message: FALLBACK_MESSAGE };
  const descriptive = diagnosticCodeFor(code);
  if (!areInAppSubscriptionsEnabled()) {
    if (code === "ACCOUNT_CLIENT_LIMIT")
      return {
        code: descriptive,
        message:
          "This computer has reached its concurrent-client limit. Disconnect another device, then reconnect.",
      };
    if (code === "PREVIEW_PAID_REQUIRED")
      return {
        code: descriptive,
        message:
          "Remote viewing is unavailable. Check the computer’s connection, sign-in and remaining allowance, or connect over the local network.",
      };
  }
  return {
    code: descriptive,
    message: MESSAGES[descriptive] ?? MESSAGES[code] ?? FALLBACK_MESSAGE,
  };
}
