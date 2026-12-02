import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import type { AmbleRoutingDaemonClient } from "./host-client";
import { buildPickerRows, type PickerRow } from "./routing-health";
import { RoutingHealthIndicator } from "./routing-health-indicator";
import { useRoutingHealth } from "./use-routing-health";

type Translate = (key: string, values?: Record<string, string>) => string;

function rowStateText(row: PickerRow, t: Translate): string {
  switch (row.state.kind) {
    case "serving":
      return t("ambleRouting.picker.serving");
    case "off":
      return t("ambleRouting.picker.off");
    case "cooling_down": {
      const reason = row.state.reason ? t(`ambleRouting.health.reason.${row.state.reason}`) : null;
      const time = row.state.resetsAt ? new Date(row.state.resetsAt) : null;
      const until = time && Number.isFinite(time.getTime()) ? time.toLocaleTimeString() : null;
      if (reason && until) return t("ambleRouting.picker.atLimitUntil", { reason, time: until });
      return reason ?? t("ambleRouting.picker.atLimit");
    }
    case "ready":
      return t("ambleRouting.picker.standby");
  }
}

const GLYPH = { serving: "●", cooling_down: "▲", off: "○", ready: "·" } as const;

/** The accounts in priority order, for the picker's Amble Routing view. Pure given its rows. */
export function RoutingPickerList({ rows }: { rows: PickerRow[] }) {
  const { t } = useTranslation();
  return (
    <View role="list" accessibilityLabel={t("ambleRouting.picker.listLabel")}>
      {rows.map((row) => {
        const text = rowStateText(row, t);
        return (
          <View
            key={row.id}
            role="listitem"
            style={[styles.row, row.state.kind === "serving" && styles.serving]}
            accessibilityLabel={`${row.position}. ${row.name}: ${text}`}
            testID={`amble-routing-picker-row-${row.id}`}
            data-state={row.state.kind}
          >
            <Text style={styles.glyph} aria-hidden>
              {GLYPH[row.state.kind]}
            </Text>
            <Text style={styles.position}>{row.position}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {row.name}
            </Text>
            <Text style={styles.state} numberOfLines={2}>
              {text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Top of the picker's Amble Routing view: accounts in priority order, the one serving now, and
 * anything at its limit. The mode rows and Back control stay as the picker already draws them.
 */
export function RoutingPickerView({ serverId }: { serverId: string }) {
  const offered = useHostFeature(serverId, "ambleRouting");
  const daemon = useHostRuntimeClient(serverId) as unknown as AmbleRoutingDaemonClient | null;
  const { status, entryName, entries, usage } = useRoutingHealth(daemon, offered);
  if (!offered) return null;
  const rows = entries ? buildPickerRows({ entries, usage, status }) : [];
  return (
    <View style={styles.container} testID="amble-routing-picker-view">
      <RoutingHealthIndicator status={status} entryName={entryName} />
      {rows.length > 0 ? <RoutingPickerList rows={rows} /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  serving: { backgroundColor: theme.colors.surface2 },
  glyph: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, width: 12 },
  position: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  state: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
    marginLeft: "auto",
    textAlign: "right",
  },
}));
