import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/shallow";
import { useSidebarCallouts } from "@/contexts/sidebar-callout-context";
import { useSessionStore } from "@/stores/session-store";

/**
 * Tells the owner that their computer turned away an older app over the relay. The dismissal is
 * remembered per computer, so an old app that keeps retrying does not bring the note back.
 */
export function OlderRelayDeviceCalloutSource() {
  const serverIds = useSessionStore(
    useShallow((state) =>
      Object.keys(state.sessions).filter(
        (id) => state.sessions[id]?.serverInfo?.features?.relayOlderDeviceRefused === true,
      ),
    ),
  );
  const callouts = useSidebarCallouts();
  const { t } = useTranslation();

  useEffect(() => {
    const removals = serverIds.map((serverId) =>
      callouts.show({
        id: `older-relay-device:${serverId}`,
        dismissalKey: `older-relay-device:${serverId}`,
        title: t("sidebarCallout.olderRelayDevice.title"),
        description: t("sidebarCallout.olderRelayDevice.description"),
        testID: "older-relay-device-callout",
      }),
    );
    return () => {
      for (const remove of removals) remove();
    };
  }, [callouts, serverIds, t]);

  return null;
}
