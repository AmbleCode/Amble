import { useCallback, useMemo } from "react";
import type { Dot, DotChat, DotsData } from "../model";
import { dotsRepository as repository } from "../device-store";
import { setComputerBinding } from "../actions";
import {
  requestBotsComputer,
  requestBotsComputerPolicy,
  requestBotsComputerAutoReview,
  supportsBotsComputer,
} from "../host-capabilities";
import { BotsComputerAutomationPanel } from "./automation-panel";
import { BotsComputerSettings } from "./computer-settings";
import { BotDataMoveRows } from "../computer-move/bot-data-rows";
import { BotComputerEraseRow } from "../computer-erase/erase-row";
import { effectiveComputerBinding, resolveDotComputerServerId } from "./resolve-computer";
import { createBotComputerRulesPort } from "./rules-port";
import type { BotComputerRulesPort } from "./rules-model";
import { createBotAutoReviewPort, type BotAutoReviewPort } from "./autoreview-model";
import type { router } from "expo-router";
import { buildSessionsRoute } from "@/utils/host-routes";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { BotComputerRules } from "./rules-editor";
import { BotAutoReview } from "./auto-review";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { styles } from "../styles";
import { botsComputerSettingsKeys } from "./computer-pane-keys";
import type { BotsCompanionView } from "./companion-view";

const botsComputerPorts = { supports: supportsBotsComputer, request: requestBotsComputer };

/**
 * Wires the Bot's computer settings to the saved Bots data and host requests, for the Computer
 * section of the Bot settings sidebar. It owns nothing the old standalone panel did not: the saved
 * computer destination (`setComputerBinding`), the exact conversation for automation and rules
 * (the open chat, else the newest), and the history link.
 */
export function BotComputerSettingsHost({
  dot,
  chat,
  data,
  saveBots,
  leaveToRoute,
  close,
  section,
  onOpenCompanion,
}: {
  dot: Dot;
  /** The open conversation, or the Bot's newest; null when the Bot has none. */
  chat: DotChat | null;
  data: DotsData;
  saveBots(): Promise<void>;
  leaveToRoute(destination: Parameters<typeof router.push>[0]): Promise<void>;
  close(): void;
  section?: "rules" | "runtime";
  onOpenCompanion?(view: BotsCompanionView): void;
}) {
  const active = useRetainedPanelActive();
  const { t } = useTranslation();
  const dotId = dot.id;
  const getDot = useCallback(
    () => repository.getSnapshot().data.dots.find((entry) => entry.id === dotId) ?? null,
    [dotId],
  );
  const getChats = useCallback(() => repository.getSnapshot().data.chats, []);
  const changeComputer = useCallback(
    (binding: Parameters<typeof setComputerBinding>[2]) => {
      repository.change((current) => setComputerBinding(current, dotId, binding));
    },
    [dotId],
  );
  const openHistory = useCallback(() => {
    void leaveToRoute(buildSessionsRoute());
  }, [leaveToRoute]);
  const automationTarget = useMemo(
    () =>
      dot.computerBinding &&
      chat?.agentId &&
      chat.workspaceId &&
      chat.serverId === dot.computerBinding.serverId &&
      chat.workspaceId === dot.computerBinding.workspaceId
        ? {
            serverId: chat.serverId,
            workspaceId: chat.workspaceId,
            agentId: chat.agentId,
            dotId: dot.id,
          }
        : null,
    [dot, chat],
  );
  // ADR-0173: the Owner's computer rules for this conversation's Bot; hidden without a saved computer.
  const rulesPorts = useMemo(
    () =>
      automationTarget
        ? {
            serverId: automationTarget.serverId,
            port: createBotComputerRulesPort(automationTarget, (request) =>
              requestBotsComputerPolicy(automationTarget.serverId, request),
            ),
          }
        : null,
    [automationTarget],
  );
  const rulesPort = useCallback(
    (serverId: string): BotComputerRulesPort | null =>
      rulesPorts && rulesPorts.serverId === serverId && supportsBotsComputer(serverId)
        ? rulesPorts.port
        : null,
    [rulesPorts],
  );
  // ADR-0338: the Owner's auto-review setting for this computer; Manual by default, hidden when the host cannot answer.
  const autoReviewPorts = useMemo(
    () =>
      automationTarget
        ? {
            serverId: automationTarget.serverId,
            port: createBotAutoReviewPort(automationTarget, (request) =>
              requestBotsComputerAutoReview(automationTarget.serverId, request),
            ),
          }
        : null,
    [automationTarget],
  );
  const autoReviewPort = useCallback(
    (serverId: string): BotAutoReviewPort | null =>
      autoReviewPorts && autoReviewPorts.serverId === serverId && supportsBotsComputer(serverId)
        ? autoReviewPorts.port
        : null,
    [autoReviewPorts],
  );
  const resolvedServerId = resolveDotComputerServerId(dot, data.chats, data.runsOn);
  const effectiveSource = effectiveComputerBinding(dot, resolvedServerId)?.source;
  const browserId = effectiveSource?.kind === "device-browser" ? effectiveSource.browserId : null;
  const hostBrowser = effectiveSource?.kind === "host-browser";
  const automation = useMemo(
    () => (
      <BotsComputerAutomationPanel
        target={automationTarget}
        browserId={browserId}
        hostBrowser={hostBrowser}
        ports={botsComputerPorts}
      />
    ),
    [automationTarget, browserId, hostBrowser],
  );
  if (section === "rules") {
    // The host reads and saves rules through a saved chat; without one, say how to get there.
    if (!resolvedServerId || !automationTarget) {
      return (
        <View style={styles.section} testID="bot-settings-rules">
          <Text accessibilityRole="header" style={styles.title}>
            {t("Computer rules")}
          </Text>
          <Text style={styles.muted}>{t(botsComputerSettingsKeys.startChat)}</Text>
        </View>
      );
    }
    return (
      <>
        <BotComputerRules dotId={dotId} port={rulesPort(resolvedServerId)} active={active} />
        <BotAutoReview
          serverId={resolvedServerId}
          port={autoReviewPort(resolvedServerId)}
          active={active}
        />
      </>
    );
  }
  return (
    <>
      <BotsComputerSettings
        dot={dot}
        getDot={getDot}
        chats={data.chats}
        runsOn={data.runsOn}
        getChats={getChats}
        onChange={changeComputer}
        save={saveBots}
        onClose={close}
        onOpenHistory={openHistory}
        automation={automation}
        rulesPort={section === "runtime" ? undefined : rulesPort}
        autoReviewPort={section === "runtime" ? undefined : autoReviewPort}
        onOpenCompanion={onOpenCompanion}
      />
      <BotDataMoveRows dot={dot} data={data} />
      <BotComputerEraseRow dot={dot} data={data} />
    </>
  );
}
