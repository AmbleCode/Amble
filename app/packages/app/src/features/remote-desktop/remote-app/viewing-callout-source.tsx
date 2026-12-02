import { useEffect } from "react";
import { useSidebarCallouts } from "@/contexts/sidebar-callout-context";
import {
  remoteViewingCalloutText,
  useRemoteViewingStatus,
  type RemoteViewingSession,
} from "./viewing-store";

export const REMOTE_VIEWING_CALLOUT_ID = "remote-viewing";

/**
 * Sidebar note shown while a remote-app session is live (App Review 2.5.14).
 * Non-dismissible: it is an indication, not a notification. Mounted once in the
 * app shell next to the other callout sources.
 */
export function RemoteViewingCalloutSource() {
  const callouts = useSidebarCallouts();
  const viewers = useRemoteViewingStatus((state) => state.viewers);
  const primary: RemoteViewingSession | undefined = viewers[0];

  useEffect(() => {
    if (!primary) return;
    const text = remoteViewingCalloutText(primary);
    return callouts.show({
      id: REMOTE_VIEWING_CALLOUT_ID,
      title: text.title,
      description: text.description,
      priority: 100,
      dismissible: false,
      testID: "remote-viewing-callout",
    });
  }, [callouts, primary]);

  return null;
}
