import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  SongConnectionAction,
  SongConnectionsRequest,
  SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import type { Dot, DotChat, DotsData } from "../model";
import type { BotsConnectionsTarget } from "./model";
import { useConnectionPresentation } from "./panel-state";
import {
  ConnectionStatus,
  ConnectionPolicies,
  ConnectionFeedback,
  ConnectionRecovery,
  ConnectionServer,
  ConnectionHistory,
  ConnectionAction,
  ConnectionRecords,
} from "./panel-sections";
import { ConnectionStanding } from "./standing-section";
import { BotsSlackAssociation } from "./slack-association";
import { BotAppMemorySection, type BotAppMemoryPorts } from "../memory-source";
import { styles } from "./styles";

export interface BotsConnectionsPanelPorts {
  request(serverId: string, request: SongConnectionsRequest): Promise<SongConnectionsResult>;
  supports(serverId: string): boolean;
  /** Requires the negotiated source-v1 capability and current client implementation. */
  supportsSources?(serverId: string): boolean;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
  }): Promise<boolean>;
  /** Stages exact receipt context in the authorized existing unsent composer; never sends or replays a call. */
  continueConversation?(target: BotsConnectionsTarget, action: SongConnectionAction): Promise<void>;
  /** Opens the existing host Tools owner. Song never accepts endpoints or credentials. */
  manageTools?(serverId: string): void;
  /** ADR-0349: memory from one of these apps, on a computer that keeps it. */
  appMemory?: Pick<BotAppMemoryPorts, "supports" | "request">;
}
function conversationTarget(
  selected: DotChat | undefined,
  dotId: string | undefined,
): BotsConnectionsTarget | null {
  if (!selected?.serverId || !selected.workspaceId || !selected.agentId || !dotId) return null;
  return {
    serverId: selected.serverId,
    workspaceId: selected.workspaceId,
    agentId: selected.agentId,
    dotId,
  };
}
function useRetainedTargets(target: BotsConnectionsTarget | null, active: boolean) {
  const targetKey = target ? JSON.stringify(target) : "";
  const [retained, setRetained] = useState<BotsConnectionsTarget[]>([]);
  useEffect(() => {
    if (target && active)
      setRetained((current) =>
        current.some((entry) => JSON.stringify(entry) === targetKey)
          ? current
          : [...current, target],
      );
  }, [targetKey, active, target]);
  const instances =
    target && active && !retained.some((entry) => JSON.stringify(entry) === targetKey)
      ? [...retained, target]
      : retained;
  return { instances, targetKey };
}
export function BotsConnectionsPanel({
  data,
  chat,
  dot,
  ports,
  onClose,
  onResponsibilities,
  active = true,
}: {
  data: DotsData;
  chat: DotChat | null;
  dot: Dot | null;
  ports: BotsConnectionsPanelPorts;
  onClose(): void;
  onResponsibilities?(target: { dotId: string; draftId: string }): void;
  active?: boolean;
}) {
  const { t } = useTranslation();
  const parentActive = useRetainedPanelActive();
  const panelActive = active && parentActive;
  const [draftId, setDraftId] = useState(chat?.draftId ?? "");
  useEffect(() => {
    if (chat?.draftId) setDraftId(chat.draftId);
  }, [chat?.draftId]);
  const dotId = dot?.id;
  const choices = useMemo(
    () =>
      data.chats.filter(
        (row) => row.dotId === dotId && row.serverId && row.workspaceId && row.agentId,
      ),
    [data.chats, dotId],
  );
  const selected = choices.find((row) => row.draftId === draftId);
  const target = useMemo(() => conversationTarget(selected, dotId), [selected, dotId]);
  // Keep every visited exact target, including its schema disclosure and uncertain decision identity.
  const { instances, targetKey } = useRetainedTargets(target, panelActive);
  const selectedDisplay = useMemo(
    () => ({ label: selected?.title || t("Choose a conversation") }),
    [selected?.title, t],
  );
  const options = useMemo(
    () =>
      choices.map((row) => ({
        id: row.draftId,
        value: row.draftId,
        label: row.title || row.agentId!,
      })),
    [choices],
  );
  const selectConversation = useCallback(
    (value: string) => {
      if (panelActive) setDraftId(value);
    },
    [panelActive],
  );
  const close = useCallback(() => {
    if (panelActive) onClose();
  }, [panelActive, onClose]);
  const openResponsibilities = useCallback(() => {
    if (panelActive && target && selected)
      onResponsibilities?.({ dotId: target.dotId, draftId: selected.draftId });
  }, [panelActive, target, selected, onResponsibilities]);
  return (
    <View
      style={[styles.root, !panelActive && styles.hidden]}
      pointerEvents={panelActive ? "auto" : "none"}
    >
      {onResponsibilities && (
        <>
          <Button
            variant="outline"
            disabled={!panelActive || !target}
            onPress={openResponsibilities}
          >
            {t("Responsibilities")}
          </Button>
          {!target && (
            <Text style={styles.muted}>
              {t("Choose an existing saved conversation for responsibilities")}
            </Text>
          )}
        </>
      )}
      <SelectField
        label={t("Conversation")}
        value={selected?.draftId ?? ""}
        selectedDisplay={selectedDisplay}
        placeholder={t("Choose a conversation")}
        emptyText={t("No linked conversations")}
        options={options}
        disabled={!panelActive}
        onChange={selectConversation}
      />
      {(!target || !ports.supports(target.serverId)) && (
        <Text style={styles.muted}>
          {target
            ? t(
                "Reconnect this computer with Bots connection support. Saved review and exact pending action identities are retained. (SONG_CONNECTIONS_UNAVAILABLE)",
              )
            : t(
                "Prepare and send a Bot conversation on a linked computer before managing its connections.",
              )}
        </Text>
      )}
      {instances.map((entry) => {
        const key = JSON.stringify(entry);
        const selectedInstance = key === targetKey;
        const entryActive = panelActive && selectedInstance && ports.supports(entry.serverId);
        return (
          <RetainedPanelActivity key={key} active={entryActive}>
            <View
              collapsable={false}
              style={!selectedInstance ? styles.hidden : undefined}
              pointerEvents={entryActive ? "auto" : "none"}
            >
              <ConnectionsContent target={entry} ports={ports} active={entryActive} />
            </View>
          </RetainedPanelActivity>
        );
      })}
      {dot?.computerBinding?.serverId && (
        <BotsSlackAssociation
          key={`${dot.computerBinding.serverId}:${dot.id}`}
          serverId={dot.computerBinding.serverId}
          data={data}
          dot={dot}
        />
      )}
      <Button variant="ghost" disabled={!panelActive} onPress={close}>
        {t("Close")}
      </Button>
    </View>
  );
}
function ConnectionsContent({
  target,
  ports,
  active,
}: {
  target: BotsConnectionsTarget;
  ports: BotsConnectionsPanelPorts;
  active: boolean;
}) {
  const { t } = useTranslation();
  const view = useConnectionPresentation(target, ports, active);
  const { appMemory, request } = ports;
  const memoryPorts = useMemo(
    () => (appMemory ? { ...appMemory, connections: request } : null),
    [appMemory, request],
  );
  return (
    <View style={styles.root}>
      <ConnectionStatus view={view} />
      <ConnectionPolicies view={view} />
      <ConnectionFeedback view={view} />
      <ConnectionRecovery view={view} />
      {/* Apps connect once in the computer's Connections page; this panel governs this
          conversation's tool switches, not a second app catalogue. */}
      {ports.manageTools && (
        <View style={styles.section}>
          <Text style={styles.title}>{t("botsActions.apps")}</Text>
          <Button
            size="sm"
            variant="outline"
            disabled={!active}
            onPress={() => ports.manageTools?.(target.serverId)}
          >
            {t("botsActions.setUpInTools")}
          </Button>
        </View>
      )}
      <ConnectionServer view={view} />
      {memoryPorts?.supports(target.serverId) ? (
        <BotAppMemorySection
          key={JSON.stringify(target)}
          target={target}
          catalog={view.state.catalog}
          ports={memoryPorts}
          confirm={ports.confirm}
          active={active}
        />
      ) : null}
      <ConnectionStanding view={view} />
      <ConnectionHistory view={view} />
      <ConnectionAction view={view} />
      <ConnectionRecords view={view} />
    </View>
  );
}
