import type { ArtifactsAction, ArtifactsResult } from "@getpaseo/protocol/artifacts";
import type { ArtifactsRequestMessage } from "@getpaseo/protocol/messages";

/**
 * Same shape as the workspace board: the root owns the selected host client and adds one
 * method to it. The feature only requires this narrow contract.
 */
export interface ArtifactsClient {
  artifacts(request: ArtifactsRequestMessage): Promise<ArtifactsResult>;
}

export function isArtifactsClient(client: unknown): client is ArtifactsClient {
  return (
    !!client &&
    typeof client === "object" &&
    "artifacts" in client &&
    typeof (client as ArtifactsClient).artifacts === "function"
  );
}

export interface ArtifactsPorts {
  /** True only when the host advertises `features.artifacts`. */
  supports(): boolean;
  /** True only when the host advertises `features.artifactPageData`. */
  supportsPageData?(): boolean;
  /** True only when the host advertises `features.artifactKeptFiles`. */
  supportsKeptFiles?(): boolean;
  request(request: ArtifactsRequestMessage): Promise<ArtifactsResult>;
  newRequestId(): string;
}

/**
 * One request to one computer. Null means no reply could be read: the computer is offline,
 * too old, no longer permits this, or did not answer. Callers say so in their own words.
 */
export async function sendArtifactsAction(
  ports: ArtifactsPorts,
  action: ArtifactsAction,
): Promise<ArtifactsResult | null> {
  if (!ports.supports()) return null;
  try {
    return await ports.request({
      type: "artifacts.request",
      requestId: ports.newRequestId(),
      action,
    } as ArtifactsRequestMessage);
  } catch {
    return null;
  }
}
