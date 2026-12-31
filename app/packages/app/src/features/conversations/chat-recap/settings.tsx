import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";

const THRESHOLDS = [0, 60, 70, 80, 90];

function useHostPatch(serverId: string) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();
  const save = useCallback(
    async (patch: { chatRecaps?: boolean; autoCompactAtPercent?: number }) => {
      setIsSaving(true);
      setError(undefined);
      const saved = await patchConfig(patch).catch(() => undefined);
      if (!saved) setError(t("chatRecapCompact.failed"));
      setIsSaving(false);
    },
    [patchConfig, t],
  );
  return { config, save, isSaving, error };
}

/** Host-wide, off by default. Absent on a host without recaps. */
export function ChatRecapSettingRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, save, isSaving, error } = useHostPatch(serverId);
  const change = useCallback((next: boolean) => void save({ chatRecaps: next }), [save]);
  if (typeof config?.chatRecaps !== "boolean") return null;
  return (
    <SettingsRow
      label={t("chatRecapCompact.recapLabel")}
      hint={t("chatRecapCompact.recapHint")}
      error={error}
      testID="chatRecaps-setting"
    >
      <Switch
        value={config.chatRecaps}
        onValueChange={change}
        disabled={isSaving}
        accessibilityLabel={t("chatRecapCompact.recapLabel")}
        testID="chatRecaps-switch"
      />
    </SettingsRow>
  );
}

/** Host-wide "compact at N%". Absent on a host without it. */
export function AutoCompactSettingRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, save, error } = useHostPatch(serverId);
  const current = config?.autoCompactAtPercent;
  const options = useMemo(() => {
    // A value set in config.json stays visible beside the presets.
    const values =
      current === undefined || THRESHOLDS.includes(current)
        ? THRESHOLDS
        : [...THRESHOLDS, current].sort((a, b) => a - b);
    return values.map((value) => ({
      value: String(value),
      label: value ? `${value}%` : t("chatRecapCompact.off"),
    }));
  }, [current, t]);
  const change = useCallback(
    (next: string) => void save({ autoCompactAtPercent: Number(next) }),
    [save],
  );
  if (current === undefined) return null;
  return (
    <SettingsRow
      label={t("chatRecapCompact.compactLabel")}
      hint={t("chatRecapCompact.compactHint")}
      error={error}
      testID="autoCompactAtPercent-setting"
    >
      <SegmentedControl options={options} value={String(current)} onValueChange={change} wrap />
    </SettingsRow>
  );
}
