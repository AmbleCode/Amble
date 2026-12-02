import type { ServerInfoStatusPayload } from "../../../server/messages.js";

interface NativeDevelopmentSession {
  allowsConnectedBuild(): boolean;
  allowsNativeDevelopment(publish?: boolean): boolean;
}

/**
 * The native build flags server_info advertises. Each follows the composed service and the
 * session's authority, so a host without native development tells the app so.
 */
export function nativeDevelopmentServerFeatures(input: {
  session: NativeDevelopmentSession;
  connectedBuild: unknown;
  nativeDevelopment: { supportsArtifactExport?: boolean } | undefined;
  nativePreview:
    | {
        supportsRuntimeConsole?: boolean;
        supportsBuildTimeline?: boolean;
        supportsFlutter?: boolean;
      }
    | undefined;
}): Partial<NonNullable<ServerInfoStatusPayload["features"]>> {
  const { session, connectedBuild, nativeDevelopment, nativePreview } = input;
  const connected = session.allowsConnectedBuild();
  return {
    ...(connectedBuild && connected ? { connectedBuildLiveSync: true } : {}),
    ...(nativeDevelopment && session.allowsNativeDevelopment()
      ? { nativeBuildReadiness: true }
      : {}),
    ...(nativeDevelopment?.supportsArtifactExport && session.allowsNativeDevelopment(true)
      ? { nativeArtifactExport: true }
      : {}),
    ...(nativePreview?.supportsRuntimeConsole === true && connected
      ? { nativeRuntimeConsole: true }
      : {}),
    ...(nativePreview?.supportsBuildTimeline === true && connected
      ? { nativeBuildTimeline: true }
      : {}),
    ...(nativePreview?.supportsFlutter === true && connected ? { nativeFlutter: true } : {}),
  };
}
