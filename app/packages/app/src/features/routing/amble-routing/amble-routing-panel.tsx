import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import { AddModelForm } from "./add-model-form";
import type { RoutingController } from "./routing-controller";
import { buildRows, listLevelWarnings, nextCooldownEnd } from "./routing-model";
import { DisclosureNotice } from "./disclosure-notice";
import { RoutingHealthIndicator } from "./routing-health-indicator";
import { deriveRoutingHealth } from "./routing-health";
import { RoutingList } from "./routing-list";
import type { AmbleRoutingErrorKind, RoutingConnectionOption, RoutingRowModel } from "./types";

const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const USAGE_REFRESH_MS = 15_000;
const HEALTH_TICK_MS = 5_000;
const MAX_TIMER_MS = 2 ** 31 - 1;

export interface AmbleRoutingPanelProps {
  controller: RoutingController;
  catalog: RoutingConnectionOption[];
  /** Warn when one service has more than one subscription login listed. */
  showSubscriptionLoginWarning?: boolean;
  /** False while the panel is hidden; pauses usage refresh. */
  visible?: boolean;
  onOpenConnections?: () => void;
}

function StateMessage({
  kind,
  detail,
  onRetry,
}: {
  kind: AmbleRoutingErrorKind;
  detail?: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  // A save conflict never reaches a load state; it maps to the generic failure if it does.
  const key = kind === "conflict" || kind === "unknown" ? "failed" : kind;
  const retryable = key === "offline" || key === "failed";
  return (
    <View style={styles.state} testID={`amble-routing-state-${key}`}>
      <Text style={styles.stateTitle} accessibilityRole="header">
        {t(`ambleRouting.state.${key}Title`)}
      </Text>
      <Text style={styles.muted}>{t(`ambleRouting.state.${key}Body`)}</Text>
      {detail ? (
        <Text style={styles.muted} testID="amble-routing-state-detail">
          {t("ambleRouting.state.detail", { detail })}
        </Text>
      ) : null}
      {retryable ? (
        <Button size="sm" variant="secondary" onPress={onRetry} testID="amble-routing-retry">
          {t("ambleRouting.state.retry")}
        </Button>
      ) : null}
    </View>
  );
}

function manualOnlyLoginServices(rows: RoutingRowModel[]): string[] {
  const services = new Set<string>();
  for (const row of rows) {
    if (row.manualOnly && row.subscription && row.serviceLabel) services.add(row.serviceLabel);
  }
  return [...services];
}

/** The ordered routing list for one host, driven by a controller the caller owns. */
export function AmbleRoutingPanel({
  controller,
  catalog,
  showSubscriptionLoginWarning = true,
  visible = true,
  onOpenConnections,
}: AmbleRoutingPanelProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [adding, setAdding] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const loaded = state.load.phase === "loaded";

  useEffect(() => {
    if (!visible || !loaded) return;
    const timer = setInterval(() => void controller.refreshUsage(), USAGE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [controller, loaded, visible]);

  // Health staleness needs its own clock; the cooldown timer below only wakes at cooldown ends.
  const [healthNowMs, setHealthNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!visible || !loaded) return;
    const timer = setInterval(() => setHealthNowMs(Date.now()), HEALTH_TICK_MS);
    return () => clearInterval(timer);
  }, [loaded, visible]);

  const rows = useMemo(
    () =>
      buildRows({
        entries: state.entries,
        catalog,
        snapshot: state.snapshot,
        usage: state.usage,
        activeEntryId: state.activeEntryId,
        nowMs,
      }),
    [catalog, nowMs, state.activeEntryId, state.entries, state.snapshot, state.usage],
  );

  // Wake exactly when the earliest visible cooldown clears so its row stops claiming one.
  const nextEnd = nextCooldownEnd(rows, nowMs);
  useEffect(() => {
    setNowMs(Date.now());
    if (nextEnd === null) return;
    const timer = setTimeout(
      () => setNowMs(Date.now()),
      Math.min(Math.max(nextEnd - Date.now(), 0) + 250, MAX_TIMER_MS),
    );
    return () => clearTimeout(timer);
  }, [nextEnd, state.usage]);

  const openAdd = useCallback(() => setAdding(true), []);
  const closeAdd = useCallback(() => setAdding(false), []);
  const retry = useCallback(() => void controller.load(), [controller]);
  const toggleReturn = useCallback(
    (value: boolean) => controller.setReturnToTop(value),
    [controller],
  );

  if (state.load.phase === "loading") {
    return (
      <View style={styles.state} testID="amble-routing-loading">
        <ThemedSpinner uniProps={spinnerColor} />
        <Text style={styles.muted}>{t("ambleRouting.loading")}</Text>
      </View>
    );
  }
  if (state.load.phase === "error") {
    const { kind, code, message } = state.load;
    return <StateMessage kind={kind} detail={code ?? message} onRetry={retry} />;
  }

  // The host decides which subscription logins are manual-only; the page only reports it.
  const warnings = showSubscriptionLoginWarning ? manualOnlyLoginServices(rows) : [];
  const empty = state.entries.length === 0;
  const health = deriveRoutingHealth({
    health: state.health,
    receivedAtMs: state.healthReceivedAtMs,
    readFailed: state.usageStale,
    readSucceeded: state.usageRead,
    nowMs: healthNowMs,
  });
  const servingId =
    health.kind === "running" || health.kind === "failing_over" ? health.entryId : undefined;
  const servingRow = rows.find((row) => row.entry.id === servingId);
  const servingName = servingRow
    ? (servingRow.entry.label ?? servingRow.connectionLabel ?? servingRow.modelLabel)
    : null;

  let footer: ReactNode = null;
  if (adding) {
    footer = (
      <AddModelForm
        entries={state.entries}
        catalog={catalog}
        onAdd={controller.addEntry}
        onClose={closeAdd}
        onOpenConnections={onOpenConnections}
      />
    );
  } else if (!empty) {
    footer = (
      <View style={styles.addRow}>
        <Button size="sm" variant="secondary" onPress={openAdd} testID="amble-routing-add-open">
          {t("ambleRouting.add.open")}
        </Button>
        {state.saving ? <Text style={styles.muted}>{t("ambleRouting.saving")}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.container} testID="amble-routing-panel">
      <RoutingHealthIndicator status={health} entryName={servingName} />
      <DisclosureNotice />
      {state.diagnostic ? (
        <View style={styles.alert} role="note" testID="amble-routing-diagnostic">
          <View style={styles.diagnosticText}>
            <Text style={styles.stateTitle}>{t("ambleRouting.diagnostic.title")}</Text>
            <Text style={styles.muted}>{t("ambleRouting.diagnostic.body")}</Text>
            <Text style={styles.muted}>
              {t("ambleRouting.state.detail", {
                detail: state.diagnostic.message
                  ? `${state.diagnostic.code}: ${state.diagnostic.message}`
                  : state.diagnostic.code,
              })}
            </Text>
          </View>
        </View>
      ) : null}
      <Text style={styles.muted} testID="amble-routing-disclosure">
        {t("ambleRouting.disclosure.header")}
      </Text>
      {state.saveError ? (
        <View style={styles.alert} accessibilityRole="alert" testID="amble-routing-save-error">
          <Text style={styles.alertText}>
            {t(`ambleRouting.saveError.${state.saveError}`)}
            {state.saveCode ? ` ${t("ambleRouting.state.detail", { detail: state.saveCode })}` : ""}
          </Text>
          <Button size="sm" variant="ghost" onPress={controller.dismissSaveError}>
            {t("ambleRouting.saveError.dismiss")}
          </Button>
        </View>
      ) : null}
      {empty ? (
        <View style={styles.empty} testID="amble-routing-empty">
          <Text style={styles.stateTitle} accessibilityRole="header">
            {t("ambleRouting.emptyTitle")}
          </Text>
          <Text style={styles.muted}>{t("ambleRouting.emptyBody")}</Text>
          {adding ? null : (
            <Button size="sm" onPress={openAdd} testID="amble-routing-add-open">
              {t("ambleRouting.add.open")}
            </Button>
          )}
        </View>
      ) : (
        <SettingsCard testID="amble-routing-card">
          <RoutingList
            rows={rows}
            nowMs={nowMs}
            compact={compact}
            onMove={controller.move}
            onRemove={controller.removeEntry}
            onToggle={controller.setEnabled}
            onModeChange={controller.setDefaultMode}
            onAcceptDefaultModeChange={controller.setAcceptProviderDefaultMode}
            onReorder={controller.reorder}
          />
        </SettingsCard>
      )}
      {listLevelWarnings(state.snapshot).map((warning) => (
        <Text key={warning.code} style={styles.warning} testID="amble-routing-list-warning">
          {warning.message}
        </Text>
      ))}
      {warnings.map((service) => (
        <Text key={service} style={styles.warning} testID="amble-routing-login-warning">
          {t("ambleRouting.disclosure.multipleLogins", { service })}
        </Text>
      ))}
      {footer}
      <SettingsCard>
        <SettingsRow
          label={t("ambleRouting.returnToTop.label")}
          hint={t("ambleRouting.returnToTop.hint")}
          stackOnCompact
        >
          <Switch
            value={state.returnToTopWhenReset}
            onValueChange={toggleReturn}
            accessibilityLabel={t("ambleRouting.returnToTop.label")}
            testID="amble-routing-return-to-top"
          />
        </SettingsRow>
      </SettingsCard>
      {state.usageStale ? (
        <Text style={styles.muted} testID="amble-routing-usage-stale">
          {t("ambleRouting.status.stale")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4], maxWidth: theme.contentMaxWidth },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  state: { gap: theme.spacing[2], alignItems: "flex-start", paddingVertical: theme.spacing[4] },
  stateTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  empty: {
    gap: theme.spacing[2],
    alignItems: "flex-start",
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  alert: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.statusDanger,
  },
  diagnosticText: { flex: 1, gap: theme.spacing[1] },
  alertText: { flex: 1, color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  addRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
}));
