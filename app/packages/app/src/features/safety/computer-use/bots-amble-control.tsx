import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { Switch } from "@/components/ui/switch";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { AMBLE_CONTROL_OFF, type ComputerUseState, type OwnerRequest } from "./settings-section";

/**
 * The owner's switch for letting Bots control Amble, shown in the Bots settings. It sits on top of
 * "Let agents control Amble" in Settings > Computer use: it does nothing while that is off, and a
 * Bot then follows that setting's mode. Like the rest of computer use it is written only by the
 * local owner, so a paired device sees nothing here.
 */
export function BotsAmbleControlSetting({ serverId }: { serverId: string }) {
  const isLocal = useIsLocalDaemon(serverId);
  const request = getElectronHost()?.remoteOwner?.computerUse as OwnerRequest | undefined;
  if (!isLocal || !request) return null;
  return <LocalBotsAmbleControl request={request} />;
}

function LocalBotsAmbleControl({ request }: { request: OwnerRequest }) {
  const { t } = useTranslation();
  const [state, setState] = useState<ComputerUseState | null>(null);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(true);

  const send = useCallback(
    async (change?: Parameters<OwnerRequest>[0]) => {
      inFlight.current = true;
      setPending(true);
      setFailed(false);
      try {
        setState(await request(change));
      } catch {
        // A refused write is shown as failed, and what is saved is read again.
        setFailed(change !== undefined);
        if (change) setState(await request().catch(() => null));
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    },
    [request],
  );

  useEffect(() => {
    void send();
  }, [send]);

  const control = state?.ambleControl ?? AMBLE_CONTROL_OFF;
  const mainOn = state?.enabled === true && control.enabled;

  const change = useCallback(
    (bots: boolean) => {
      if (!state || inFlight.current) return;
      void send({
        enabled: state.enabled,
        appAllowlist: state.appAllowlist,
        ambleControl: { ...control, bots },
      });
    },
    [control, send, state],
  );
  const toggle = useCallback(
    (next: boolean) => {
      if (!next) {
        change(false);
        return;
      }
      void confirmDialog({
        title: t("computerUseAmble.botsConfirmTitle"),
        message: t("computerUseAmble.botsInfo"),
        confirmLabel: t("computerUseAmble.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed) change(true);
        return undefined;
      });
    },
    [change, t],
  );

  const riskInfo = useMemo(() => <BotsRiskInfo />, []);
  if (!state) return null;
  return (
    <View style={settingsStyles.card} testID="bots-amble-control">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <View style={styles.titleRow}>
            <Text style={settingsStyles.rowTitle}>{t("computerUseAmble.botsTitle")}</Text>
            <SettingsInfoTip
              title={t("computerUseAmble.botsInfoTitle")}
              info={riskInfo}
              accessibilityLabel={t("computerUseAmble.botsInfoLabel")}
              testID="bots-amble-control-info"
            />
          </View>
          <Text style={settingsStyles.rowHint}>
            {t(mainOn ? "computerUseAmble.botsHint" : "computerUseAmble.botsNeedsMain")}
          </Text>
          <Text style={settingsStyles.rowHint} testID="bots-amble-control-warning">
            {t("computerUseAmble.botsWarning")}
          </Text>
          {failed ? (
            <Text style={settingsStyles.rowError} accessibilityRole="alert">
              {t("computerUseAmble.saveFailed")}
            </Text>
          ) : null}
        </View>
        <Switch
          value={mainOn && control.bots === true}
          onValueChange={toggle}
          disabled={pending || !mainOn}
          accessibilityLabel={t("computerUseAmble.botsTitle")}
          testID="bots-amble-control-toggle"
        />
      </View>
    </View>
  );
}

function BotsRiskInfo() {
  const { t } = useTranslation();
  return (
    <>
      <Text style={{ fontWeight: "600" }}>{t("computerUseAmble.botsInfoTitle")}</Text>
      {"\n"}
      {t("computerUseAmble.botsInfo")}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  titleRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
}));
