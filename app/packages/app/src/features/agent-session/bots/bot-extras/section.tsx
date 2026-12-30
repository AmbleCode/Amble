import * as Clipboard from "expo-clipboard";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSwitch } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { SettingsDetailRow } from "@/components/settings/detail-row";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { generateDraftId } from "@/stores/draft-keys";
import type { Dot, DotsData } from "../model";
import { HistorySheet } from "./history-sheet";
import { PlaybooksSheet } from "./playbooks-sheet";
import { useModelName } from "./model-name";
import { savePreset } from "./presets";
import { SavedMessagesSheet } from "./saved-sheet";
import { botExtrasStore, useBotExtras } from "./store";
import { ToldSheet } from "./told-sheet";

type Sheet = "playbooks" | "told" | "history" | "saved";

/** Playbooks, what the Bot is told, earlier versions and saving it as a preset. */
export function BotExtrasSection({ data, dot }: { data: DotsData; dot: Dot }) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const extras = useBotExtras();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const close = useCallback(() => setSheet(null), []);
  const showPlaybooks = useCallback(() => setSheet("playbooks"), []);
  const showTold = useCallback(() => setSheet("told"), []);
  const showHistory = useCallback(() => setSheet("history"), []);
  const keep = useCallback(() => {
    botExtrasStore
      .change((current) => savePreset(current, dot, generateDraftId()))
      .then(
        () => toast?.show(t("botExtras.preset.saved", { name: dot.name })),
        () => toast?.error(t("botExtras.saveFailed")),
      );
  }, [dot, t, toast]);
  const showSaved = useCallback(() => setSheet("saved"), []);
  const saved = extras.bookmarks.filter((entry) => entry.botId === dot.id).length;
  const copyId = useCallback(() => {
    Clipboard.setStringAsync(dot.id).then(
      () => toast?.show(t("botExtras.copied")),
      () => toast?.error(t("botExtras.saveFailed")),
    );
  }, [dot.id, t, toast]);
  const playbooks = extras.playbooks[dot.id]?.length ?? 0;
  const versions = extras.history[dot.id]?.length ?? 0;
  return (
    <SettingsSection title={t("botExtras.section")}>
      <SettingsCard testID="bot-extras-section">
        <SettingsDetailRow
          label={t("botExtras.playbooks.title")}
          summary={playbooks ? String(playbooks) : undefined}
          onPress={showPlaybooks}
          testID="bot-extras-playbooks"
        />
        <SettingsDetailRow
          label={t("botExtras.told.title")}
          onPress={showTold}
          testID="bot-extras-told"
        />
        <SettingsDetailRow
          label={t("botExtras.saved.title")}
          summary={saved ? String(saved) : undefined}
          onPress={showSaved}
          testID="bot-extras-saved"
        />
        <SettingsDetailRow
          label={t("botExtras.history.title")}
          summary={versions ? String(versions) : undefined}
          onPress={showHistory}
          testID="bot-extras-history"
        />
        <SettingsRow label={t("botExtras.preset.save")} hint={t("botExtras.preset.saveHint")}>
          <Button
            size="sm"
            variant="outline"
            onPress={keep}
            disabled={!dot.name.trim()}
            testID="bot-extras-preset"
          >
            {t("botExtras.save")}
          </Button>
        </SettingsRow>
        <SettingsRow label={t("botExtras.copyId")}>
          <Button size="sm" variant="outline" onPress={copyId} testID="bot-extras-copy-id">
            {t("botExtras.copy")}
          </Button>
        </SettingsRow>
        {dot.modelBinding && <NewBotModelSwitch binding={dot.modelBinding} />}
      </SettingsCard>
      {sheet === "playbooks" && <PlaybooksSheet dotId={dot.id} onClose={close} />}
      {sheet === "told" && <ToldSheet data={data} dot={dot} onClose={close} />}
      {sheet === "saved" && <SavedMessagesSheet data={data} botId={dot.id} onClose={close} />}
      {sheet === "history" && <HistorySheet dotId={dot.id} onClose={close} />}
    </SettingsSection>
  );
}

function NewBotModelSwitch({ binding }: { binding: NonNullable<Dot["modelBinding"]> }) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const { newBotModel } = useBotExtras();
  const name = useModelName(binding.serverId, binding.provider, binding.model);
  const chosen = newBotModel?.model === binding.model;
  const toggle = useCallback(() => {
    botExtrasStore
      .change((current) => ({ ...current, newBotModel: chosen ? undefined : binding }))
      .catch(() => toast?.error(t("botExtras.saveFailed")));
  }, [binding, chosen, t, toast]);
  return (
    <SettingsSwitch
      label={t("botExtras.preset.newBotModel")}
      hint={t("botExtras.preset.newBotModelHint", { model: name })}
      value={chosen}
      onValueChange={toggle}
      testID="bot-extras-new-bot-model"
    />
  );
}
