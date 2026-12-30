// The on/off switch of Paseo's Relay row (Apache-2.0, github.com/getpaseo/paseo,
// packages/app/src/devices/relay-row.tsx at 355ff46). Written for Amble's host, which already
// applies `relay.enabled` live: no live status, server form or per-client disconnect list.
import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useRelayNeedsPaidPlan } from "@/features/account-billing/onboarding-plan-gate";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";

/** Turns a computer's Relay connection on or off. A row in a `SettingsCard`. */
export function RelaySwitchRow({ serverId }: { serverId: string }) {
  // COMPAT(relayConfig): added in v0.2.6, remove gate after 2027-01-31.
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.relayConfig === true,
  );
  return supported ? <RelaySwitch serverId={serverId} /> : null;
}

function RelaySwitch({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId, ["relay"]);
  const needsPaidPlan = useRelayNeedsPaidPlan(serverId);
  const change = useMutation({
    mutationFn: (enabled: boolean) => patchConfig({ relay: { enabled } }),
  });
  const { mutate } = change;
  const setEnabled = useCallback(
    async (enabled: boolean) => {
      // This device may be the one connected over Relay, so turning it off always asks.
      if (!enabled) {
        const confirmed = await confirmDialog({
          title: t("devices.relay.offTitle"),
          message: t("devices.relay.offMessage"),
          confirmLabel: t("devices.relay.offAction"),
          cancelLabel: t("common.actions.cancel"),
          destructive: true,
        });
        if (!confirmed) return;
      }
      mutate(enabled);
    },
    [mutate, t],
  );

  const enabled = config?.relay?.enabled;
  if (enabled === undefined) return null;
  const label = t("devices.relay.switchLabel");
  return (
    <SettingsRow label={label} error={change.error?.message} testID="devices-relay-switch-row">
      <Switch
        value={change.isPending ? change.variables : enabled}
        onValueChange={setEnabled}
        // A Free computer may turn Relay off, not on.
        disabled={change.isPending || (needsPaidPlan && !enabled)}
        accessibilityLabel={label}
        testID="devices-relay-switch"
      />
    </SettingsRow>
  );
}
