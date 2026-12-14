import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsAction,
  SettingsCard,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import { readCallableChats } from "./chats";
import { TAP_ACTIONS, type TapAction } from "./model";
import { assistantModule, type AssistantModule } from "./native";
import { useHandsFreeStore } from "./store";

const RECENT = "recent";

/** Settings > General, Android builds only. */
export function HandsFreeVoiceSettings() {
  return assistantModule ? <HandsFreeSection module={assistantModule} /> : null;
}

function HandsFreeSection({ module }: { module: AssistantModule }) {
  const { t } = useTranslation();
  const { enabled, target, oneTap, twoTaps, update } = useHandsFreeStore();
  const [chats] = useState(() =>
    readCallableChats().chats.toSorted((a, b) => b.lastActivityAt - a.lastActivityAt),
  );
  const chatKey = target ? JSON.stringify([target.serverId, target.agentId]) : RECENT;
  const chatOptions = [
    { value: RECENT, label: t("handsFree.mostRecent") },
    ...chats.slice(0, 20).map((chat) => ({
      value: JSON.stringify([chat.serverId, chat.agentId]),
      label: chat.title,
    })),
  ];
  // A chosen chat that is not listed now stays chosen.
  if (!chatOptions.some((option) => option.value === chatKey))
    chatOptions.push({ value: chatKey, label: t("handsFree.chosenChat") });
  const tapOptions = TAP_ACTIONS.map((value) => ({
    value,
    label: t(`handsFree.actions.${value}`),
  }));

  // Also applied by the host; doing it here makes the choice usable before leaving the page.
  useEffect(() => {
    module.setEnabled(enabled);
  }, [module, enabled]);

  const setEnabled = useCallback((next: boolean) => update({ enabled: next }), [update]);
  const setChat = useCallback(
    (key: string) => {
      if (key === RECENT) return update({ target: null });
      const [serverId, agentId] = JSON.parse(key) as [string, string];
      return update({ target: { serverId, agentId } });
    },
    [update],
  );
  const setOneTap = useCallback((next: TapAction) => update({ oneTap: next }), [update]);
  const setTwoTaps = useCallback((next: TapAction) => update({ twoTaps: next }), [update]);
  const openSettings = useCallback(() => module.openAssistantSettings(), [module]);

  return (
    <SettingsSection title={t("handsFree.title")} testID="hands-free-voice">
      <SettingsCard>
        <SettingsSwitch
          label={t("handsFree.enable")}
          hint={t("handsFree.enableHint")}
          value={enabled}
          onValueChange={setEnabled}
        />
        {enabled ? (
          <SettingsAction
            key="assistant"
            label={t("handsFree.assistant")}
            actionLabel={t("handsFree.open")}
            onPress={openSettings}
          />
        ) : null}
        {enabled ? (
          <SettingsSelect
            key="chat"
            label={t("handsFree.chat")}
            value={chatKey}
            options={chatOptions}
            onValueChange={setChat}
          />
        ) : null}
        {enabled ? (
          <SettingsSelect
            key="one"
            label={t("handsFree.oneTap")}
            value={oneTap}
            options={tapOptions}
            onValueChange={setOneTap}
          />
        ) : null}
        {enabled ? (
          <SettingsSelect
            key="two"
            label={t("handsFree.twoTaps")}
            value={twoTaps}
            options={tapOptions}
            onValueChange={setTwoTaps}
          />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}
