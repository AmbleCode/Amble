import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { HOST_WAKE_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { isHostWakeEnabled } from "./build-policy";
import { refreshHostWakeGrant } from "./host-wake-registry";
import { WakeSetupDetails, WakeSetupToggle, useWakeSetupDisclosure } from "./wake-setup";

// COMPAT(developerRole): a stored "developer" wake threshold is read as Owner-only and rewritten
// as "owner" on the next save; remove after 2027-05-16.
type WakeRole = "owner";
type RenderRows = (rows: ReactNode) => ReactNode;

/** Overview composes these rows into its existing host options card. */
export function HostWakeSettingsSection({
  serverId,
  renderRows,
  revealSetup = false,
}: {
  serverId: string;
  renderRows: RenderRows;
  revealSetup?: boolean;
}) {
  const supported = useHostFeature(serverId, "hostWakePolicy");
  return isHostWakeEnabled() && supported ? (
    <WakeSettings
      key={serverId}
      serverId={serverId}
      renderRows={renderRows}
      revealSetup={revealSetup}
    />
  ) : (
    renderRows(null)
  );
}

function WakeSettings({
  serverId,
  renderRows,
  revealSetup,
}: {
  serverId: string;
  renderRows: RenderRows;
  revealSetup: boolean;
}) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const { config, isLoading, patchConfig } = useDaemonConfig(serverId);
  const rule = config?.features?.remoteAccess?.wake;
  const enabled = rule?.enabled ?? false;
  const role: WakeRole = "owner";
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const save = useCallback(
    async (nextEnabled: boolean, minimumRole: WakeRole) => {
      if (!connected || !canManage || !config || inFlight.current) return;
      inFlight.current = true;
      setSaving(true);
      setFailed(false);
      try {
        const result = await patchConfig({
          features: { remoteAccess: { wake: { enabled: nextEnabled, minimumRole } } },
        });
        const echoed = result?.features?.remoteAccess?.wake;
        if (echoed?.enabled !== nextEnabled || echoed.minimumRole !== minimumRole)
          throw new Error(HOST_WAKE_DIAGNOSTIC_CODES.SAVE_FAILED);
        refreshHostWakeGrant(serverId);
      } catch {
        if (mounted.current) setFailed(true);
      } finally {
        inFlight.current = false;
        if (mounted.current) setSaving(false);
      }
    },
    [canManage, config, connected, patchConfig, serverId],
  );
  const changeEnabled = useCallback((value: boolean) => void save(value, role), [role, save]);
  const disabled = !connected || !canManage || !config || saving;
  const setup = useWakeSetupDisclosure(revealSetup);
  return renderRows(
    <View style={[settingsStyles.row, styles.rows]} testID="host-wake-settings">
      <View style={styles.rowLine}>
        <Text style={[settingsStyles.rowTitle, styles.label]}>{t("settings.host.wake.allow")}</Text>
        <Switch
          value={enabled}
          onValueChange={changeEnabled}
          disabled={disabled}
          accessibilityLabel={t("settings.host.wake.allow")}
          testID="host-wake-enabled"
        />
      </View>
      <View style={styles.rowLine}>
        <Text style={[settingsStyles.rowHint, styles.label, styles.hintInline]}>
          {t("settings.host.wake.sameNetwork")}
        </Text>
        <WakeSetupToggle
          expanded={setup.expanded}
          onToggle={setup.toggle}
          style={styles.setupToggle}
        />
      </View>
      {setup.expanded ? <WakeSetupDetails /> : null}
      {config ? null : (
        <Text style={settingsStyles.rowHint}>
          {t(isLoading ? "settings.host.wake.loading" : "settings.host.wake.unavailable")}
        </Text>
      )}
      {!connected ? (
        <Text style={settingsStyles.rowHint}>{t("settings.host.wake.offline")}</Text>
      ) : null}
      {!canManage ? (
        <Text style={settingsStyles.rowHint}>{t("settings.host.wake.ownerOnly")}</Text>
      ) : null}
      {failed ? (
        <Text style={settingsStyles.rowError} accessibilityRole="alert">
          {t("settings.host.wake.saveFailed", { code: HOST_WAKE_DIAGNOSTIC_CODES.SAVE_FAILED })}
        </Text>
      ) : null}
    </View>,
  );
}

const styles = StyleSheet.create((theme) => ({
  rows: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[2] },
  rowLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  label: { flexShrink: 1 },
  hintInline: { marginTop: 0 },
  setupToggle: { alignSelf: "center", marginRight: -theme.spacing[3] },
}));
