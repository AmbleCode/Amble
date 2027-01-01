import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import MonitorPlay from "lucide-react-native/icons/monitor-play";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { NativePreviewSheet } from "@/features/app-development/app-preview";
import { useBrowserStore } from "@/desktop/browser/store";
import { usePaneContext } from "@/panels/pane-context";
import { useWorkspace } from "@/stores/session-store-hooks";
import { AgentControlCard } from "../agent-control-card";
import { previewDeviceName } from "./device-name";
import { useAgentRunning, type AgentAppView } from "./use-agent-app-view";

const ThemedMonitorPlay = withUnistyles(MonitorPlay);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const placeholder = <ThemedMonitorPlay size={20} uniProps={mutedIcon} />;

/** The host's name for the preview a client opened without its own id. */
const DEFAULT_PREVIEW = "default";

interface AgentAppPreviewProps {
  serverId: string;
  agentId: string;
  view: AgentAppView | null;
}

/**
 * The preview an agent is driving, above its composer. It only reports: Stop stays the composer's
 * own, and hiding it lasts until the run ends.
 */
export function AgentAppPreview(props: AgentAppPreviewProps) {
  return <ConnectedPreview key={`${props.serverId}:${props.agentId}`} {...props} />;
}

function ConnectedPreview({ serverId, agentId, view }: AgentAppPreviewProps) {
  const running = useAgentRunning(serverId, agentId);
  const [hidden, setHidden] = useState(false);
  const hide = useCallback(() => setHidden(true), []);
  useEffect(() => {
    if (!running) setHidden(false);
  }, [running]);
  // The sheet stays open after the agent moves on; the person closes it.
  const [sheet, setSheet] = useState(false);
  const openSheet = useCallback(() => setSheet(true), []);
  const closeSheet = useCallback(() => setSheet(false), []);
  const { workspace: ref } = usePaneContext();
  const projectId = useWorkspace(ref.serverId, ref.workspaceId)?.projectId;

  return (
    <>
      {view && !hidden ? (
        <PreviewCard view={view} onHide={hide} onOpenSheet={projectId ? openSheet : undefined} />
      ) : null}
      {sheet && projectId ? (
        <NativePreviewSheet
          visible
          onClose={closeSheet}
          serverId={ref.serverId}
          workspaceId={ref.workspaceId}
          projectId={projectId}
        />
      ) : null}
    </>
  );
}

function PreviewCard({
  view,
  onHide,
  onOpenSheet,
}: {
  view: AgentAppView;
  onHide(): void;
  onOpenSheet?: () => void;
}) {
  const { t } = useTranslation();
  const { openTab } = usePaneContext();
  const { kind, id, platform, frame, paused } = view;
  // Only the device that holds a web preview's tab can show it.
  const hasTab = useBrowserStore((state) => kind === "web" && Boolean(state.browsersById[id]));
  const device = previewDeviceName(platform, view.device);
  const openNative = useCallback(
    () => openTab({ kind: "native_preview", previewId: id }),
    [id, openTab],
  );
  const openWeb = useCallback(() => openTab({ kind: "browser", browserId: id }), [id, openTab]);
  let open: (() => void) | undefined;
  if (kind === "web") open = hasTab ? openWeb : undefined;
  else open = id === DEFAULT_PREVIEW ? onOpenSheet : openNative;

  return (
    <AgentControlCard
      testID="agent-app-preview"
      title={device ? t("agentAppPreview.titleOn", { device }) : t("agentAppPreview.title")}
      note={t(paused === "secret" ? "agentAppPreview.secret" : "agentAppPreview.noPicture")}
      frame={frame}
      placeholder={placeholder}
      onOpen={open}
      openLabel={t("agentAppPreview.open")}
      pictureLabel={t("agentAppPreview.openPreview")}
      hideLabel={t("agentAppPreview.hide")}
      onHide={onHide}
    />
  );
}
