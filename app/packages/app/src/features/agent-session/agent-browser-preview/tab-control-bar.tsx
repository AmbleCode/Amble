import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useAgentTabControlStore } from "./control-store";
import { sendAgentBrowserControl, type AgentBrowserControlAction } from "./use-agent-browser-view";

/** On the tab itself: who is in control, with Take control / Hand back and Stop. Nothing when no agent is using it. */
export function AgentTabControlBar({ browserId }: { browserId: string }) {
  const { t } = useTranslation();
  const entry = useAgentTabControlStore((state) => state.byBrowserId[browserId]);
  const [override, setOverride] = useState<typeof entry | null>(null);
  const polled = entry?.control.holder;
  useEffect(() => setOverride(null), [polled]);
  const [busy, setBusy] = useState(false);
  const serverId = entry?.serverId;
  const agentId = entry?.agentId;
  const send = useCallback(
    async (action: AgentBrowserControlAction) => {
      if (!serverId || !agentId) return;
      setBusy(true);
      try {
        const control = await sendAgentBrowserControl(serverId, agentId, action);
        if (control) setOverride({ serverId, agentId, control });
      } catch {
        // The next poll shows the real holder.
      } finally {
        setBusy(false);
      }
    },
    [agentId, serverId],
  );
  const take = useCallback(() => void send("agent_take"), [send]);
  const handBack = useCallback(() => void send("agent_hand_back"), [send]);
  const stop = useCallback(() => {
    if (serverId && agentId) void getHostRuntimeStore().getClient(serverId)?.cancelAgent(agentId);
  }, [agentId, serverId]);
  const shown = override ?? entry;
  if (!shown) return null;
  const youHold = shown.control.holder === "human";
  return (
    <View style={styles.bar} testID="agent-tab-control">
      <Text style={styles.text} numberOfLines={1} accessibilityLiveRegion="polite">
        {t(youHold ? "agentBrowserPreview.youControl" : "agentBrowserPreview.title")}
      </Text>
      <Button
        variant={youHold ? "default" : "outline"}
        size="sm"
        disabled={busy}
        onPress={youHold ? handBack : take}
      >
        {t(youHold ? "agentBrowserPreview.handBack" : "agentBrowserPreview.takeControl")}
      </Button>
      <Button variant="outline" size="sm" onPress={stop}>
        {t("agentBrowserPreview.stop")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  text: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
