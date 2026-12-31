import { recordDeviceError } from "@/features/diagnostics/error-history/record";
import { connectionFailureCode } from "@/utils/connection-failure";
import { directRequestFailureMessage, pairingErrorMessage } from "@/utils/pairing-error";

const PAIRING_FAILURE_CODES = new Set([
  "OWNER_REPAIR_REQUIRED",
  "OWNER_ENROLLMENT_UNSAVED_FILES",
  "OWNER_ENROLLMENT_BUSY",
  "OWNER_ENROLLMENT_IN_PROGRESS",
  "OWNER_NATIVE_CLIENT_REQUIRED",
  "BROWSER_LAN_PAIRING_UNSUPPORTED",
  "OWNER_PAIRING_RATE_LIMITED",
  "OWNER_INVITATION_TYPE_MISMATCH",
  "OWNER_ACCESS_LIMIT",
]);

function pairingFailureMessage(code: string): string {
  switch (code) {
    case "OWNER_REPAIR_REQUIRED":
      return "Update Amble on your computer to pair with a code. (OWNER_REPAIR_REQUIRED)";
    case "OWNER_ENROLLMENT_UNSAVED_FILES":
      return "Save your open files for this computer, then try again. (OWNER_ENROLLMENT_UNSAVED_FILES)";
    case "OWNER_ENROLLMENT_BUSY":
      return "Another computer is being paired. Wait for it to finish, then try again. (OWNER_ENROLLMENT_BUSY)";
    case "OWNER_ENROLLMENT_IN_PROGRESS":
      return "This computer is already being paired. Wait for it to finish. (OWNER_ENROLLMENT_IN_PROGRESS)";
    case "OWNER_NATIVE_CLIENT_REQUIRED":
      return "Open the Amble mobile or desktop app to pair with a code. (OWNER_NATIVE_CLIENT_REQUIRED)";
    case "BROWSER_LAN_PAIRING_UNSUPPORTED":
      return "This uses local network pairing. Create a relay Full Access invitation in Pair Device on your computer, or use the installed app. (BROWSER_LAN_PAIRING_UNSUPPORTED)";
    case "OWNER_PAIRING_RATE_LIMITED":
      return "Too many pairing attempts. Wait a minute, then enter the code again. (OWNER_PAIRING_RATE_LIMITED)";
    case "OWNER_INVITATION_TYPE_MISMATCH":
      return "This code is for a different kind of access. Ask your computer for an owner pairing code. (OWNER_INVITATION_TYPE_MISMATCH)";
    case "OWNER_ACCESS_LIMIT":
      return "This computer has reached its paired-device limit. Remove an unused device, then try again. (OWNER_ACCESS_LIMIT)";
    default:
      return "Check the six-digit code shown on your computer, or ask it for a new one. (OWNER_INVITATION_DENIED)";
  }
}

/**
 * One place maps a bounded nearby-pairing failure to the sentence the client
 * shows. Host verdicts arrive as OWNER_* codes; anything unrecognised keeps the
 * generic code message rather than leaking transport text. A rate limit or a
 * wrong kind of code must never read as "this code is wrong".
 */
export function pairingFailure(failure: unknown): string {
  const message = failure instanceof Error ? failure.message : "";
  // A version mismatch or a dropped network is not a wrong code.
  if (failure instanceof Error && failure.name === "ZodError")
    return pairingErrorMessage(failure, message);
  if (failure instanceof TypeError) return directRequestFailureMessage({ stage: "transport" });
  // Desktop admission errors arrive wrapped by Electron IPC, so the code is read
  // from the message text before falling back to the generic denial.
  const bounded = PAIRING_FAILURE_CODES.has(message) ? message : connectionFailureCode(message);
  const code = bounded && PAIRING_FAILURE_CODES.has(bounded) ? bounded : "OWNER_INVITATION_DENIED";
  recordDeviceError({ code });
  return pairingFailureMessage(code);
}
