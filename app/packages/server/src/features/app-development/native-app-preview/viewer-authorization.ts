import type { NativePreviewOwnerGrantScope } from "@getpaseo/protocol/native-preview";
import type { NativeWorkspaceHostDependencies } from "./workspace-host.js";

interface ViewerAuthorizationDependencies {
  /**
   * Live native preview authority for an owner/developer pairing. An explicit
   * grant on the live record is required; the principal's workspace permissions
   * and project membership only narrow that grant, and never stand in for it.
   * A missing or throwing seam denies.
   */
  ownerNativeGrant(principalId: string, scope: NativePreviewOwnerGrantScope): boolean;
  allowsNative(
    deviceId: string,
    target: { workspaceId: string; scriptName: string },
    projectId: string,
    targetId: string,
    grant: "view" | "control",
  ): boolean;
}

/** Transport prefixes are host-assigned; every check still consults the live grant. */
export function createNativeViewerAuthorization(
  deps: ViewerAuthorizationDependencies,
): NativeWorkspaceHostDependencies["authorizeViewer"] {
  const ownerNativeGrant = deps.ownerNativeGrant.bind(deps);
  const allowsNative = deps.allowsNative.bind(deps);
  return async ({ principalId, projectId, workspaceId, targetId, scriptName, grant }) => {
    const deviceId = principalId.replace(/^(?:local:|direct:)/u, "");
    const allowed = () => {
      try {
        if (deviceId.startsWith("remote:")) {
          return ownerNativeGrant(deviceId.slice(7), {
            projectId,
            workspaceId,
            targetId,
            grant,
          });
        }
        return allowsNative(
          deviceId,
          { workspaceId, scriptName: scriptName ?? `native-${targetId}` },
          projectId,
          targetId,
          grant,
        );
      } catch {
        return false;
      }
    };
    if (!allowed()) throw new Error("NATIVE_TARGET_DENIED");
    return allowed;
  };
}
