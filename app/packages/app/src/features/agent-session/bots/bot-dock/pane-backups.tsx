import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BackupsSection } from "../bot-panel/backups-section";
import { BotSettingsGroupTitle } from "../bot-settings-pane";
import {
  usePanelSections,
  type BotPanelActions,
  type BotPanelContainerProps,
} from "./connected-bot-panel";
import { useBotPanelSources } from "./use-bot-panel-sources";

/** The open chat's backup list for automatic switching, in Bot settings. The host honours it. */
export function ConnectedBotBackups({
  serverId,
  agentId,
  active,
  compact,
  ...panel
}: Pick<BotPanelContainerProps, "dot" | "data" | "chat" | "hostLabel" | "compact"> & {
  actions: Pick<BotPanelActions, "openChat" | "deleteChat">;
  serverId: string;
  agentId: string;
  active: boolean;
}) {
  const { t } = useTranslation();
  const sources = useBotPanelSources({ serverId, agentId, active });
  const { backups, toggleBackup, moveBackup } = usePanelSections({ ...panel, sources, compact });
  const [now] = useState(Date.now);
  // A computer without Routing has no list to show or save.
  if (!sources.agent || backups.mode === "unavailable") return null;
  return (
    <>
      <BotSettingsGroupTitle>{t("Backups")}</BotSettingsGroupTitle>
      <BackupsSection
        backups={backups}
        compact={compact}
        now={now}
        onToggleEntry={toggleBackup}
        onMoveEntry={moveBackup}
      />
    </>
  );
}
