import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsInfoTip, SettingsRow } from "@/components/settings";
import { RowHintText } from "@/components/settings/row-hint-text";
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

  const riskTip = useMemo(
    () => (
      <SettingsInfoTip
        title={t("computerUseAmble.botsInfoTitle")}
        info={BOTS_RISK_INFO}
        accessibilityLabel={t("computerUseAmble.botsInfoLabel")}
        testID="bots-amble-control-info"
      />
    ),
    [t],
  );
  if (!state) return null;
  return (
    <View style={settingsStyles.section}>
      <SettingsCard testID="bots-amble-control">
        <SettingsRow
          label={t("computerUseAmble.botsTitle")}
          labelAccessory={riskTip}
          hint={
            <>
              <RowHintText>
                {t(mainOn ? "computerUseAmble.botsHint" : "computerUseAmble.botsNeedsMain")}
              </RowHintText>
              <RowHintText testID="bots-amble-control-warning">
                {t("computerUseAmble.botsWarning")}
              </RowHintText>
            </>
          }
          error={failed ? t("computerUseAmble.saveFailed") : undefined}
        >
          <Switch
            value={mainOn && control.bots === true}
            onValueChange={toggle}
            disabled={pending || !mainOn}
            accessibilityLabel={t("computerUseAmble.botsTitle")}
            testID="bots-amble-control-toggle"
          />
        </SettingsRow>
      </SettingsCard>
    </View>
  );
}

const BOTS_RISK_INFO = <BotsRiskInfo />;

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
