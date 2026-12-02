import { useCallback, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { styles } from "../styles";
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
  if (state.phase !== "unavailable") return null;
  return (
    <View style={styles.hostSyncNotice}>
      <Text style={styles.muted}>{name}</Text>
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {t(UNAVAILABLE_TEXT)}
      </Text>
      {state.detail ? <Text style={styles.muted}>{state.detail}</Text> : null}
      <View style={styles.row}>
        <Button size="sm" variant="outline" onPress={refresh}>
          {t("botsActions.tryAgain")}
        </Button>
      </View>
    </View>
  );
}

function HostRow({ serverId, name }: { serverId: string; name: string }) {
  const link = useHostLinks((state) => state.links[serverId]);
  if (link?.kind !== "linked") return null;
  return (
    <View testID={`song-host-link-${serverId}`}>
      <LinkedControls controller={link.controller} name={name} />
    </View>
  );
}

/** Bots sync problems that need the person, per connected computer. Renders nothing when all is well. */
export function BotsHostSync() {
  const hosts = useHosts();
  if (hosts.length === 0) return null;
  return (
    <View testID="song-host-sync">
      {hosts.map((host) => (
        <HostRow key={host.serverId} serverId={host.serverId} name={hostDisplayName(host)} />
      ))}
    </View>
  );
}
