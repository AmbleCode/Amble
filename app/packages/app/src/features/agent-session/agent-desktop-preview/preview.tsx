import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Monitor from "lucide-react-native/icons/monitor";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import {
  useAgentDesktopView,
  useAgentRunning,
  type AgentDesktopView,
} from "./use-agent-desktop-view";

const ThemedX = withUnistyles(X);
const ThemedMonitor = withUnistyles(Monitor);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

interface AgentDesktopPreviewProps {
  serverId: string;
  agentId: string;
}

/**
 * The live picture of the computer an agent is controlling, above its composer. Pressing it opens
 * Remote Desktop, view only. Stop stays the control pill's. Hiding it lasts until the run ends.
 */
export function AgentDesktopPreview({ serverId, agentId }: AgentDesktopPreviewProps) {
  return <ConnectedPreview key={`${serverId}:${agentId}`} serverId={serverId} agentId={agentId} />;
}

function ConnectedPreview({ serverId, agentId }: AgentDesktopPreviewProps) {
  const running = useAgentRunning(serverId, agentId);
  const view = useAgentDesktopView(serverId, agentId);
  const [hidden, setHidden] = useState(false);
  const hide = useCallback(() => setHidden(true), []);
  useEffect(() => {
    if (!running) setHidden(false);
  }, [running]);
  if (!view || hidden) return null;
  return <PreviewCard serverId={serverId} agentId={agentId} view={view} onHide={hide} />;
}

function PreviewCard({
  serverId,
  agentId,
  view,
  onHide,
}: AgentDesktopPreviewProps & { view: AgentDesktopView; onHide(): void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const compact = useIsCompactFormFactor();
  const { app, screenId, frame, paused } = view;
  const open = useCallback(
    () =>
      router.push({
        pathname: "/remote-desktop",
        params: {
          serverId,
          open: "desktop",
          watch: agentId,
          ...(screenId ? { screenId } : {}),
        },
      }),
    [agentId, router, screenId, serverId],
  );
  const source = useMemo(
    () => (frame ? { uri: `data:${frame.mimeType};base64,${frame.dataBase64}` } : null),
    [frame],
  );
  const pictureStyle = useMemo(
    () => [styles.thumbnail, compact && styles.thumbnailCompact],
    [compact],
  );

  return (
    <View style={styles.rail}>
      <View style={styles.card} testID="agent-desktop-preview">
        <PressHighlight
          highlightStyle={styles.picturePressed}
          accessibilityRole="button"
          accessibilityLabel={t("agentDesktopPreview.open")}
          onPress={open}
          style={pictureStyle}
        >
          {source ? (
            <Image source={source} resizeMode="contain" style={styles.image} />
          ) : (
            <ThemedMonitor size={20} uniProps={mutedIcon} />
          )}
        </PressHighlight>
        <View style={styles.words}>
          <Text style={styles.title} numberOfLines={2}>
            {t("agentDesktopPreview.title", { app })}
          </Text>
          {source ? null : (
            <Text style={styles.note} accessibilityLiveRegion="polite">
              {t(
                paused === "locked"
                  ? "agentDesktopPreview.locked"
                  : "agentDesktopPreview.noPicture",
              )}
            </Text>
          )}
        </View>
        <Button variant="outline" size="sm" onPress={open}>
          {t("agentDesktopPreview.watch")}
        </Button>
        <ToolbarButton label={t("agentDesktopPreview.hide")} onPress={onHide} compact={compact}>
          <ThemedX size={16} uniProps={mutedIcon} />
        </ToolbarButton>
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
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  thumbnail: {
    width: 128,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  thumbnailCompact: { width: 96, height: 60 },
  picturePressed: { backgroundColor: theme.colors.surface3 },
  image: { width: "100%", height: "100%" },
  words: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
