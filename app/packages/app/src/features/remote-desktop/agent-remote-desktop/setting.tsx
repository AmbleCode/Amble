import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

interface SettingState {
  enabled: boolean;
  available: boolean;
}

type OwnerRequest = (
  input: { readRemoteDesktop: true } | { remoteDesktopEnabled: boolean },
) => Promise<SettingState>;

/**
 * "Agents can control this computer" (ADR-0165). Read and written by the local owner over the computer-use owner
 * call, so only someone at this computer can turn it on. An older desktop build refuses the call and shows nothing.
 */
export function AgentRemoteDesktopSetting({ serverId }: { serverId: string }) {
  const isLocal = useIsLocalDaemon(serverId);
  // The bridge types this call for computer use; the desktop also accepts these two shapes.
  const request = getElectronHost()?.remoteOwner?.computerUse as unknown as
    | OwnerRequest
    | undefined;
  return isLocal && request ? <LocalSetting key={serverId} request={request} /> : null;
}

function LocalSetting({ request }: { request: OwnerRequest }) {
  const { t } = useTranslation();
  const [state, setState] = useState<SettingState | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const requestRef = useRef(request);
  requestRef.current = request;

  const apply = useCallback(async (input: Parameters<OwnerRequest>[0]) => {
    inFlight.current = true;
    setPending(true);
    setFailed(false);
    try {
      const next = await requestRef.current(input);
      if (typeof next?.available === "boolean") setState(next);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }, []);

  useEffect(() => {
    void apply({ readRemoteDesktop: true });
  }, [apply]);

  const toggle = useCallback(
    (enabled: boolean) => {
      if (inFlight.current) return;
      if (!enabled) {
        void apply({ remoteDesktopEnabled: false });
        return;
      }
      void confirmDialog({
        title: t("agentRemoteDesktopSetting.confirmTitle"),
        message: t("agentRemoteDesktopSetting.confirmMessage"),
        confirmLabel: t("agentRemoteDesktopSetting.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed && !inFlight.current) void apply({ remoteDesktopEnabled: true });
        return undefined;
      });
    },
    [apply, t],
  );

  if (!state) return null;
  let status = t(state.enabled ? "agentRemoteDesktopSetting.on" : "agentRemoteDesktopSetting.off");
  if (!state.available) status = t("agentRemoteDesktopSetting.unavailable");

  return (
    <View style={settingsStyles.section}>
      <View style={settingsStyles.card} testID="agent-remote-desktop-settings">
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("agentRemoteDesktopSetting.label")}</Text>
            <Text style={settingsStyles.rowHint}>{t("agentRemoteDesktopSetting.hint")}</Text>
            <Text
              style={failed ? settingsStyles.rowError : settingsStyles.rowHint}
              accessibilityRole={failed ? "alert" : "text"}
            >
              {failed ? t("agentRemoteDesktopSetting.failed") : status}
            </Text>
          </View>
          <Switch
            value={state.enabled}
            onValueChange={toggle}
            disabled={pending}
            accessibilityLabel={t("agentRemoteDesktopSetting.label")}
            testID="agent-remote-desktop-toggle"
          />
        </View>
      </View>
    </View>
  );
}
