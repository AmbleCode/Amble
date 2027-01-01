import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Monitor from "lucide-react-native/icons/monitor";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { AgentControlCard } from "../agent-control-card";
import {
  useAgentDesktopView,
  useAgentRunning,
  type AgentDesktopView,
} from "./use-agent-desktop-view";

const ThemedMonitor = withUnistyles(Monitor);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const placeholder = <ThemedMonitor size={20} uniProps={mutedIcon} />;

interface AgentDesktopPreviewProps {
  serverId: string;
  agentId: string;
}

/**
 * The live picture of the computer an agent is controlling, above its composer. Pressing it opens
 * Remote Desktop, view only. Stop stays the control pill's. Hiding it lasts until the run ends.
 */
export function AgentDesktopPreview({ serverId, agentId }: AgentDesktopPreviewProps) {
  return <ConnectedPreview key={`${serverId}:${agentId}`} serverId={serverId} agentId={agentId} />;
}

function ConnectedPreview({ serverId, agentId }: AgentDesktopPreviewProps) {
  const running = useAgentRunning(serverId, agentId);
  const view = useAgentDesktopView(serverId, agentId);
  const [hidden, setHidden] = useState(false);
  const hide = useCallback(() => setHidden(true), []);
  useEffect(() => {
    if (!running) setHidden(false);
  }, [running]);
  if (!view || hidden) return null;
  return <PreviewCard serverId={serverId} agentId={agentId} view={view} onHide={hide} />;
}

function PreviewCard({
  serverId,
  agentId,
  view,
  onHide,
}: AgentDesktopPreviewProps & { view: AgentDesktopView; onHide(): void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { app, screenId, frame, paused } = view;
  const open = useCallback(
    () =>
      router.push({
        pathname: "/remote-desktop",
        params: {
          serverId,
          open: "desktop",
          watch: agentId,
          ...(screenId ? { screenId } : {}),
        },
      }),
    [agentId, router, screenId, serverId],
  );
  return (
    <AgentControlCard
      testID="agent-desktop-preview"
      title={t("agentDesktopPreview.title", { app })}
      note={t(paused === "locked" ? "agentDesktopPreview.locked" : "agentDesktopPreview.noPicture")}
      frame={frame}
      placeholder={placeholder}
      onOpen={open}
      openLabel={t("agentDesktopPreview.watch")}
      pictureLabel={t("agentDesktopPreview.open")}
      hideLabel={t("agentDesktopPreview.hide")}
      onHide={onHide}
    />
  );
}
