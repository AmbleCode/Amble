import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useBrowserStore } from "@/desktop/browser/store";
import { usePaneContext } from "@/panels/pane-context";
import type { Theme } from "@/styles/theme";
import {
  sendAgentBrowserControl,
  useAgentBrowserView,
  useAgentRunning,
  type AgentBrowserControlAction,
  type AgentBrowserView,
} from "./use-agent-browser-view";
import { getHostRuntimeStore } from "@/runtime/host-runtime";

const ThemedX = withUnistyles(X);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

interface AgentBrowserPreviewProps {
  serverId: string;
  agentId: string;
}

/**
 * The live picture of the browser an agent is driving, above its composer (ADR-0362). Stop stays the
 * composer's own. Hiding it lasts until the run ends.
 */
export function AgentBrowserPreview({ serverId, agentId }: AgentBrowserPreviewProps) {
  return <ConnectedPreview key={`${serverId}:${agentId}`} serverId={serverId} agentId={agentId} />;
}

function ConnectedPreview({ serverId, agentId }: AgentBrowserPreviewProps) {
  const running = useAgentRunning(serverId, agentId);
  const view = useAgentBrowserView(serverId, agentId);
  const [hidden, setHidden] = useState(false);
  const hide = useCallback(() => setHidden(true), []);
  useEffect(() => {
    if (!running) setHidden(false);
  }, [running]);
  if (!view || hidden) return null;
  return <PreviewCard view={view} onHide={hide} serverId={serverId} agentId={agentId} />;
}

/** Who controls the tab and the three presses. The host's answer to a press shows now; the next poll replaces it. */
function useTabControl(view: AgentBrowserView, serverId: string, agentId: string) {
  const [override, setOverride] = useState<AgentBrowserView["control"] | null>(null);
  const polled = view.control;
  useEffect(() => setOverride(null), [polled?.holder]);
  const control = override ?? polled;
  const youHold = control?.holder === "human";
  const [busy, setBusy] = useState(false);
  const send = useCallback(
    async (action: AgentBrowserControlAction) => {
      setBusy(true);
      try {
        const next = await sendAgentBrowserControl(serverId, agentId, action);
        if (next) setOverride(next);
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
    void getHostRuntimeStore().getClient(serverId)?.cancelAgent(agentId);
  }, [agentId, serverId]);
  return { control, youHold, busy, take, handBack, stop };
}

interface PreviewCardProps {
  view: AgentBrowserView;
  onHide(): void;
  serverId: string;
  agentId: string;
}

function PreviewCard({ view, onHide, serverId, agentId }: PreviewCardProps) {
  const { t } = useTranslation();
  const { control, youHold, busy, take, handBack, stop } = useTabControl(view, serverId, agentId);
  const compact = useIsCompactFormFactor();
  const { openTab } = usePaneContext();
  const { browserId, frame, paused } = view;
  // Only the device that holds the tab can show it as a tab.
  const hasTab = useBrowserStore((state) => Boolean(state.browsersById[browserId]));
  const [large, setLarge] = useState(false);
  const toggleLarge = useCallback(() => setLarge((value) => !value), []);
  const open = useCallback(() => openTab({ kind: "browser", browserId }), [browserId, openTab]);
  const source = useMemo(
    () => (frame ? { uri: `data:${frame.mimeType};base64,${frame.dataBase64}` } : null),
    [frame],
  );
  const pictureStyle = useMemo(() => {
    if (large && frame) return [styles.large, { aspectRatio: frame.width / frame.height }];
    return [styles.thumbnail, compact && styles.thumbnailCompact];
  }, [compact, frame, large]);

  const picture = source ? (
    <PressHighlight
      highlightStyle={styles.picturePressed}
      accessibilityRole="button"
      accessibilityLabel={t(large ? "agentBrowserPreview.shrink" : "agentBrowserPreview.enlarge")}
      onPress={toggleLarge}
      style={pictureStyle}
    >
      <Image source={source} resizeMode="contain" style={styles.image} />
    </PressHighlight>
  ) : null;

  const actions = (
    <View style={compact ? styles.actionsCompact : styles.actions}>
      {control ? (
        <Button
          variant={youHold ? "default" : "outline"}
          size="sm"
          disabled={busy}
          onPress={youHold ? handBack : take}
        >
          {t(youHold ? "agentBrowserPreview.handBack" : "agentBrowserPreview.takeControl")}
        </Button>
      ) : null}
      {control ? (
        <Button variant="outline" size="sm" onPress={stop}>
          {t("agentBrowserPreview.stop")}
        </Button>
      ) : null}
      {hasTab ? (
        <Button variant="outline" size="sm" onPress={open}>
          {t("agentBrowserPreview.open")}
        </Button>
      ) : null}
    </View>
  );

  return (
    <View style={styles.rail}>
      <View style={styles.card} testID="agent-browser-preview">
        {large ? picture : null}
        <View style={styles.row}>
          {large ? null : picture}
          <View style={styles.words}>
            <Text style={styles.title} numberOfLines={2}>
              {t(youHold ? "agentBrowserPreview.youControl" : "agentBrowserPreview.title")}
            </Text>
            {youHold ? (
              <Text style={styles.note}>{t("agentBrowserPreview.youControlNote")}</Text>
            ) : null}
            {source ? null : (
              <Text style={styles.note} accessibilityLiveRegion="polite">
                {t(
                  paused === "secret"
                    ? "agentBrowserPreview.secret"
                    : "agentBrowserPreview.noPicture",
                )}
              </Text>
            )}
          </View>
          {compact ? null : actions}
          <ToolbarButton label={t("agentBrowserPreview.hide")} onPress={onHide} compact={compact}>
            <ThemedX size={16} uniProps={mutedIcon} />
          </ToolbarButton>
        </View>
        {compact ? actions : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  rail: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    marginHorizontal: "auto",
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[2],
    flexShrink: 1,
  },
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  actions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  actionsCompact: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  thumbnail: {
    width: 128,
    height: 80,
    overflow: "hidden",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  thumbnailCompact: { width: 96, height: 60 },
  large: {
    alignSelf: "center",
    width: "100%",
    // The picture keeps its shape; the width cap keeps its height under about 320.
    maxWidth: 512,
    overflow: "hidden",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  picturePressed: { backgroundColor: theme.colors.surface3 },
  image: { width: "100%", height: "100%" },
  words: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
