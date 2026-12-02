import { useCallback, useMemo, useState } from "react";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import type { InitialScheduleAgentTarget } from "@/schedules/schedule-form-model";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DotsData } from "./model";
import { hasBotsComposerTarget } from "./conversation";
import { requestBotsLearning, supportsBotsLearning } from "./host-capabilities";
import type { BotsKnowledgeTarget, BotsLearningPanelPorts } from "./knowledge";

/** Only exact local specialist links enter the canonical model/schedule pickers. */
export function useBotsLearningSetup(ops: {
  getData(): DotsData;
  current(): boolean;
  client(serverId: string): DaemonClient | null | undefined;
  online(serverId: string): boolean;
  prepareAgent(target: BotsKnowledgeTarget, task: string): Promise<void>;
}) {
  const [schedule, setSchedule] = useState<{
    source: BotsKnowledgeTarget;
    target: InitialScheduleAgentTarget;
  } | null>(null);
  const check = useCallback(
    (target: BotsKnowledgeTarget) => {
      if (
        !ops.current() ||
        !hasBotsComposerTarget(ops.getData(), target) ||
        !ops.online(target.serverId)
      )
        throw new Error("SONG_LEARNING_TARGET_CHANGED");
      const client = ops.client(target.serverId);
      if (!client) throw new Error("SONG_LEARNING_UNAVAILABLE");
      return client;
    },
    [ops],
  );
  const ports = useMemo<BotsLearningPanelPorts>(
    () => ({
      request: requestBotsLearning,
      supports: supportsBotsLearning,
      prepareAgent: ops.prepareAgent,
      listAgents: async (target) => {
        const client = check(target);
        const links = ops
          .getData()
          .chats.filter(
            (chat) =>
              chat.dotId === target.dotId &&
              chat.serverId === target.serverId &&
              chat.agentId &&
              chat.workspaceId,
          )
          .slice(-64)
          .toReversed();
        const rows = [];
        const seen = new Set<string>();
        for (const link of links) {
          if (seen.has(link.agentId!)) continue;
          seen.add(link.agentId!);
          const result = await client.fetchAgent({ agentId: link.agentId!, timeout: 10000 });
          if (check(target) !== client) throw new Error("SONG_LEARNING_TARGET_CHANGED");
          const agent = result?.agent;
          if (
            !agent ||
            agent.id !== link.agentId ||
            agent.workspaceId !== link.workspaceId ||
            ("archivedAt" in agent && agent.archivedAt)
          )
            continue;
          rows.push({
            id: agent.id,
            label: agent.title || link.title || agent.id,
            model: { provider: agent.provider, model: agent.model ?? "" },
          });
        }
        return rows;
      },
      listSchedules: async (target, learningAgentId) => {
        const client = check(target);
        const result = await client.scheduleList();
        if (check(target) !== client) throw new Error("SONG_LEARNING_TARGET_CHANGED");
        return result.schedules
          .filter((row) => row.target.type === "agent" && row.target.agentId === learningAgentId)
          .map((row) => ({ id: row.id, label: row.name || row.id }));
      },
      setScheduleEnabled: async (target, scheduleId, enabled) => {
        const client = check(target);
        // Only the schedule the host reports for this Bot's learner may be changed.
        const known = await client.scheduleList();
        if (check(target) !== client || !known.schedules.some((row) => row.id === scheduleId))
          throw new Error("SONG_LEARNING_TARGET_CHANGED");
        const result = await (enabled
          ? client.scheduleResume({ id: scheduleId })
          : client.schedulePause({ id: scheduleId }));
        if (result.error) throw new Error("SONG_LEARNING_UNAVAILABLE");
      },
      reviewSchedule: async (source, learningAgentId, task) => {
        const client = check(source);
        const link = ops
          .getData()
          .chats.find(
            (chat) =>
              chat.dotId === source.dotId &&
              chat.serverId === source.serverId &&
              chat.agentId === learningAgentId &&
              chat.workspaceId,
          );
        if (!link) throw new Error("SONG_LEARNING_TARGET_CHANGED");
        const result = await client.fetchAgent({ agentId: learningAgentId, timeout: 10000 });
        if (check(source) !== client || result?.agent.workspaceId !== link.workspaceId)
          throw new Error("SONG_LEARNING_TARGET_CHANGED");
        setSchedule({
          source,
          target: {
            serverId: source.serverId,
            agentId: learningAgentId,
            workspaceId: link.workspaceId!,
            prompt: task,
          },
        });
      },
    }),
    [ops, check],
  );
  const close = useCallback(() => setSchedule(null), []);
  const validate = useCallback(async () => {
    if (!schedule) throw new Error("SONG_LEARNING_TARGET_CHANGED");
    const client = check(schedule.source);
    const result = await client.fetchAgent({ agentId: schedule.target.agentId, timeout: 10000 });
    if (
      check(schedule.source) !== client ||
      result?.agent.workspaceId !== schedule.target.workspaceId
    )
      throw new Error("SONG_LEARNING_TARGET_CHANGED");
  }, [schedule, check]);
  return {
    ports,
    sheet: schedule ? (
      <ScheduleFormSheet
        mode="create"
        visible
        serverId={schedule.target.serverId}
        initialAgentTarget={schedule.target}
        validateInitialAgentTarget={validate}
        allowBotRunOn
        onClose={close}
      />
    ) : null,
  };
}
