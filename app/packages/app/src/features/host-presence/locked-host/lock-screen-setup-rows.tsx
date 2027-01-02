import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { getDesktopHost, type ElevatedSetupState } from "@/desktop/host";

/** How long after opening the administrator window the state is asked again. */
const REFRESH_MS = 3_000;

/**
 * Windows only, on the computer itself: installs or removes lock screen access. The
 * administrator window it opens says what changes and asks before doing it.
 */
export function LockScreenSetupRows() {
  const { t } = useTranslation();
  const [state, setState] = useState<ElevatedSetupState | null>(null);
  const run = useCallback(async (action: "status" | "setup" | "remove") => {
    const setup = getDesktopHost()?.elevatedInput?.setup;
    if (!setup) return;
    const next = await setup(action).catch(() => null);
    if (next) setState(next);
  }, []);
  useEffect(() => {
    void run("status");
  }, [run]);
  const started = state?.state === "started";
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => void run("status"), REFRESH_MS);
    return () => clearInterval(timer);
  }, [started, run]);
  const add = useCallback(() => void run("setup"), [run]);
  const remove = useCallback(() => void run("remove"), [run]);

  // The desktop build answers "unavailable" everywhere but Windows.
  if (!state || state.state === "unavailable") return null;
  const allUsers = state.state !== "needs-all-users";
  let hint = t("elevatedInput.setupHint");
  if (!allUsers) hint = t("elevatedInput.setupNeedsAllUsers");
  else if (state.state === "declined") hint = t("elevatedInput.setupDeclined");
  return (
    <View style={settingsStyles.rowBorder}>
      <SettingsRow label={t("elevatedInput.setupLabel")} hint={hint} testID="lock-screen-setup">
        {allUsers ? (
          <Button variant="outline" size="sm" onPress={add}>
            {t("elevatedInput.setupAdd")}
          </Button>
        ) : null}
        {allUsers && state.installed ? (
          <Button variant="ghost" size="sm" onPress={remove}>
            {t("elevatedInput.setupRemove")}
          </Button>
        ) : null}
      </SettingsRow>
    </View>
  );
}
