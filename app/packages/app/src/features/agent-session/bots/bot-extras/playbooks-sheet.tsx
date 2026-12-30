import { useCallback, useState, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard } from "@/components/settings";
import { SettingsDetailRow } from "@/components/settings/detail-row";
import { Button } from "@/components/ui/button";
import { generateDraftId } from "@/stores/draft-keys";
import { confirmDialog } from "@/utils/confirm-dialog";
import { styles, TextBox } from "./fields";
import { PLAYBOOK_LIMIT, type Playbook } from "./model";
import { parseTriggers } from "./playbooks";
import { botExtrasStore, useBotExtras } from "./store";

const SNAP_POINTS = ["90%"];
const NONE: Playbook[] = [];

/** A Bot's playbooks: steps for a kind of job, added to a new chat that mentions a trigger. */
export function PlaybooksSheet({ dotId, onClose }: { dotId: string; onClose(): void }) {
  const { t } = useTranslation();
  const playbooks = useBotExtras().playbooks[dotId] ?? NONE;
  const [editing, setEditing] = useState<Playbook | null>(null);
  const [error, setError] = useState("");
  const save = useCallback(
    async (update: (list: Playbook[]) => Playbook[]) => {
      try {
        await botExtrasStore.change((current) => ({
          ...current,
          playbooks: { ...current.playbooks, [dotId]: update(current.playbooks[dotId] ?? []) },
        }));
        setError("");
        setEditing(null);
      } catch {
        setError(t("botExtras.saveFailed"));
      }
    },
    [dotId, t],
  );
  const add = useCallback(
    () => setEditing({ id: generateDraftId(), name: "", triggers: [], steps: "" }),
    [],
  );
  const cancel = useCallback(() => setEditing(null), []);
  const isNew = editing !== null && !playbooks.some((entry) => entry.id === editing.id);
  let title = t("botExtras.playbooks.title");
  if (isNew) title = t("botExtras.playbooks.new");
  else if (editing) title = editing.name || t("botExtras.playbooks.untitled");
  const header = useMemo(() => ({ title }), [title]);
  return (
    <AdaptiveModalSheet
      visible
      header={header}
      onClose={onClose}
      snapPoints={SNAP_POINTS}
      testID="bot-playbooks-sheet"
    >
      <View style={styles.body}>
        {editing ? (
          <PlaybookForm
            key={editing.id}
            playbook={editing}
            isNew={isNew}
            save={save}
            cancel={cancel}
          />
        ) : (
          <>
            <Text style={styles.note}>{t("botExtras.playbooks.info")}</Text>
            {playbooks.length > 0 ? (
              <SettingsCard>
                {playbooks.map((playbook) => (
                  <PlaybookRow key={playbook.id} playbook={playbook} open={setEditing} />
                ))}
              </SettingsCard>
            ) : (
              <Text style={styles.note}>{t("botExtras.playbooks.empty")}</Text>
            )}
            <View style={styles.actions}>
              <Button
                variant="outline"
                size="sm"
                onPress={add}
                disabled={playbooks.length >= PLAYBOOK_LIMIT}
                testID="bot-playbook-new"
              >
                {t("botExtras.playbooks.new")}
              </Button>
            </View>
          </>
        )}
        {!!error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
      </View>
    </AdaptiveModalSheet>
  );
}

function PlaybookRow({ playbook, open }: { playbook: Playbook; open(playbook: Playbook): void }) {
  const { t } = useTranslation();
  const press = useCallback(() => open(playbook), [open, playbook]);
  return (
    <SettingsDetailRow
      label={playbook.name || t("botExtras.playbooks.untitled")}
      hint={
        playbook.triggers.length > 0
          ? t("botExtras.playbooks.when", { words: playbook.triggers.join(", ") })
          : t("botExtras.playbooks.noTriggers")
      }
      onPress={press}
    />
  );
}

function PlaybookForm({
  playbook,
  isNew,
  save,
  cancel,
}: {
  playbook: Playbook;
  isNew: boolean;
  save(update: (list: Playbook[]) => Playbook[]): Promise<void>;
  cancel(): void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(playbook.name);
  const [triggers, setTriggers] = useState(playbook.triggers.join(", "));
  const [steps, setSteps] = useState(playbook.steps);
  const submit = useCallback(() => {
    const next: Playbook = {
      id: playbook.id,
      name: name.trim().slice(0, 80),
      triggers: parseTriggers(triggers),
      steps: steps.slice(0, 8000),
    };
    void save((list) =>
      list.some((entry) => entry.id === next.id)
        ? list.map((entry) => (entry.id === next.id ? next : entry))
        : [...list, next],
    );
  }, [name, triggers, steps, playbook.id, save]);
  const remove = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("botExtras.playbooks.deleteTitle"),
      message: playbook.name || t("botExtras.playbooks.untitled"),
      confirmLabel: t("botExtras.delete"),
      cancelLabel: t("botExtras.cancel"),
      destructive: true,
    });
    if (confirmed) await save((list) => list.filter((entry) => entry.id !== playbook.id));
  }, [playbook, save, t]);
  const removePressed = useCallback(() => void remove(), [remove]);
  return (
    <>
      <TextBox
        label={t("botExtras.playbooks.name")}
        value={name}
        onChange={setName}
        testID="bot-playbook-name"
      />
      <TextBox
        label={t("botExtras.playbooks.triggers")}
        value={triggers}
        onChange={setTriggers}
        placeholder={t("botExtras.playbooks.triggersHint")}
        testID="bot-playbook-triggers"
      />
      <TextBox
        label={t("botExtras.playbooks.steps")}
        value={steps}
        onChange={setSteps}
        multiline
        testID="bot-playbook-steps"
      />
      <View style={styles.actions}>
        <Button size="sm" onPress={submit} disabled={!steps.trim()} testID="bot-playbook-save">
          {t("botExtras.save")}
        </Button>
        <Button size="sm" variant="ghost" onPress={cancel}>
          {t("botExtras.cancel")}
        </Button>
        {!isNew && (
          <Button size="sm" variant="ghost" onPress={removePressed}>
            {t("botExtras.delete")}
          </Button>
        )}
      </View>
    </>
  );
}
