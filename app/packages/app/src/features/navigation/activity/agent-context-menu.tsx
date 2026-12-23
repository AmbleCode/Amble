import { useCallback, useMemo, type ComponentProps, type KeyboardEvent } from "react";
import Archive from "lucide-react-native/icons/archive";
import Circle from "lucide-react-native/icons/circle";
import Copy from "lucide-react-native/icons/copy";
import ExternalLink from "lucide-react-native/icons/external-link";
import Pencil from "lucide-react-native/icons/pencil";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import { withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuHint,
  ContextMenuSeparator,
  ContextMenuTrigger,
  useContextMenu,
} from "@/components/ui/context-menu";
import type { Theme } from "@/styles/theme";
import { isWeb } from "@/constants/platform";
import {
  AgentNotificationMenuTrigger,
  useAgentNotificationMenuPages,
} from "@/features/navigation/notifications";
import { useHostFeature } from "@/runtime/host-features";
import type { ActivityItem } from "./model";
import type { ActivityAgentAction } from "./agent-actions";

const ThemedCopy = withUnistyles(Copy);
const ThemedPencil = withUnistyles(Pencil);
const ThemedRotateCw = withUnistyles(RotateCw);
const ThemedArchive = withUnistyles(Archive);
const ThemedExternalLink = withUnistyles(ExternalLink);
const ThemedCircle = withUnistyles(Circle);
const iconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const copyIcon = <ThemedCopy size={16} uniProps={iconColor} />;
const renameIcon = <ThemedPencil size={16} uniProps={iconColor} />;
const reloadIcon = <ThemedRotateCw size={16} uniProps={iconColor} />;
const archiveIcon = <ThemedArchive size={16} uniProps={iconColor} />;
const exportIcon = <ThemedExternalLink size={16} uniProps={iconColor} />;
const markUnreadIcon = <ThemedCircle size={16} uniProps={iconColor} />;

type TriggerProps = ComponentProps<typeof ContextMenuTrigger>;
type Props = TriggerProps & {
  item: ActivityItem;
  onAction: (item: ActivityItem, action: ActivityAgentAction) => void;
};

export function ActivityAgentContextMenu({ item, onAction, ...triggerProps }: Props) {
  const { t } = useTranslation();
  const supportsMarkUnread = useHostFeature(item.serverId, "agentMarkUnread");
  const notificationPages = useAgentNotificationMenuPages({
    serverId: item.serverId,
    agentId: item.agentId,
  });
  const agentIdHint = useMemo(
    () => <ContextMenuHint>{item.agentId.slice(0, 7)}</ContextMenuHint>,
    [item.agentId],
  );
  const copyResume = useCallback(() => onAction(item, "copy-resume-command"), [item, onAction]);
  const copyId = useCallback(() => onAction(item, "copy-agent-id"), [item, onAction]);
  const rename = useCallback(() => onAction(item, "rename"), [item, onAction]);
  const exportRow = useCallback(() => onAction(item, "export-chat"), [item, onAction]);
  const reload = useCallback(() => onAction(item, "reload"), [item, onAction]);
  const archive = useCallback(() => onAction(item, "archive"), [item, onAction]);
  const markUnread = useCallback(() => onAction(item, "mark-unread"), [item, onAction]);
  return (
    <ContextMenu compactMode={isWeb ? "popover" : "sheet"}>
      <AgentRowTrigger {...triggerProps} />
      <ContextMenuContent
        testID="activity-agent-menu"
        sheetTitle={item.title ?? t("agentList.fallbackTitle")}
        pages={notificationPages}
      >
        <ContextMenuItem onSelect={copyResume} leading={copyIcon}>
          {t("workspace.tabs.menu.copyResumeCommand")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={copyId} trailing={agentIdHint} leading={copyIcon}>
          {t("workspace.tabs.menu.copyAgentId")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={rename} leading={renameIcon}>
          {t("workspace.tabs.menu.rename")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={exportRow} leading={exportIcon}>
          {t("chatExport.action")}
        </ContextMenuItem>
        {supportsMarkUnread ? (
          <ContextMenuItem onSelect={markUnread} leading={markUnreadIcon}>
            {t("sidebar.workspace.actions.markAsUnread")}
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator />
        <AgentNotificationMenuTrigger
          serverId={item.serverId}
          agentId={item.agentId}
          testID="activity-agent-notifications"
        />
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={reload} leading={reloadIcon}>
          {t("workspace.tabs.menu.reloadAgent")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={archive} leading={archiveIcon}>
          {t("workspace.tabs.menu.archiveAgent")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

function AgentRowTrigger(props: TriggerProps) {
  const menu = useContextMenu();
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      menu.setAnchorRect({ x: rect.left, y: rect.bottom, width: 0, height: 0 });
      menu.setOpen(true);
    },
    [menu],
  );
  return <ContextMenuTrigger {...props} {...{ onKeyDown }} />;
}
