// The "Move schedules and memory" rows in a Bot's computer settings (ADR-0443). One row per other
// computer: read both, say what will happen, and do it only after the person confirms.
import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { confirmDialog } from "@/utils/confirm-dialog";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import type { Dot, DotsData } from "../model";
import { styles } from "../styles";
import { planBotMove, runBotMove } from "./bot-data";
import { botMoveSources, type BotMoveSources } from "./bot-data-hosts";

function newestAgent(data: DotsData, dotId: string, serverId: string): string | null {
  const chats = data.chats
    .filter((chat) => chat.dotId === dotId && chat.serverId === serverId && chat.agentId)
    .sort((a, b) => b.createdAt - a.createdAt);
  return chats[0]?.agentId ?? null;
}

export function BotDataMoveRows({
  dot,
  data,
  sources = botMoveSources,
}: {
  dot: Dot;
  data: DotsData;
  sources?: BotMoveSources;
}) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const owned = useSessionStore((state) =>
    hosts
      .filter((host) =>
        state.sessions[host.serverId]?.serverInfo?.permissions?.includes("daemon.manage"),
      )
      .map((host) => host.serverId)
      .join("\n"),
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const to = resolveDotComputerServerId(dot, data.chats, data.runsOn);
  const nameOf = (serverId: string) => {
    const host = hosts.find((entry) => entry.serverId === serverId);
    return host ? hostDisplayName(host) : serverId;
  };

  const move = useCallback(
    async (from: string, names: { from: string; to: string }) => {
      if (!to) return;
      const agentId = newestAgent(data, dot.id, to);
      if (!agentId) {
        setNotice(t("botsMoveData.needsChat", names));
        return;
      }
      setBusy(true);
      setNotice(null);
      try {
        const read = await sources.read({
          dotId: dot.id,
          from,
          to,
          agentId,
          fromAgents: data.chats.flatMap((chat) =>
            chat.dotId === dot.id && chat.serverId === from && chat.agentId ? [chat.agentId] : [],
          ),
        });
        const plan = planBotMove(read);
        const counts = {
          ...names,
          schedules: plan.schedules.length,
          memories: plan.memories.length,
          staying: plan.staying,
        };
        if (!plan.schedules.length && !plan.memories.length) {
          setNotice(t(plan.staying ? "botsMoveData.onlyStaying" : "botsMoveData.nothing", counts));
          return;
        }
        const confirmed = await confirmDialog({
          title: t("botsMoveData.confirmTitle", counts),
          message: t("botsMoveData.confirmMessage", counts),
          confirmLabel: t("botsMoveData.confirm"),
          cancelLabel: t("botsMoveData.cancel"),
        });
        if (!confirmed) return;
        const result = await runBotMove(plan, read.targetSchedules, read.ports);
        setNotice(
          t(result.failed ? "botsMoveData.partly" : "botsMoveData.done", { ...names, ...result }),
        );
      } catch {
        setNotice(t("botsMoveData.unreadable", names));
      } finally {
        setBusy(false);
      }
    },
    [data, dot.id, sources, t, to],
  );

  const others = owned.split("\n").filter((serverId) => serverId && serverId !== to);
  if (!to || !owned.split("\n").includes(to) || !others.length) return null;
  return (
    <SettingsCard testID="bot-data-move">
      {others.map((from) => {
        const names = { from: nameOf(from), to: nameOf(to) };
        return (
          <SettingsDetailRow
            key={from}
            label={t("botsMoveData.action", names)}
            hint={t("botsMoveData.hint", names)}
            onPress={() => {
              if (!busy) void move(from, names);
            }}
          />
        );
      })}
      {notice ? (
        <Text style={styles.muted} testID="bot-data-move-notice">
          {notice}
        </Text>
      ) : null}
    </SettingsCard>
  );
}
