import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { useHostFeatureMap } from "@/runtime/host-features";
import { hostDisplayName } from "@/types/host-connection";
import { pushEncryptionSupported } from "./key-storage";
import { PUSH_PREVIEW_LEVELS, type PushPreviewLevel } from "./ring";
import {
  loadPushEncryption,
  setPushEncryptionEnabled,
  setPushPreviewLevel,
  usePushEncryption,
} from "./state";

/** Settings > Notifications. Shown only in builds that can open a sealed push. */
export function PushEncryptionSettings() {
  return pushEncryptionSupported ? <Section /> : null;
}

function Section() {
  const { t } = useTranslation();
  const ring = usePushEncryption((state) => state.ring);
  const loaded = usePushEncryption((state) => state.loaded);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void loadPushEncryption().catch(() => setFailed(true));
  }, []);

  const save = useCallback((change: Promise<void>) => {
    setFailed(false);
    void change.catch(() => setFailed(true));
  }, []);
  const toggle = useCallback((value: boolean) => save(setPushEncryptionEnabled(value)), [save]);
  const choose = useCallback(
    (value: string) => save(setPushPreviewLevel(value as PushPreviewLevel)),
    [save],
  );
  const options = useMemo(
    () =>
      PUSH_PREVIEW_LEVELS.map((level) => ({
        value: level,
        label: t(`pushEncryption.preview.${level}.label`),
      })),
    [t],
  );

  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const supported = useHostFeatureMap(serverIds, "pushEncryption");
  const outdated = ring.enabled
    ? hosts.filter(
        (host) => statuses.get(host.serverId) === "online" && supported.get(host.serverId) !== true,
      )
    : [];

  return (
    <SettingsSection title={t("pushEncryption.title")} testID="push-encryption-settings">
      <SettingsCard>
        <SettingsSwitch
          label={t("pushEncryption.enabled.label")}
          hint={failed ? t("pushEncryption.failed") : t("pushEncryption.enabled.hint")}
          value={ring.enabled}
          onValueChange={toggle}
          disabled={!loaded}
          testID="push-encryption-switch"
        />
        {ring.enabled ? (
          <SettingsSelect
            label={t("pushEncryption.preview.title")}
            hint={t(`pushEncryption.preview.${ring.preview}.hint`)}
            value={ring.preview}
            options={options}
            onValueChange={choose}
            testID="push-encryption-preview"
          />
        ) : null}
        {outdated.map((host) => (
          <SettingsRow
            key={host.serverId}
            label={hostDisplayName(host)}
            hint={t("pushEncryption.oldHost")}
          />
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}
