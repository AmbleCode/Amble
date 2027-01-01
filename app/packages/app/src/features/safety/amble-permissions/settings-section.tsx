import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSwitch } from "@/components/settings";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

type OwnerRequest = (input?: { on: boolean }) => Promise<{ on: boolean }>;

/**
 * The one switch over Amble's own checks. Only the host owner, over local IPC, reads or changes it,
 * so it renders nothing for a paired client.
 */
export function AmblePermissionsSettingsSection({ serverId }: { serverId: string }) {
  const isLocal = useIsLocalDaemon(serverId);
  const request = isLocal ? getElectronHost()?.remoteOwner?.amblePermissions : undefined;
  return request ? <LocalSwitch key={serverId} request={request} /> : null;
}

function LocalSwitch({ request }: { request: OwnerRequest }) {
  const { t } = useTranslation();
  const [on, setOn] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const apply = useCallback(
    async (change?: { on: boolean }) => {
      if (busy.current) return;
      busy.current = true;
      try {
        setOn((await request(change)).on);
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        busy.current = false;
      }
    },
    [request],
  );

  useEffect(() => {
    void apply();
  }, [apply]);

  const change = useCallback(
    (next: boolean) => {
      if (next) {
        void apply({ on: true });
        return;
      }
      void confirmDialog({
        title: t("browserPressGuard.master.confirmTitle"),
        message: t("browserPressGuard.master.warn"),
        confirmLabel: t("browserPressGuard.master.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
        defaultCancel: true,
      }).then((confirmed) => {
        if (confirmed) void apply({ on: false });
        return undefined;
      });
    },
    [apply, t],
  );

  if (on === null && !failed) return null;
  // A failed read shows only the error, never a state the host did not report.
  const hint = failed
    ? undefined
    : t(on ? "browserPressGuard.master.hintOn" : "browserPressGuard.master.hintOff");
  return (
    <View style={settingsStyles.section} testID="amble-permissions">
      <SettingsCard>
        <SettingsSwitch
          label={t("browserPressGuard.master.title")}
          hint={hint}
          error={failed ? t("browserPressGuard.failed") : undefined}
          value={on === true}
          onValueChange={change}
          testID="amble-permissions-switch"
        />
      </SettingsCard>
    </View>
  );
}
