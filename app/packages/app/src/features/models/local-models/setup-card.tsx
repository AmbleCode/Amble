import { useCallback, type ReactNode } from "react";
import { Text, View } from "react-native";
import Cpu from "lucide-react-native/icons/cpu";
import ExternalLink from "lucide-react-native/icons/external-link";
import Monitor from "lucide-react-native/icons/monitor";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE } from "@/styles/theme";
import { openExternalUrl } from "@/utils/open-external-url";
import { useIsCompactFormFactor } from "@/constants/layout";

const CpuIcon = withUnistyles(Cpu, mutedIconColorMapping);
const MonitorIcon = withUnistyles(Monitor, mutedIconColorMapping);

/** Shared presentation for runner guidance and the existing managed Ollama flow. */
export function SetupCard({
  runner,
  status,
  flat = false,
  children,
}: {
  runner: "ollama" | "lmstudio";
  status?: string;
  /** Drops the card chrome when the surrounding path already frames this. */
  flat?: boolean;
  children?: ReactNode;
}) {
  const ollama = runner === "ollama";
  const name = ollama ? "Ollama" : "LM Studio";
  const Icon = ollama ? CpuIcon : MonitorIcon;
  return (
    <View
      style={flat ? styles.flat : [settingsStyles.card, styles.card]}
      testID={`local-model-setup-${runner}`}
    >
      <View style={styles.header}>
        <Icon size={ICON_SIZE.lg} />
        <Text style={styles.title}>{name}</Text>
        {status ? <StatusBadge label={status} /> : null}
      </View>
      {children ?? (
        <>
          <Text style={styles.body}>
            {ollama
              ? "Open Ollama and add a model, then return here and scan again."
              : "Download a model, start its local server in the Developer tab, then scan again."}
          </Text>
          <RunnerDownloadButton runner={runner} />
        </>
      )}
    </View>
  );
}

export function RunnerDownloadButton({ runner }: { runner: "ollama" | "lmstudio" }) {
  const compact = useIsCompactFormFactor();
  const ollama = runner === "ollama";
  const openDownload = useCallback(() => {
    void openExternalUrl(
      ollama ? "https://ollama.com/download" : "https://lmstudio.ai/download",
    ).catch(() => undefined);
  }, [ollama]);
  return (
    <Button
      size={compact ? "md" : "sm"}
      variant="outline"
      leftIcon={ExternalLink}
      onPress={openDownload}
    >
      {ollama ? "Set Up Ollama" : "Set Up LM Studio"}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    flexBasis: 240,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface2,
  },
  flat: { flexBasis: 240, flexGrow: 1, flexShrink: 1, minWidth: 0, gap: theme.spacing[2] },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  title: {
    flexGrow: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 22,
  },
}));
