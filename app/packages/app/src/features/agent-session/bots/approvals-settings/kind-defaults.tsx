import { useCallback, useEffect, useState } from "react";
import { Switch } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotAskKind } from "@getpaseo/protocol/bot-connections";
import { SettingsRow } from "@/components/settings";
import { requestBotAskKinds, supportsBotApprovalDefaults } from "../host-capabilities";

const SWITCHES = [
  ["delete", "botsSettings.approvalsKindDelete", "botsSettings.approvalsKindAllowHint"],
  ["send", "botsSettings.approvalsKindSend", "botsSettings.approvalsKindAllowHint"],
  ["post", "botsSettings.approvalsKindPost", "botsSettings.approvalsKindAllowHint"],
  ["other", "botsSettings.approvalsKindOther", "botsSettings.approvalsKindOtherHint"],
] as const;

/** The kinds this computer asks about every time, and the Owner's change to one of them. */
export function useAskKinds(serverId: string, onError: (error: unknown) => void) {
  const supported = supportsBotApprovalDefaults(serverId);
  const [kinds, setKinds] = useState<readonly BotAskKind[] | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!supported) return;
    requestBotAskKinds(serverId, { action: "access_read_kinds" }).then(
      (result) => alive && setKinds(result.askEveryTime),
      (error) => alive && onError(error),
    );
    return () => {
      alive = false;
    };
  }, [serverId, supported, onError]);
  const change = useCallback(
    async (kind: BotAskKind, askEveryTime: boolean) => {
      setSaving(true);
      try {
        const request = { action: "access_set_kind", kind, askEveryTime } as const;
        setKinds((await requestBotAskKinds(serverId, request)).askEveryTime);
      } catch (error) {
        onError(error);
      }
      setSaving(false);
    },
    [serverId, onError],
  );
  return { supported, kinds, saving, change };
}

function KindSwitch({
  kind,
  label,
  offHint,
  value,
  disabled,
  onChange,
}: {
  kind: BotAskKind;
  label: string;
  offHint: string;
  value: boolean;
  disabled: boolean;
  onChange(kind: BotAskKind, askEveryTime: boolean): void;
}) {
  const { t } = useTranslation();
  const change = useCallback((next: boolean) => onChange(kind, next), [kind, onChange]);
  const every = t("botsSettings.approvalsKindAskHint");
  return (
    <SettingsRow label={label} hint={value ? every : offHint}>
      <Switch
        value={value}
        onValueChange={change}
        disabled={disabled}
        accessibilityLabel={`${label}: ${every}`}
        testID={`approvals-kind-${kind}`}
      />
    </SettingsRow>
  );
}

/** A switch only ever adds asking. Paying, sharing and sign-ins have none: they already always ask. */
export function KindDefaults({
  state,
  editable,
}: {
  state: ReturnType<typeof useAskKinds>;
  editable: boolean;
}) {
  const { t } = useTranslation();
  const { supported, kinds, saving, change } = state;
  const onChange = useCallback(
    (kind: BotAskKind, next: boolean) => void change(kind, next),
    [change],
  );
  return (
    <>
      <SettingsRow
        label={t("botsSettings.approvalsKindAsk")}
        hint={t("botsSettings.approvalsKindAskHint")}
      />
      <SettingsRow
        label={t("botsSettings.approvalsKindSignIn")}
        hint={t("botsSettings.approvalsKindSignInHint")}
      />
      {supported ? (
        SWITCHES.map(([kind, label, offHint]) => (
          <KindSwitch
            key={kind}
            kind={kind}
            label={t(label)}
            offHint={t(offHint)}
            value={kinds?.includes(kind) ?? false}
            disabled={!editable || saving || kinds === null}
            onChange={onChange}
          />
        ))
      ) : (
        <>
          <SettingsRow
            label={t("botsSettings.approvalsKindAllow")}
            hint={t("botsSettings.approvalsKindAllowHint")}
          />
          <SettingsRow
            label={t("botsSettings.approvalsKindOther")}
            hint={t("botsSettings.approvalsKindOtherHint")}
          />
        </>
      )}
    </>
  );
}
