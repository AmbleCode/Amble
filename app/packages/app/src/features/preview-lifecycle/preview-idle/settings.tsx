import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_PREVIEW_IDLE_SETTINGS,
  PREVIEW_IDLE_MINUTES,
  PreviewIdleMinutesSchema,
  type PreviewIdleSettings,
} from "@getpaseo/protocol/preview-idle";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsRow } from "@/components/settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

/** A computer too old to report this setting still stops previews on these fixed limits. */
const FIXED_LIMITS_WITHOUT_SETTING: PreviewIdleSettings = { localMinutes: 120, relayMinutes: 30 };

export function PreviewIdleSettingsSection(props: {
  serverId: string | null;
  computerName: string;
}) {
  return <ComputerPreviewIdleSettings key={props.serverId ?? "none"} {...props} />;
}

function ComputerPreviewIdleSettings({
  serverId,
  computerName,
}: {
  serverId: string | null;
  computerName: string;
}) {
  const { t } = useTranslation();
  const { config, isLoading, patchConfig } = useDaemonConfig(serverId);
  const connected = useHostRuntimeIsConnected(serverId ?? "");
  const owner = useSessionStore(
    (state) =>
      serverId !== null &&
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string>();
  const settings =
    config?.previewIdle ?? (config ? FIXED_LIMITS_WITHOUT_SETTING : DEFAULT_PREVIEW_IDLE_SETTINGS);
  const options = PREVIEW_IDLE_MINUTES.map((minutes) => ({
    value: String(minutes),
    label:
      minutes === 0
        ? t("settings.general.preview.never")
        : minutes < 60
          ? t("settings.general.preview.minutes", { count: minutes })
          : t("settings.general.preview.hours", { count: minutes / 60 }),
  }));
  const save = useCallback(
    async (field: keyof PreviewIdleSettings, raw: string) => {
      if (savingRef.current || !connected || !owner || !config?.previewIdle) return;
      const minutes = PreviewIdleMinutesSchema.parse(Number(raw));
      savingRef.current = true;
      setSaving(true);
      setError(undefined);
      try {
        const result = await patchConfig({ previewIdle: { [field]: minutes } });
        if (result?.previewIdle?.[field] !== minutes) throw new Error("PREVIEW_IDLE_SAVE_FAILED");
      } catch {
        setError(t("settings.general.preview.saveFailed"));
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [connected, owner, config?.previewIdle, patchConfig, t],
  );
  const changeLocal = useCallback((value: string) => void save("localMinutes", value), [save]);
  const changeRelay = useCallback((value: string) => void save("relayMinutes", value), [save]);
  let hint = t("settings.general.preview.scope", { computerName });
  if (!connected) hint = t("settings.general.preview.disconnected", { computerName });
  else if (isLoading || !config) hint = t("settings.general.preview.loading");
  else if (!config.previewIdle)
    hint = t("settings.general.preview.updateRequired", { computerName });
  else if (!owner) hint = t("settings.general.preview.ownerRequired", { computerName });
  const disabled = !connected || !owner || !config?.previewIdle || saving;
  if (saving) hint = t("settings.general.preview.saving");
  return (
    <SettingsSection title={t("settings.general.preview.title")}>
      <SettingsCard testID="settings-preview-idle">
        <SettingsRow label={computerName} hint={hint} error={error} />
        <SettingsRow
          label={t("settings.general.preview.compatibility")}
          hint={t("settings.general.preview.olderViewers")}
        />
        <SettingsSelect
          testID="settings-preview-idle-local"
          label={t("settings.general.preview.local")}
          hint={t("settings.general.preview.localHint")}
          value={String(settings.localMinutes)}
          options={options}
          onValueChange={changeLocal}
          disabled={disabled}
        />
        <SettingsSelect
          testID="settings-preview-idle-relay"
          label={t("settings.general.preview.relay")}
          hint={t("settings.general.preview.relayHint")}
          value={String(settings.relayMinutes)}
          options={options}
          onValueChange={changeRelay}
          disabled={disabled}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
