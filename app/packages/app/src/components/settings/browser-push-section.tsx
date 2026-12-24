import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { isNative } from "@/constants/platform";
import { BROWSER_PUSH_ALLOWED_EVENT, browserPushAvailable } from "@/push-notifications/browser";
import { useSessionStore } from "@/stores/session-store";

/** A browser tab asks for permission only from a press, so the press lives here. */
export function BrowserPushSection() {
  const { t } = useTranslation();
  const supported = useSessionStore((state) =>
    Object.values(state.sessions).some((session) => session.serverInfo?.features?.webPushPublicKey),
  );
  const [permission, setPermission] = useState(() =>
    !isNative && browserPushAvailable() ? Notification.permission : null,
  );
  const allow = useCallback(async () => {
    const next = await Notification.requestPermission();
    setPermission(next);
    if (next === "granted") window.dispatchEvent(new Event(BROWSER_PUSH_ALLOWED_EVENT));
  }, []);
  if (!supported || !permission) return null;
  let hint = t("browserPush.off");
  if (permission === "granted") hint = t("browserPush.on");
  else if (permission === "denied") hint = t("browserPush.blocked");
  return (
    <SettingsSection title={t("browserPush.title")} testID="notifications-browser-push-section">
      <SettingsCard>
        <SettingsRow label={t("browserPush.label")} hint={hint}>
          {permission === "default" ? (
            <Button variant="outline" size="sm" onPress={() => void allow()}>
              {t("browserPush.allow")}
            </Button>
          ) : null}
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
