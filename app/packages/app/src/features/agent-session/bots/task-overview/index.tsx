import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SelectField } from "@/components/ui/select-field";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { DotMascot } from "../mascot";
import type { Dot, DotChat, DotsData, BotsProject } from "../model";
import { BotsResponsibilityManagement } from "../responsibility-composition";
import { styles } from "./styles";

/** Uses the canonical responsibility model, authorization and lifecycle for each assigned bot. */
export function BotsProjectTaskOverview({
  project,
  data,
  active,
  openPanel,
}: {
  project: BotsProject;
  data: DotsData;
  active: boolean;
  openPanel(kind: "responsibilities", dotId: string, draftId: string): void;
}) {
  const { t } = useTranslation();
  // Tasks come from saved conversations; with none, a card per Bot would only say so again.
  const anyConversation = data.chats.some(
    (entry) =>
      project.dotIds.includes(entry.dotId) && entry.serverId && entry.workspaceId && entry.agentId,
  );
  if (project.dotIds.length && !anyConversation) return null;
  return (
    <SettingsSection title={t("Tasks")}>
      {project.dotIds.length ? (
        project.dotIds.map((dotId) => {
          const dot = data.dots.find((entry) => entry.id === dotId);
          if (!dot) return null;
          const chats = data.chats
            .filter(
              (entry) =>
                entry.dotId === dotId && entry.serverId && entry.workspaceId && entry.agentId,
            )
            .sort((a, b) => b.createdAt - a.createdAt);
          return (
            <BotTaskCard
              key={dotId}
              dot={dot}
              chats={chats}
              project={project}
              data={data}
              active={active}
              openPanel={openPanel}
            />
          );
        })
      ) : (
        <Text style={styles.muted}>{t("Assign a bot to see its tasks")}</Text>
      )}
    </SettingsSection>
  );
}

/** One card per assigned bot: who it is, which conversation feeds it, and that conversation's tasks. */
function BotTaskCard({
  dot,
  chats,
  project,
  data,
  active,
  openPanel,
}: {
  dot: Dot;
  chats: DotChat[];
  project: BotsProject;
  data: DotsData;
  active: boolean;
  openPanel(kind: "responsibilities", dotId: string, draftId: string): void;
}) {
  const { t } = useTranslation();
  const [pickedDraftId, setPickedDraftId] = useState<string | null>(null);
  const chat = chats.find((entry) => entry.draftId === pickedDraftId) ?? chats[0];
  const options = useMemo(
    () =>
      chats.map((entry) => ({
        id: entry.draftId,
        value: entry.draftId,
        label: entry.title.trim() || t("Untitled conversation"),
      })),
    [chats, t],
  );
  const display = useMemo(
    () => ({ label: chat?.title.trim() || t("Untitled conversation") }),
    [chat?.title, t],
  );
  return (
    <View style={styles.card} testID={`bot-project-tasks-${dot.id}`}>
      <View style={styles.cardHeader}>
        <DotMascot identity={dot.id} small />
        <Text style={styles.title} numberOfLines={1}>
          {dot.name.trim() || t("Unnamed bot")}
        </Text>
      </View>
      {chat ? (
        <>
          {chats.length > 1 && (
            <SelectField
              size="sm"
              label={t("Conversation")}
              value={chat.draftId}
              selectedDisplay={display}
              options={options}
              placeholder={t("Choose a conversation")}
              emptyText={t("No conversations")}
              disabled={!active}
              onChange={setPickedDraftId}
            />
          )}
          <BotTasks
            key={chat.draftId}
            chat={chat}
            project={project}
            data={data}
            active={active}
            openPanel={openPanel}
          />
        </>
      ) : (
        <Text style={styles.muted}>{t("No saved agent conversation for this bot")}</Text>
      )}
    </View>
  );
}

function BotTasks({
  chat,
  project,
  data,
  active,
  openPanel,
}: {
  chat: DotChat;
  project: BotsProject;
  data: DotsData;
  active: boolean;
  openPanel(kind: "responsibilities", dotId: string, draftId: string): void;
}) {
  const retained = useRetainedPanelActive();
  const latest = useRef({ active: active && retained, data, project });
  latest.current = { active: active && retained, data, project };
  const current = useCallback(
    () =>
      latest.current.active &&
      latest.current.project.dotIds.includes(chat.dotId) &&
      latest.current.data.chats.some(
        (entry) =>
          entry.dotId === chat.dotId &&
          entry.draftId === chat.draftId &&
          entry.agentId === chat.agentId &&
          entry.workspaceId === chat.workspaceId &&
          entry.serverId === chat.serverId,
      ),
    [chat],
  );
  const manage = useCallback(() => {
    if (current()) openPanel("responsibilities", chat.dotId, chat.draftId);
  }, [current, openPanel, chat.dotId, chat.draftId]);
  const close = useCallback(() => undefined, []);
  const openConversation = useCallback(async () => manage(), [manage]);
  return (
    <View style={styles.section}>
      <BotsResponsibilityManagement
        chat={chat}
        summary
        onManageTasks={manage}
        visible={active && retained}
        current={current}
        onClose={close}
        openConversation={openConversation}
        openConnections={manage}
        openSchedules={manage}
      />
    </View>
  );
}
