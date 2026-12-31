// Mute for the chat shown: Amble's own per-chat notification choices, behind a bell in the header.
import Bell from "lucide-react-native/icons/bell";
import BellOff from "lucide-react-native/icons/bell-off";
import { useMemo } from "react";
import { withUnistyles } from "react-native-unistyles";
import { controlIconSize } from "@/components/ui/control-geometry";
import { MenuRoot, MenuSurface, MenuTrigger } from "@/components/ui/menu";
import {
  AgentNotificationMenuTrigger,
  useAgentNotificationMenuPages,
} from "@/features/navigation/notifications/agent-notifications-menu";
import { useAgentMute } from "@/features/navigation/notifications/use-agent-mute";
import type { Theme } from "@/styles/theme";
import { useBotsStrings } from "../kit/strings";

const ThemedBell = withUnistyles(Bell);
const ThemedBellOff = withUnistyles(BellOff);
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const BUTTON = { padding: 8 };

export function ChatNotifications({ serverId, agentId }: { serverId: string; agentId: string }) {
  const { t } = useBotsStrings();
  const { muted: silenced } = useAgentMute(serverId, agentId);
  const target = useMemo(() => ({ serverId, agentId }), [serverId, agentId]);
  const pages = useAgentNotificationMenuPages(target);
  const Icon = silenced ? ThemedBellOff : ThemedBell;
  return (
    <MenuRoot compactMode="sheet">
      <MenuTrigger
        accessibilityRole="button"
        accessibilityLabel={t("Notifications")}
        style={BUTTON}
        testID="bots-next-chat-notifications"
      >
        <Icon size={controlIconSize.sm} uniProps={muted} />
      </MenuTrigger>
      <MenuSurface sheetTitle={t("Notifications")} width={240} pages={pages}>
        <AgentNotificationMenuTrigger serverId={serverId} agentId={agentId} />
      </MenuSurface>
    </MenuRoot>
  );
}
