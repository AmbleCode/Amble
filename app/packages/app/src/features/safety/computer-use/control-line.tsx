// The pill above the composer while a chat's agent controls an application on the host, with Stop.
// Adapted from Hermes Conduit's phone line (MIT, kaishi00/hermes-conduit, commits 0ff235133,
// 8794223f6): read every few seconds while the turn runs, Stop takes the pill away at once, and a
// Stop that did not reach the host brings it back saying so. No Conduit code is used.
//
// It is a pill in the composer track bar, not a strip of its own. The bar is absolute at the bottom
// of the stream container, so a sibling strip in normal flow lands under the bar's pills; joining
// the row is the layout fix. Stop sits inside the pill (the same shape as the background-work
// notice) so taking control back stays one press, and the label narrows the sentence the full
// line already gave.
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import Monitor from "lucide-react-native/icons/monitor";
import Square from "lucide-react-native/icons/square";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { composerPillStyles } from "@/composer/pill-styles";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { ICON_SIZE, type Theme } from "@/styles/theme";

export const COMPUTER_CONTROL_REFRESH_MS = 4000;

/** Wide enough for a desktop app name, narrow enough that a pathological one truncates. */
const PILL_MAX_WIDTH = 340;

const ThemedMonitor = withUnistyles(Monitor);
const ThemedSquare = withUnistyles(Square);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function ComputerControlPill({ serverId, agentId }: { serverId: string; agentId: string }) {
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
    <ControlPill
      key={`${serverId}:${agentId}`}
      client={client}
      serverId={serverId}
      agentId={agentId}
      computer={computer}
    />
  );
}

function ControlPill({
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
      // A read that started before Stop must not bring the pill back.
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
  const compact = useIsCompactFormFactor();
  const { mutate } = stop;
  const press = useCallback(() => {
    if (app) mutate(app);
  }, [app, mutate]);
  if (!app) return null;
  const failed = stop.isError && stop.variables === app;
  const fullLine = computer
    ? t("computerControl.line", { app, computer })
    : t("computerControl.lineNoComputer", { app });
  const stopLabel = computer
    ? t("computerControl.stopAction", { app, computer })
    : t("computerControl.stopActionNoComputer", { app });
  return (
    <View
      style={[composerPillStyles.body, styles.pill, compact && styles.pillCompact]}
      testID="computer-control-line"
    >
      <ThemedMonitor size={ICON_SIZE.sm} uniProps={mutedColor} />
      <View style={styles.words}>
        <Text
          style={[composerPillStyles.label, failed && styles.failed]}
          numberOfLines={1}
          accessibilityLabel={failed ? `${fullLine}. ${t("computerControl.failed")}` : fullLine}
          accessibilityLiveRegion="polite"
          testID={failed ? "computer-control-failed" : "computer-control-label"}
        >
          {failed ? t("computerControl.failed") : t("computerControl.pill", { app })}
        </Text>
      </View>
      <ToolbarButton
        label={stopLabel}
        tooltip={t("computerControl.hint")}
        accessibilityHint={t("computerControl.hint")}
        hitSlop={10}
        round
        onPress={press}
        style={styles.stop}
        testID="computer-control-stop"
      >
        <ThemedSquare size={ICON_SIZE.xs} uniProps={mutedColor} />
      </ToolbarButton>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // A compact pane has less room than the bar's desktop rail, so the cap follows the breakpoint.
  pill: { maxWidth: PILL_MAX_WIDTH },
  pillCompact: { maxWidth: 280 },
  words: { flexShrink: 1, minWidth: 0 },
  failed: { color: theme.colors.destructive },
  // A glyph target, not a control with its own frame: the pill is already the frame. The size
  // override keeps the touch area inside the pill's 32px height; `hitSlop` carries the rest.
  stop: { width: 20, height: 20 },
}));
