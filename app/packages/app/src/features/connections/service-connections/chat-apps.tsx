import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { SettingsSubpageOverview, useSettingsSubpages } from "@/components/settings/subpage";
import { useExternalBots } from "@/features/agent-session/bots/external-connector";
import { useA2APeers } from "@/features/chat-agents/a2a-channel";
import { ChannelAgentSection } from "@/features/chat-agents/channel-agent";
import { ChatAppsOfflineNotice } from "@/features/chat-agents/offline-notice";
import { SlackAgentSection } from "@/features/chat-agents/slack-agent";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";

/** "Amble in your chat apps": the overview rows, and the page of whichever one is open. */
export function ChatAppsSection({ serverId }: { serverId: string | null }) {
  const { t } = useTranslation();
  const { openId } = useSettingsSubpages();
  const online = useHostRuntimeIsConnected(serverId ?? "");
  const channels = useHostFeature(serverId, "channelAgents");
  const peers = useA2APeers(serverId);
  const bots = useExternalBots(serverId);
  const overview = openId === null;
  return (
    <SettingsSection
      title={t("serviceConnections.sections.chatApps")}
      testID="chat-apps-section"
      heading={overview}
      subtitle={overview ? t("chatApps.onThisComputer") : undefined}
    >
      {overview && !online && channels ? <ChatAppsOfflineNotice /> : null}
      <SlackAgentSection serverId={serverId} />
      <ChannelAgentSection serverId={serverId} />
      {peers || bots ? (
        <SettingsSubpageOverview>
          <SettingsCard testID="chat-apps-agents">
            {peers?.row}
            {bots?.row}
          </SettingsCard>
        </SettingsSubpageOverview>
      ) : null}
      {peers?.page}
      {bots?.page}
    </SettingsSection>
  );
}
