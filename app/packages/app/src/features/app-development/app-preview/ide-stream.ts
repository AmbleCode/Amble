import { getDesktopHost } from "@/desktop/host";
import type { RemoteStudioBridge } from "./contracts";
import { createDesktopIdeStreamBridge } from "./ide-stream-desktop";
import { createHostedRenderedStudioBridge } from "./hosted-rendered-bridge";
import { mayUseHostedRendered } from "./hosted-rtc-capability";

/** Reserved preview target the host maps to the project's embedded IDE. */
export const IDE_STREAM_SCRIPT = "amble-ide";
export const IDE_STREAM_VIEWPORT = { width: 1600, height: 900 } as const;

let bridge: RemoteStudioBridge | undefined;
/**
 * One shared rendered viewer owner for the IDE. Each hosted bridge registers a
 * permanent cleanup, so tabs reuse this instance rather than creating their own.
 * A newer IDE view replaces the previous one's lease.
 */
export function getIdeStreamBridge(): RemoteStudioBridge {
  const desktop = getDesktopHost()?.extensions?.vscodiumRemote;
  return (bridge ??= desktop
    ? createDesktopIdeStreamBridge(desktop)
    : createHostedRenderedStudioBridge());
}

/** The host advertises IDE streaming and rendered previews on this connection. */
export function mayStreamIde(
  client: {
    isConnected: boolean;
    getLastServerInfoMessage(): {
      features?: { previewRendered?: boolean; previewRenderedIde?: boolean };
    } | null;
  } | null,
): boolean {
  return (
    mayUseHostedRendered(client) &&
    client?.getLastServerInfoMessage()?.features?.previewRenderedIde === true
  );
}
