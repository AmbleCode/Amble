import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useBrowserStore } from "@/desktop/browser/store";
import { usePaneContext } from "@/panels/pane-context";
import type { Theme } from "@/styles/theme";
import {
  useAgentBrowserView,
  useAgentRunning,
  type AgentBrowserView,
} from "./use-agent-browser-view";

const ThemedX = withUnistyles(X);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

interface AgentBrowserPreviewProps {
  serverId: string;
  agentId: string;
  /** A tab another card already shows, such as a web preview's. */
  exceptBrowserId?: string | null;
}

/**
 * The live picture of the browser an agent is driving, above its composer (ADR-0362). Stop stays the
 * composer's own. Hiding it lasts until the run ends.
 */
export function AgentBrowserPreview(props: AgentBrowserPreviewProps) {
  return <ConnectedPreview key={`${props.serverId}:${props.agentId}`} {...props} />;
}

function ConnectedPreview({ serverId, agentId, exceptBrowserId }: AgentBrowserPreviewProps) {
  const running = useAgentRunning(serverId, agentId);
  const view = useAgentBrowserView(serverId, agentId);
  const [hidden, setHidden] = useState(false);
  const hide = useCallback(() => setHidden(true), []);
  useEffect(() => {
    if (!running) setHidden(false);
  }, [running]);
  if (!view || hidden || view.browserId === exceptBrowserId) return null;
  return <PreviewCard view={view} onHide={hide} />;
}

function PreviewCard({ view, onHide }: { view: AgentBrowserView; onHide(): void }) {
  const { t } = useTranslation();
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

  return (
    <View style={styles.rail}>
      <View style={styles.card} testID="agent-browser-preview">
        {large ? picture : null}
        <View style={styles.row}>
          {large ? null : picture}
          <View style={styles.words}>
            <Text style={styles.title} numberOfLines={2}>
              {t("agentBrowserPreview.title")}
            </Text>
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
          {hasTab ? (
            <Button variant="outline" size="sm" onPress={open}>
              {t("agentBrowserPreview.open")}
            </Button>
          ) : null}
          <ToolbarButton label={t("agentBrowserPreview.hide")} onPress={onHide} compact={compact}>
            <ThemedX size={16} uniProps={mutedIcon} />
          </ToolbarButton>
        </View>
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
