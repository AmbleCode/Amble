import { useCallback, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SidebarCallout, type SidebarCalloutAction } from "@/components/sidebar-callout";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { useHostLinks, type HostSyncController } from "./links";

const UNAVAILABLE_TEXT =
  "Can't reach this computer right now. Your changes are saved on this device and will sync when it's back.";

/**
 * Shown only when a linked computer needs a decision or a retry. A healthy, offline, still-checking or
 * not-yet-updated computer shows nothing: Bots keep working on this device either way.
 */
function LinkedControls({ controller, name }: { controller: HostSyncController; name: string }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const refresh = useCallback(() => {
    void controller.refresh();
  }, [controller]);
  // The request's own words are for whoever asks for them, not the main text.
  const [detailsShown, setDetailsShown] = useState(false);
  const toggleDetails = useCallback(() => setDetailsShown((shown) => !shown), []);
  if (state.phase !== "unavailable") return null;
  const actions: SidebarCalloutAction[] = [{ label: t("botsActions.tryAgain"), onPress: refresh }];
  if (state.detail) actions.push({ label: t("rootError.details"), onPress: toggleDetails });
  const message = t(UNAVAILABLE_TEXT);
  return (
    <SidebarCallout
      variant="error"
      title={name}
      description={detailsShown && state.detail ? `${message}\n\n${state.detail}` : message}
      actions={actions}
      testID="bot-host-notice"
    />
  );
}

function HostRow({ serverId, name }: { serverId: string; name: string }) {
  const link = useHostLinks((state) => state.links[serverId]);
  if (link?.kind !== "linked") return null;
  return (
    <View testID={`bot-host-link-${serverId}`}>
      <LinkedControls controller={link.controller} name={name} />
    </View>
  );
}

/** Bots sync problems that need the person, per connected computer. Renders nothing when all is well. */
export function BotsHostSync() {
  const hosts = useHosts();
  if (hosts.length === 0) return null;
  return (
    <View testID="bot-host-sync">
      {hosts.map((host) => (
        <HostRow key={host.serverId} serverId={host.serverId} name={hostDisplayName(host)} />
      ))}
    </View>
  );
}
