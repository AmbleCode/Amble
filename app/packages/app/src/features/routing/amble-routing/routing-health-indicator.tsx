import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { RoutingHealthStatus } from "./routing-health";

export interface RoutingHealthIndicatorProps {
  status: RoutingHealthStatus;
  /** The person's name for the entry now serving, when known. */
  entryName?: string | null;
  /** With keyLabel, a healthy state reads "Model - Key" instead of the Routing sentence. */
  modelId?: string | null;
  keyLabel?: string | null;
  /** Tighter layout for the composer toolbar. */
  compact?: boolean;
}

type Tone = "ok" | "warn" | "danger" | "muted";

const GLYPH: Record<Tone, string> = { ok: "●", warn: "▲", danger: "■", muted: "○" };

function describe(
  status: RoutingHealthStatus,
  entryName: string | null | undefined,
  t: (key: string, values?: Record<string, string>) => string,
  modelId?: string | null,
  keyLabel?: string | null,
): { text: string; tone: Tone } {
  switch (status.kind) {
    case "running":
      if (modelId && keyLabel && modelId !== keyLabel) {
        return { text: `${modelId} - ${keyLabel}`, tone: "ok" };
      }
      return {
        text: entryName
          ? t("ambleRouting.health.runningOn", { name: entryName })
          : t("ambleRouting.health.running"),
        tone: "ok",
      };
    case "failing_over": {
      const reason = t(`ambleRouting.health.reason.${status.reason}`);
      return {
        text: entryName
          ? t("ambleRouting.health.movedTo", { name: entryName, reason })
          : t("ambleRouting.health.moved", { reason }),
        tone: "warn",
      };
    }
    case "exhausted":
      return { text: t("ambleRouting.health.exhausted"), tone: "danger" };
    case "paused":
      return { text: t("ambleRouting.health.paused"), tone: "muted" };
    case "unavailable":
      return { text: t(`ambleRouting.health.unavailable.${status.cause}`), tone: "muted" };
  }
}

/**
 * A quiet status line: a shape glyph plus words, so state never rests on color alone. Only a
 * fresh host snapshot reaches "running" (see deriveRoutingHealth).
 */
export function RoutingHealthIndicator({
  status,
  entryName,
  modelId,
  keyLabel,
  compact,
}: RoutingHealthIndicatorProps) {
  const { t } = useTranslation();
  const { text, tone } = describe(status, entryName, t, modelId, keyLabel);
  return (
    <View
      style={styles.row}
      role="status"
      accessibilityLabel={text}
      testID="amble-routing-health"
      data-state={status.kind}
    >
      <Text style={[styles.glyph, styles[tone]]} aria-hidden>
        {GLYPH[tone]}
      </Text>
      <Text
        style={[styles.text, compact && styles.compact]}
        numberOfLines={compact ? 1 : 3}
        testID="amble-routing-health-text"
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], flexShrink: 1 },
  glyph: { fontSize: theme.fontSize.sm },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  compact: { fontSize: theme.fontSize.sm },
  ok: { color: theme.colors.statusSuccess },
  warn: { color: theme.colors.statusWarning },
  danger: { color: theme.colors.statusDanger },
  muted: { color: theme.colors.foregroundMuted },
}));
