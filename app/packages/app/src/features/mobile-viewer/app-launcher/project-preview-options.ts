import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { listPreviewServices } from "@/utils/preview-service-selection";

function canStartWebPreview(script: WorkspaceScriptPayload): boolean {
  if (
    script.port !== null &&
    Number.isInteger(script.port) &&
    script.port > 0 &&
    script.port <= 65535
  )
    return true;
  const urls = [script.localProxyUrl, script.publicProxyUrl, script.proxyUrl];
  // A configured auto-port service on a socket/pipe host has neither a port nor
  // proxy URLs before explicit Start. The host allocates its port during startup;
  // null addresses here do not mean that the command is terminal-only.
  if (
    script.lifecycle === "stopped" &&
    script.port === null &&
    urls.every((value) => value === null || value === undefined)
  )
    return true;
  return urls.some((value) => {
    if (!value) return false;
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  });
}

/** Host-declared preview candidates; startup still owns port allocation and readiness. */
export function listProjectPreviewOptions(scripts: readonly WorkspaceScriptPayload[]) {
  return listPreviewServices(scripts).filter(canStartWebPreview);
}
