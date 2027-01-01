import { describeConnectionFailure } from "@/utils/connection-failure";
import { diagnosticCodeFor } from "@/utils/diagnostic-codes";

export type ErrorSeverity = "info" | "warning" | "error" | "fatal";
export type ErrorAction = "retry" | "regrant" | "restart" | "copy";

export interface ErrorCatalogueEntry {
  severity: ErrorSeverity;
  userMessage: string;
  allowedActions: readonly ErrorAction[];
}

export interface DescribedErrorCode {
  code: string;
  severity: ErrorSeverity;
  userMessage: string;
  allowedActions: readonly ErrorAction[];
}

const RETRY_COPY: readonly ErrorAction[] = ["retry", "copy"];
const REGRANT_COPY: readonly ErrorAction[] = ["regrant", "copy"];
const RESTART_COPY: readonly ErrorAction[] = ["restart", "copy"];
const RESTART_RETRY_COPY: readonly ErrorAction[] = ["retry", "restart", "copy"];
const COPY_ONLY: readonly ErrorAction[] = ["copy"];

export const ERROR_CATALOGUE_FALLBACK_MESSAGE =
  "Something went wrong. Review the details in Diagnostics, then try again.";

const TRANSPORT_CODES = [
  "OWNER_ACCESS_LIMIT",
  "OWNER_ACCOUNT_DENIED",
  "OWNER_ACCOUNT_TIMEOUT",
  "OWNER_ADMISSION_DENIED",
  "OWNER_ADMISSION_UNAVAILABLE",
  "OWNER_CLIENT_UPDATE_REQUIRED",
  "OWNER_CONNECTION_CLOSED",
  "OWNER_CONNECTION_DENIED_REPAIR_REQUIRED",
  "OWNER_CONNECTION_UNAVAILABLE",
  "OWNER_CREDENTIAL_DENIED",
  "OWNER_ENROLLMENT_BUSY",
  "OWNER_ENROLLMENT_HOST_MISMATCH",
  "OWNER_ENROLLMENT_IN_PROGRESS",
  "OWNER_ENROLLMENT_UNSAVED_FILES",
  "OWNER_IDENTITY_DENIED",
  "OWNER_INVITATION_DENIED",
  "OWNER_INVITATION_TYPE_MISMATCH",
  "OWNER_PAIRING_RATE_LIMITED",
  "OWNER_REPAIR_REQUIRED",
  "OWNER_STORAGE_UNAVAILABLE",
  "PAIRING_IDENTITY_DENIED",
  "PAIRING_IDENTITY_REQUIRED",
  "PAIRING_LIMIT_REACHED",
  "PAIRING_REAPPROVAL_REQUIRED",
  "PAIRING_REQUEST_CANCELLED",
  "PAIRING_REQUEST_FAILED",
  "PAIRING_STORAGE_REPAIR_REQUIRED",
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_ACCESS_REVOKED",
  "PREVIEW_ACCESS_UNAVAILABLE",
  "PREVIEW_CONNECTION_FAILED",
  "PREVIEW_CONNECTION_TIMEOUT",
  "PREVIEW_DISCONNECTED",
  "PREVIEW_TRANSPORT_DISCONNECTED",
  "E2EE_UPDATE_REQUIRED",
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_CLIENT_LIMIT",
  "PREVIEW_PAID_REQUIRED",
  "CONNECTION_FAILED",
] as const;

export const ERROR_CATALOGUE_NETWORK_CODES = [
  "NET_CONNECTION_INTERRUPTED",
  "NET_DESKTOP_OFFLINE",
  "NET_DISCOVERY_BLOCKED",
  "NET_PORT_UNAVAILABLE",
  "NET_TLS_FINGERPRINT_MISMATCH",
] as const;

export const ERROR_CATALOGUE_PAIRING_CODES = [
  "PAIR_DEVICE_FAILED",
  "PAIR_DEVICE_HOST_REQUIRED",
  "PAIR_DEVICE_HOST_UNAVAILABLE",
  "PAIR_DEVICE_QR_UNAVAILABLE",
  "PAIR_DEVICE_REVOKED",
  "PAIR_IDENTITY_UNAVAILABLE",
  "PAIR_LINK_INVALID",
  "PAIR_UNTRUSTED_DEVICE",
  "PAIR_VERIFICATION_MISMATCH",
  "PAIR_CODE_EXPIRED",
  "PAIRING_CODE_INVALID",
  "PAIRING_HOST_INVALID",
  "PAIRING_HOST_UNAVAILABLE",
  "PAIRING_IDENTITY_STORAGE_UNAVAILABLE",
  "PAIRING_RUNTIME_UPDATE_REQUIRED",
] as const;

export const ERROR_CATALOGUE_OWNER_TRANSPORT_CODES = [
  "OWNER_TRANSPORT_CLOSED",
  "OWNER_TRANSPORT_FAILED",
  "OWNER_TRANSPORT_UNAVAILABLE",
] as const;

const EXPLICIT_CODES: Record<string, ErrorCatalogueEntry> = {
  PROJECT_BUILD_FAILED: {
    severity: "error",
    userMessage: "The app's build did not finish. Check the build output, then try again.",
    allowedActions: RESTART_RETRY_COPY,
  },
  BUILD_FAILED: {
    severity: "error",
    userMessage: "The app's build did not finish. Check the build output, then try again.",
    allowedActions: RESTART_RETRY_COPY,
  },
  BUILD_TIMED_OUT: {
    severity: "error",
    userMessage: "The app's build took too long and stopped. Check the build command, then retry.",
    allowedActions: RESTART_RETRY_COPY,
  },
  PREVIEW_START_FAILED: {
    severity: "error",
    userMessage: "The app's services could not start. Check their output and start commands.",
    allowedActions: RESTART_RETRY_COPY,
  },
  PREVIEW_START_TIMEOUT: {
    severity: "error",
    userMessage: "The app's services did not become healthy. Check their ports and dependencies.",
    allowedActions: RESTART_RETRY_COPY,
  },
  PREVIEW_LAUNCH_FAILED: {
    severity: "error",
    userMessage: "The app could not open. Check its connection and service output, then retry.",
    allowedActions: RETRY_COPY,
  },
  PREVIEW_LIST_FAILED: {
    severity: "error",
    userMessage: "The app services list could not be read. Reconnect to the host and retry.",
    allowedActions: RETRY_COPY,
  },
  PREVIEW_CONFIG_INVALID: {
    severity: "error",
    userMessage: "This app needs valid saved start commands before it can launch.",
    allowedActions: COPY_ONLY,
  },
  PREVIEW_INSTANCE_UNSUPPORTED: {
    severity: "error",
    userMessage:
      "This app asks for a separate backend for each client, which this host cannot provide yet. Set preview.backendMode to shared in amble.json, lyre.json or paseo.json.",
    allowedActions: COPY_ONLY,
  },
  RUNTIME_PROJECT_CRASHED: {
    severity: "fatal",
    userMessage: "The app stopped unexpectedly while running. Restart it to continue.",
    allowedActions: RESTART_COPY,
  },
  RUNTIME_PROFILE_UNSUPPORTED: {
    severity: "error",
    userMessage: "This device does not support the app's required runtime. Update it and retry.",
    allowedActions: COPY_ONLY,
  },
  COMPAT_ASSET_MISSING: {
    severity: "error",
    userMessage: "The app is missing an asset it needs. Reinstall or rebuild it, then retry.",
    allowedActions: RESTART_COPY,
  },
  COMPAT_DEPENDENCIES_NOT_INSTALLED: {
    severity: "error",
    userMessage: "The app's dependencies are not installed. Install them, then retry.",
    allowedActions: RESTART_RETRY_COPY,
  },
  COMPAT_ENTRY_MISSING: {
    severity: "error",
    userMessage: "The app's entry point is missing. Check the app manifest, then retry.",
    allowedActions: COPY_ONLY,
  },
  COMPAT_SDK_MISMATCH: {
    severity: "error",
    userMessage: "The app needs a different SDK version than this host provides.",
    allowedActions: COPY_ONLY,
  },
  COMPAT_UNSUPPORTED_NATIVE_MODULE: {
    severity: "error",
    userMessage: "The app uses a native module this client does not support.",
    allowedActions: COPY_ONLY,
  },
  MANIFEST_FILENAME: {
    severity: "error",
    userMessage: "The app manifest has an invalid file name.",
    allowedActions: COPY_ONLY,
  },
  MANIFEST_ID_CHANGED: {
    severity: "error",
    userMessage: "The app's identity changed since it was approved. Review and approve it again.",
    allowedActions: REGRANT_COPY,
  },
  MANIFEST_ID_DUPLICATE: {
    severity: "error",
    userMessage: "Two apps share the same identity. Rename one of them, then retry.",
    allowedActions: COPY_ONLY,
  },
  MANIFEST_INVALID: {
    severity: "error",
    userMessage: "The app manifest is not valid. Fix it, then retry.",
    allowedActions: COPY_ONLY,
  },
  MANIFEST_MISSING: {
    severity: "error",
    userMessage: "The app has no manifest. Add one, then retry.",
    allowedActions: COPY_ONLY,
  },
  MANIFEST_PATH_ESCAPE: {
    severity: "error",
    userMessage: "The app manifest points outside the approved location and was refused.",
    allowedActions: COPY_ONLY,
  },
  MANIFEST_UNKNOWN_CAPABILITY: {
    severity: "error",
    userMessage: "The app requests a capability this client does not recognize.",
    allowedActions: COPY_ONLY,
  },
  OWNER_PERMISSION_DENIED: {
    severity: "error",
    userMessage: "This device does not have permission for that action. Grant it, then retry.",
    allowedActions: REGRANT_COPY,
  },
  OWNER_ACCESS_REVOKED: {
    severity: "error",
    userMessage: "Access for this device was revoked. Ask the owner to grant access again.",
    allowedActions: REGRANT_COPY,
  },
  OWNER_ADMISSION_DENIED: {
    severity: "error",
    userMessage: "The computer refused this connection. Pair this device again.",
    allowedActions: REGRANT_COPY,
  },
  OWNER_CREDENTIAL_DENIED: {
    severity: "error",
    userMessage: "This device's saved access is no longer valid. Pair this device again.",
    allowedActions: REGRANT_COPY,
  },
  OWNER_NATIVE_CLIENT_REQUIRED: {
    severity: "error",
    userMessage: "Open the Amble mobile or desktop app to pair with a code.",
    allowedActions: COPY_ONLY,
  },
  PREVIEW_CLIENT_LIMIT: {
    severity: "error",
    userMessage: "This app has reached its concurrent viewer limit. Disconnect another viewer.",
    allowedActions: COPY_ONLY,
  },
  PREVIEW_CLIENT_UNAVAILABLE: {
    severity: "error",
    userMessage: "Private app viewing is unavailable on this device. Reopen Amble and retry.",
    allowedActions: RETRY_COPY,
  },
  PAIR_DEVICE_REVOKED: {
    severity: "error",
    userMessage: "This device's pairing was revoked. Pair it again.",
    allowedActions: REGRANT_COPY,
  },
  CLIENT_UNHANDLED_ERROR: {
    severity: "error",
    userMessage: "The app hit an unexpected error. Retry the action, or reopen Amble.",
    allowedActions: RETRY_COPY,
  },
  CLIENT_UNHANDLED_REJECTION: {
    severity: "error",
    userMessage: "An app operation failed unexpectedly. Retry the action, or reopen Amble.",
    allowedActions: RETRY_COPY,
  },
  CLIENT_FATAL_ERROR: {
    severity: "fatal",
    userMessage: "Amble stopped unexpectedly. Reopen it to continue.",
    allowedActions: RESTART_COPY,
  },
  CLIENT_PLUGIN_SURFACE_FAILED: {
    severity: "error",
    userMessage: "A plugin surface failed to render. Reload it, or disable the plugin.",
    allowedActions: RESTART_RETRY_COPY,
  },
  DIAGNOSTICS_COLLECTION_FAILED: {
    severity: "warning",
    userMessage: "Part of the diagnostics collection failed. Retry the diagnostic.",
    allowedActions: RETRY_COPY,
  },
};

function severityForTransport(code: string): ErrorSeverity {
  if (code === "PAIRING_REQUEST_CANCELLED") return "info";
  if (code.startsWith("PREVIEW_") || code.startsWith("OWNER_TRANSPORT")) return "warning";
  if (code === "OWNER_ADMISSION_UNAVAILABLE" || code === "OWNER_STORAGE_UNAVAILABLE")
    return "warning";
  return "error";
}

function actionsForTransport(code: string): readonly ErrorAction[] {
  if (code === "PAIRING_REQUEST_CANCELLED") return COPY_ONLY;
  if (
    code === "OWNER_ACCESS_LIMIT" ||
    code === "OWNER_ADMISSION_DENIED" ||
    code === "OWNER_ACCESS_REVOKED" ||
    code === "OWNER_CREDENTIAL_DENIED" ||
    code === "OWNER_PERMISSION_DENIED" ||
    code === "OWNER_REPAIR_REQUIRED" ||
    code === "PAIRING_REAPPROVAL_REQUIRED" ||
    code === "PAIRING_STORAGE_REPAIR_REQUIRED" ||
    code === "ACCOUNT_CLIENT_LIMIT" ||
    code === "PREVIEW_PAID_REQUIRED" ||
    code === "PREVIEW_ACCESS_DENIED" ||
    code === "PREVIEW_ACCESS_REVOKED" ||
    code === "PREVIEW_ACCESS_UNAVAILABLE"
  ) {
    return REGRANT_COPY;
  }
  return RETRY_COPY;
}

function buildCatalogue(): Record<string, ErrorCatalogueEntry> {
  const catalogue: Record<string, ErrorCatalogueEntry> = { ...EXPLICIT_CODES };
  for (const code of TRANSPORT_CODES) {
    const failure = describeConnectionFailure(code);
    if (!failure) continue;
    catalogue[code] = {
      severity: severityForTransport(failure.code),
      userMessage: failure.message,
      allowedActions: actionsForTransport(failure.code),
    };
  }
  for (const code of [...ERROR_CATALOGUE_NETWORK_CODES, ...ERROR_CATALOGUE_OWNER_TRANSPORT_CODES]) {
    catalogue[code] = {
      severity: severityForTransport(code),
      userMessage: networkMessage(code),
      allowedActions: RETRY_COPY,
    };
  }
  for (const code of ERROR_CATALOGUE_PAIRING_CODES) {
    catalogue[code] = {
      severity: severityForTransport(code),
      userMessage: pairingMessage(code),
      allowedActions: actionsForTransport(code),
    };
  }
  return catalogue;
}

export const ERROR_CATALOGUE: Readonly<Record<string, ErrorCatalogueEntry>> = buildCatalogue();

export const ERROR_CATALOGUE_CODES: readonly string[] = Object.freeze(
  Object.keys(ERROR_CATALOGUE).sort(),
);

export function describeErrorCode(rawCode: string): DescribedErrorCode {
  const normalized = diagnosticCodeFor((rawCode ?? "").trim());
  const entry = ERROR_CATALOGUE[normalized];
  if (entry) {
    return {
      code: normalized,
      severity: entry.severity,
      userMessage: entry.userMessage,
      allowedActions: entry.allowedActions,
    };
  }
  const failure = describeConnectionFailure(normalized);
  if (failure && failure.message) {
    return {
      code: failure.code,
      severity: "error",
      userMessage: failure.message,
      allowedActions: actionsForTransport(failure.code),
    };
  }
  return {
    code: normalized || "UNKNOWN_ERROR",
    severity: "error",
    userMessage: ERROR_CATALOGUE_FALLBACK_MESSAGE,
    allowedActions: COPY_ONLY,
  };
}

function networkMessage(code: string): string {
  switch (code) {
    case "NET_CONNECTION_INTERRUPTED":
      return "The network connection dropped. Check your connection, then retry.";
    case "NET_DESKTOP_OFFLINE":
      return "The computer is offline. Make sure Amble is running on it, then retry.";
    case "NET_DISCOVERY_BLOCKED":
      return "Device discovery is blocked on this network. Pair using a code or link instead.";
    case "NET_PORT_UNAVAILABLE":
      return "The required network port is unavailable. Check the host's firewall, then retry.";
    case "NET_TLS_FINGERPRINT_MISMATCH":
      return "The computer's security fingerprint did not match. Review it before reconnecting.";
    default:
      return "The network connection failed. Check both devices, then retry.";
  }
}

function pairingMessage(code: string): string {
  switch (code) {
    case "PAIR_DEVICE_HOST_REQUIRED":
      return "Add or select a computer before pairing a device.";
    case "PAIR_DEVICE_HOST_UNAVAILABLE":
      return "The computer is not available to pair. Make sure Amble is running on it, then retry.";
    case "PAIR_DEVICE_QR_UNAVAILABLE":
      return "A pairing QR code could not be created. Try a pairing code instead.";
    case "PAIR_DEVICE_REVOKED":
      return "This device's pairing was revoked. Pair it again.";
    case "PAIR_IDENTITY_UNAVAILABLE":
      return "This device's secure identity is unavailable. Reopen Amble, then retry.";
    case "PAIR_LINK_INVALID":
      return "This pairing link is not valid. Ask the owner for a new one.";
    case "PAIR_UNTRUSTED_DEVICE":
      return "The computer does not trust this device. Pair it again from a trusted computer.";
    case "PAIR_VERIFICATION_MISMATCH":
      return "The verification code did not match. Confirm both devices show the same code.";
    case "PAIR_CODE_EXPIRED":
      return "This pairing code expired. Ask someone with Full Access for a new one.";
    case "PAIRING_CODE_INVALID":
      return "This pairing code is not valid. Check the code on the computer, or ask for a new one.";
    case "PAIRING_HOST_INVALID":
      return "This pairing target is not valid. Select the computer again, then retry.";
    case "PAIRING_HOST_UNAVAILABLE":
      return "The computer is not reachable. Make sure Amble is running on it, then retry.";
    case "PAIRING_IDENTITY_STORAGE_UNAVAILABLE":
      return "This device's secure storage is unavailable. Reopen Amble, then retry.";
    case "PAIRING_RUNTIME_UPDATE_REQUIRED":
      return "Update Amble on this device, then pair again.";
    default:
      return "Pairing did not finish. Check both devices, then retry.";
  }
}
