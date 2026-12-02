// The line above the composer while a chat's agent controls an application on the host, with Stop.
// Read every few seconds while the turn runs, Stop takes the line away at once, and a
// Stop that did not reach the host brings the line back saying so.
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Monitor, Square } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { ICON_SIZE, type Theme } from "@/styles/theme";

export const COMPUTER_CONTROL_REFRESH_MS = 4000;

const ThemedMonitor = withUnistyles(Monitor);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function ComputerControlLine({ serverId, agentId }: { serverId: string; agentId: string }) {
  const client = useHostRuntimeClient(serverId);
  const offered = useSessionStore((state) => {
    const features = state.sessions[serverId]?.serverInfo?.features;
    return features?.computerControlStop === true && features.computerUse?.enabled === true;
  });
  // An agent only acts inside a turn, so there is nothing to ask about between turns.
  const running = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.status === "running";
  });
  const computer = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.hostname ?? null,
  );
  if (!client || !offered || !running) return null;
  return (
    <ControlStrip
      key={`${serverId}:${agentId}`}
      client={client}
      serverId={serverId}
      agentId={agentId}
      computer={computer}
    />
  );
}

function ControlStrip({
  client,
  serverId,
  agentId,
  computer,
}: {
  client: DaemonClient;
  serverId: string;
  agentId: string;
  computer: string | null;
}) {
  const { t } = useTranslation();
  const visible = useRetainedPanelActive();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["computer-control", serverId, agentId], [serverId, agentId]);
  const stop = useMutation({
    mutationFn: async (_app: string) => {
      const response = await client.stopComputerControl(agentId);
      if (response.error) throw new Error(response.error);
    },
    onMutate: async () => {
      // A read that started before Stop must not bring the line back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, null);
    },
    onError: (_error, app) => {
      queryClient.setQueryData(queryKey, app);
    },
  });
  const query = useFetchQuery({
    queryKey,
    dataShape: "value",
    queryFn: async () => {
      const response = await client.getComputerControl(agentId);
      if (response.error) throw new Error(response.error);
      return response.app;
    },
    enabled: visible && !stop.isPending,
    refetchInterval: COMPUTER_CONTROL_REFRESH_MS,
    staleTimeMs: 0,
    gcTime: 0,
    retry: false,
  });
  const app = query.data ?? null;
  const { mutate } = stop;
  const press = useCallback(() => {
    if (app) mutate(app);
  }, [app, mutate]);
  if (!app) return null;
  const failed = stop.isError && stop.variables === app;
  return (
    <View style={styles.strip} testID="computer-control-line">
      <ThemedMonitor size={ICON_SIZE.sm} uniProps={mutedColor} />
      <View style={styles.words} accessibilityLiveRegion="polite">
        <Text style={styles.line}>
          {computer
            ? t("computerControl.line", { app, computer })
            : t("computerControl.lineNoComputer", { app })}
        </Text>
        {failed ? (
          <Text style={styles.failed} testID="computer-control-failed">
            {t("computerControl.failed")}
          </Text>
        ) : null}
      </View>
      <Button
        variant="outline"
        size="sm"
        leftIcon={Square}
        onPress={press}
        accessibilityHint={t("computerControl.hint")}
        testID="computer-control-stop"
      >
        {t("computerControl.stop")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  strip: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[1],
  },
  words: { flex: 1, minWidth: 0 },
  line: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  failed: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
