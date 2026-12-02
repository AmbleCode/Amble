import { useEffect, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/shallow";
import { useAppSettings } from "@/hooks/use-settings";
import { useSessionStore } from "@/stores/session-store";
import type { StreamItem } from "@/types/stream";
import { estimateAgentThroughput, formatAgentThroughput } from "./model";

const EMPTY_ITEMS: readonly StreamItem[] = [];
const TICK_MS = 1000;

/**
 * The token-rate estimate beside an agent ID. It renders nothing while the
 * experiment is off or the current/last turn has no streamed text yet.
 */
export function AgentThroughputLabel({ serverId, agentId }: { serverId: string; agentId: string }) {
  const enabled = useAppSettings().settings.agentTelemetryEnabled;
  if (!enabled) return null;
  return <LiveAgentThroughputLabel serverId={serverId} agentId={agentId} />;
}

function LiveAgentThroughputLabel({ serverId, agentId }: { serverId: string; agentId: string }) {
  const { openStartedAt, lastUserMessageAt, lastActivityAt } = useSessionStore(
    useShallow((state) => {
      const agent = state.sessions[serverId]?.agents.get(agentId);
      return {
        openStartedAt: agent?.turn?.phase === "open" ? agent.turn.startedAt : null,
        lastUserMessageAt: agent?.lastUserMessageAt ?? null,
        lastActivityAt: agent?.lastActivityAt ?? null,
      };
    }),
  );
  const items = useSessionStore(
    (state) => state.sessions[serverId]?.agentStreamTail.get(agentId) ?? EMPTY_ITEMS,
  );
  const [now, setNow] = useState(() => Date.now());
  const startedAt = openStartedAt ?? lastUserMessageAt;
  const endedAt = openStartedAt ? null : (lastActivityAt?.getTime() ?? null);

  useEffect(() => {
    if (!openStartedAt) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [openStartedAt]);

  const label = formatAgentThroughput(estimateAgentThroughput({ startedAt, endedAt, items, now }));
  if (!label) return null;
  return (
    <Text style={styles.label} testID={`agent-throughput-${agentId}`}>
      {label}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
