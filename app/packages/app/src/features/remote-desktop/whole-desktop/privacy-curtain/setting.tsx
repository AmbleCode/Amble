import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";

interface SettingState {
  enabled: boolean;
  available: boolean;
}

type OwnerRequest = (
  input: { readPrivacyCurtain: true } | { privacyCurtainEnabled: boolean },
) => Promise<SettingState>;

/**
 * "Hide this computer's screen". Read and written by the local owner over the computer-use owner
 * call, so only someone at this computer can change it. It shows only where the computer can
 * actually hide its screen: other computers, and older desktop builds, show nothing.
 */
export function PrivacyCurtainSetting({ serverId }: { serverId: string }) {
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
    void apply({ readPrivacyCurtain: true });
  }, [apply]);

  const toggle = useCallback(
    (enabled: boolean) => {
      if (inFlight.current) return;
      void apply({ privacyCurtainEnabled: enabled });
    },
    [apply],
  );

  if (!state?.available) return null;

  return (
    <View style={settingsStyles.section}>
      <View style={settingsStyles.card} testID="privacy-curtain-settings">
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("remoteDesktopPrivacyCurtain.label")}</Text>
            <Text style={settingsStyles.rowHint}>{t("remoteDesktopPrivacyCurtain.hint")}</Text>
            <Text
              style={failed ? settingsStyles.rowError : settingsStyles.rowHint}
              accessibilityRole={failed ? "alert" : "text"}
            >
              {failed
                ? t("remoteDesktopPrivacyCurtain.failed")
                : t(
                    state.enabled
                      ? "remoteDesktopPrivacyCurtain.on"
                      : "remoteDesktopPrivacyCurtain.off",
                  )}
            </Text>
          </View>
          <Switch
            value={state.enabled}
            onValueChange={toggle}
            disabled={pending}
            accessibilityLabel={t("remoteDesktopPrivacyCurtain.label")}
            testID="privacy-curtain-toggle"
          />
        </View>
      </View>
    </View>
  );
}
