// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/components/NotificationSoundSetting.tsx at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: React Native rows in Amble's settings, translated and shortened text.
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection, SettingsSelect } from "@/components/settings";
import { isNative, isWeb } from "@/constants/platform";
import { useDesktopSettings } from "@/desktop/settings/desktop-settings";
import {
  saveNotificationSound,
  useNotificationSound,
  type NotificationSoundChoice,
} from "./choice";
import { playTone } from "./player";
import { TONE_IDS } from "./tones";

function NotificationSoundCard({ muted }: { muted: boolean }) {
  const { t } = useTranslation();
  const choice = useNotificationSound();
  const options = useMemo(
    () =>
      (["system", ...TONE_IDS] as const).map((value) => ({
        value,
        label: t(`settings.notifications.tone.${value}`),
      })),
    [t],
  );
  const pick = useCallback((next: NotificationSoundChoice) => {
    saveNotificationSound(next);
    if (next !== "system") playTone(next);
  }, []);
  let hint = t(`settings.notifications.tone.${choice === "system" ? "systemHint" : "toneHint"}`);
  if (muted) hint = t("settings.notifications.tone.mutedHint");
  return (
    <SettingsCard testID="notification-tone-card">
      <SettingsSelect
        label={t("settings.notifications.tone.label")}
        hint={hint}
        value={choice}
        options={options}
        onValueChange={pick}
        testID="notification-tone-select"
      />
    </SettingsCard>
  );
}

/** Inside the desktop app's Sound & test section, where Play sound is the mute. */
export function DesktopNotificationSoundPicker() {
  const { settings } = useDesktopSettings();
  return <NotificationSoundCard muted={!settings.notifications.playSound} />;
}

/** A browser has no Sound & test section, so the picker gets its own. Phones use it too. */
export function WebNotificationSoundSection() {
  const { t } = useTranslation();
  if (!isWeb && !isNative) return null;
  return (
    <SettingsSection title={t("settings.notifications.tone.section")} testID="notification-tone">
      <NotificationSoundCard muted={false} />
    </SettingsSection>
  );
}
