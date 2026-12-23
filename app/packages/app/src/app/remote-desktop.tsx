import { useMemo } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { WindowControlsStrip } from "@/components/desktop/window-controls-strip";
import {
  DesktopSurfaceEntry,
  type AutoOpenTarget,
} from "@/features/remote-desktop/whole-desktop/surface";
const FILL = { flex: 1, minHeight: 0 } as const;

export default function RemoteDesktopRoute() {
  const { serverId, open, sourceId, screenId, watch } = useLocalSearchParams<{
    serverId?: string;
    open?: string;
    sourceId?: string;
    screenId?: string;
    /** Opened from a chat to watch this agent's computer use. */
    watch?: string;
  }>();
  const autoOpen = useMemo<AutoOpenTarget | undefined>(() => {
    if (open === "host-app" && typeof sourceId === "string") return { kind: "host-app", sourceId };
    if (open === "desktop")
      return { kind: "desktop", ...(typeof screenId === "string" ? { screenId } : {}) };
    // A bare screenId (a deep link) never opens anything: the screen offers it for one tap.
    return undefined;
  }, [open, sourceId, screenId]);
  // Computer screens and saved apps do not require a project workspace.
  return (
    <View style={FILL}>
      <WindowControlsStrip testID="remote-desktop-window-strip" />
      <DesktopSurfaceEntry
        key={`${serverId ?? ""}:${open ?? ""}:${sourceId ?? ""}:${screenId ?? ""}:${watch ?? ""}`}
        serverId={typeof serverId === "string" ? serverId : ""}
        autoOpen={autoOpen}
        watchAgentId={typeof watch === "string" ? watch : undefined}
        linkedScreenId={open === undefined && typeof screenId === "string" ? screenId : undefined}
      />
    </View>
  );
}
