import { useMemo } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  DesktopSurfaceEntry,
  type AutoOpenTarget,
} from "@/features/remote-desktop/whole-desktop/surface";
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
    return undefined;
  }, [open, sourceId, screenId]);
  // Computer screens and saved apps do not require a project workspace.
  return (
    <DesktopSurfaceEntry
      key={`${serverId ?? ""}:${open ?? ""}:${sourceId ?? ""}:${screenId ?? ""}:${watch ?? ""}`}
      serverId={typeof serverId === "string" ? serverId : ""}
      autoOpen={autoOpen}
      watchAgentId={typeof watch === "string" ? watch : undefined}
    />
  );
}
