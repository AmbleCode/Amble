import type { AgentAddress } from "@getpaseo/protocol/addresses";
import { useCallback, useMemo, type ReactElement } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { pillStyles } from "@/components/ui/pill";
import { ComposerTrackMark } from "@/composer/tracks";
import type { SubagentRow } from "./select";
import { buildSubagentRowPresentationData } from "./track-presentation";

/**
 * One tap from the parent chat to the card a subagent is waiting on. Rows arrive with waiting
 * ones first, so the pill opens the oldest of them.
 */
export function SubagentWaitingPill({
  rows,
  onOpenSubagent,
}: {
  rows: readonly SubagentRow[];
  onOpenSubagent: (address: AgentAddress) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const row = rows.find((candidate) => candidate.kind === "paseo" && candidate.waiting);
  const address = row?.kind === "paseo" ? row.waiting?.address : undefined;
  const open = useCallback(() => {
    if (address) onOpenSubagent(address);
  }, [address, onOpenSubagent]);
  const style = useMemo(() => [pillStyles.body, styles.body], []);
  const labelStyle = useMemo(() => [pillStyles.label, styles.label], []);
  if (!row || !address) return null;

  const name = buildSubagentRowPresentationData(row).label;
  const label = name ? `${t("subagents.waitingForYou")} · ${name}` : t("subagents.waitingForYou");
  return (
    <PressHighlight
      testID="composer-subagent-waiting-pill"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={open}
      style={style}
      highlightStyle={pillStyles.bodyActive}
    >
      <ComposerTrackMark bucket="needs_input" />
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: {
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[1.5],
  },
  label: {
    flexShrink: 1,
    maxWidth: 240,
    color: theme.colors.statusWarning,
  },
}));
