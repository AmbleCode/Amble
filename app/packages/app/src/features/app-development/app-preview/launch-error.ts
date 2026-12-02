import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

/** A stopped service observed in the host's workspace-scoped script snapshot. */
export class PreviewServiceStoppedError extends Error {
  readonly code = "PREVIEW_START_FAILED";
  readonly scriptName: string;
  readonly exitCode: number | null;
  readonly port: number | null;
  readonly outputTail: string | undefined;

  constructor(script: WorkspaceScriptPayload) {
    super(`PREVIEW_START_FAILED: ${script.scriptName} stopped before the app preview was ready.`);
    this.name = "PreviewServiceStoppedError";
    this.scriptName = script.scriptName;
    this.exitCode = script.exitCode ?? null;
    this.port = script.port ?? null;
    this.outputTail = script.outputTail;
  }
}

function safeName(value: string): string {
  const name = value.trim();
  // A configured script name is useful context, but never turn it into a multiline
  // error or show a path, command, URL, or unbounded project-authored text here.
  return name.length <= 80 && /^[\p{L}\p{N}][\p{L}\p{N} ._:-]*$/u.test(name)
    ? name
    : "selected app service";
}

/**
 * Extract only recognized, bounded facts from retained output. The host caps the
 * tail, but the raw tail can still contain credentials or arbitrary project text.
 */
export function safePreviewScriptDetail(
  outputTail: string | undefined,
  scriptPort?: number | null,
): string | null {
  if (!outputTail) return null;
  const tail = outputTail.slice(-2_000);
  if (/\bEADDRINUSE\b/i.test(tail)) {
    return Number.isInteger(scriptPort) && scriptPort! >= 1 && scriptPort! <= 65_535
      ? `Port ${scriptPort} is already in use.`
      : "A port is already in use.";
  }
  if (/\bMissing script:\s*/i.test(tail)) return "A package script was not found.";
  if (/\b(?:EACCES|EPERM|permission denied)\b/i.test(tail)) return "Permission was denied.";
  if (/\b(?:ECONNREFUSED|connection refused)\b/i.test(tail))
    return "A dependency refused the connection.";
  if (/\b(?:ENOENT|command not found)\b/i.test(tail))
    return "A required file or command was not found.";
  if (/\b(?:MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND|module not found)\b/i.test(tail))
    return "A required module was not found.";
  return null;
}

export function describePreviewServiceStopped(error: PreviewServiceStoppedError): string {
  const name = safeName(error.scriptName);
  const failed = error.exitCode !== null && error.exitCode !== 0;
  const outcome = failed ? "failed" : "stopped before the preview was ready";
  const diagnostic =
    error.exitCode !== null ? `exit code ${error.exitCode}; ${error.code}` : error.code;
  const detail = safePreviewScriptDetail(error.outputTail, error.port);
  return `Unable to open the app preview. Script “${name}” ${outcome}${
    detail && failed ? ` with error: ${detail}` : ""
  } (${diagnostic}). ${
    detail && !failed ? `${detail} ` : ""
  }Check its service output or ask the agent to fix it, then retry.`;
}

/** Never interpolate arbitrary host/transport error text into a phone notice. */
export function describeMobilePreviewLaunchError(error: unknown): string {
  if (error instanceof PreviewServiceStoppedError) return describePreviewServiceStopped(error);
  const message = error instanceof Error ? error.message : "";
  if (message.includes("RUNTIME_PROFILE_UNSUPPORTED")) {
    return "App previews on iPhone require iOS 18.4 or later. Update iOS to continue.";
  }
  if (message.includes("PREVIEW_CONFIG_INVALID")) {
    return "This app needs a saved start command. Configure its app service in Project settings, then retry.";
  }
  if (message.includes("PREVIEW_NO_SERVICE")) {
    return "Unable to open the app preview. No app service is available. Configure a start command in Project settings, then retry.";
  }
  if (message.includes("PREVIEW_INSTANCE_UNSUPPORTED")) {
    return "This app runs a separate backend for each client. Open it on a host that provides per-client instances, or set preview.backendMode to shared in amble.json, lyre.json or paseo.json.";
  }
  if (message.includes("PREVIEW_CONFIG_READ")) {
    return "The app directory could not be inspected. Check the host connection and retry.";
  }
  if (message.includes("PREVIEW_START_TIMEOUT")) {
    return "The app did not become healthy. Check its ports, dependencies and service output, then retry.";
  }
  if (message.includes("PREVIEW_CLIENT_UNAVAILABLE")) {
    return "Unable to open the app preview. This phone cannot reach the private preview viewer. Reconnect to the host and check access.";
  }
  if (message.includes("PREVIEW_SUPERSEDED")) {
    return "A newer preview request replaced this one. Open the app preview again.";
  }
  if (message.includes("PREVIEW_ACCESS_DENIED") || message.includes("PREVIEW_ACCESS_REVOKED")) {
    return "Unable to open the app preview. Preview access was denied or revoked. Ask the host owner to restore access.";
  }
  if (message.includes("PREVIEW_LIST_FAILED")) {
    return "Unable to open the app preview. The host could not list app services. Reconnect and try again.";
  }
  if (message.includes("PREVIEW_START_FAILED")) {
    return "Unable to open the app preview. The host could not start an app service [PREVIEW_START_FAILED]. Check its service output and retry.";
  }
  return "Unable to open the app preview. Check the host connection and service output, then retry.";
}
