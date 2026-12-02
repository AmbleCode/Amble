import { useEffect } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeSnapshot,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { styles } from "../styles";

/** Demand the existing authorized directory only while Music is visible. */
export function BotsHostDirectory({ active }: { active: boolean }) {
  const hosts = useHosts();
  const { t } = useTranslation();
  if (!active) return null;
  return (
    <View>
      {!hosts.length && (
        <Text style={styles.muted}>{t("Connect a computer in Projects first.")}</Text>
      )}
      {hosts.map((host) => (
        <HostDirectory
          key={host.serverId}
          serverId={host.serverId}
          label={hostDisplayName(host)}
          active={active}
        />
      ))}
    </View>
  );
}

function HostDirectory({
  serverId,
  label,
  active,
}: {
  serverId: string;
  label: string;
  active: boolean;
}) {
  const { t } = useTranslation();
  const runtime = useHostRuntimeSnapshot(serverId);
  const session = useSessionStore((state) => state.sessions[serverId]);
  const online = isHostRuntimeConnected(runtime);
  const info = session?.client === runtime?.client ? session?.serverInfo : null;
  const owner = info?.permissions?.includes("daemon.manage") === true;
  const supported = info?.features?.songCreation === true;
  useEffect(() => {
    if (active && online && owner && supported)
      return getHostRuntimeStore().acquireDirectoryDemand(serverId);
  }, [active, online, owner, supported, serverId]);
  if (!active) return null;
  let message: string;
  if (!online) message = "Computer offline. Reconnect to load Bots conversations.";
  else if (!info || !info.permissions) message = "Checking Bots access…";
  else if (!owner) return null;
  else if (!supported)
    message =
      "Bots discovery is unavailable on this host. Update Amble on the computer. (SONG_SPECIALISTS_UNAVAILABLE)";
  else if (runtime?.agentDirectoryError)
    message =
      "Bots conversations could not be loaded. Reconnect the computer and try again. (DOTS_CHAT_UNAVAILABLE)";
  else if (runtime?.agentDirectoryStatus !== "ready") message = "Loading Bots conversations…";
  else {
    const found = [...(session?.agents.values() ?? [])].some(
      (agent) =>
        !!agent.workspaceId && !agent.archivedAt && !!readSongAgentDescriptor(agent.labels),
    );
    if (found || info.features?.songBotSync === true) return null;
    message =
      "No discoverable Bots conversations on this computer. Private bots saved only on another device are not synced.";
  }
  return (
    <Text accessibilityLiveRegion="polite" style={styles.muted}>
      {label}: {t(message)}
    </Text>
  );
}
