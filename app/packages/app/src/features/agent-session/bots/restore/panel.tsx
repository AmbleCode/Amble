import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import { styles } from "./styles";
import { createBotsRestoreController, type BotsRestorePorts } from "./controller";
import { SONG_BACKUP_MAX_CHARACTERS } from "./model";

export function BotsRestorePanel({
  ports,
  confirm,
  active = true,
}: {
  ports: BotsRestorePorts;
  active?: boolean;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive: boolean;
  }): Promise<boolean>;
}) {
  const { t } = useTranslation();
  const latest = useRef(ports);
  latest.current = ports;
  const visible = useRef(active);
  visible.current = active;
  const [model] = useState(() =>
    createBotsRestoreController({
      getSnapshot: () => latest.current.getSnapshot(),
      change: (update) => latest.current.change(update),
      flush: () => latest.current.flush(),
      createId: () => latest.current.createId(),
      isCurrent: () => visible.current && latest.current.isCurrent(),
    }),
  );
  useEffect(() => {
    model.setActive(active);
    return () => {
      model.setActive(false);
    };
  }, [active, model]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [backupNotice, setBackupNotice] = useState("");
  const saving = state.status === "saving";
  const backup = useCallback(async () => {
    try {
      const snapshot = latest.current.getSnapshot();
      if (!snapshot.ready) return;
      const bytes = new TextEncoder().encode(JSON.stringify(snapshot.data));
      const result = await saveFileToDevice(bytes, "song-backup.json", {
        isActive: () => visible.current && latest.current.isCurrent(),
        mimeType: "application/json",
        maximumBytes: 16 * 1024 * 1024,
      });
      if (visible.current && result)
        setBackupNotice(t("Backup download opened. Keep the file before importing."));
    } catch {
      if (visible.current)
        setBackupNotice(
          t("Could not open backup download. Existing data is still here. (DOTS_BACKUP_FAILED)"),
        );
    }
  }, [t]);
  const edit = useCallback((value: string) => model.edit(value), [model]);
  const review = useCallback(() => {
    model.review();
  }, [model]);
  const retry = useCallback(() => {
    void model.retrySave();
  }, [model]);
  const apply = useCallback(async () => {
    if (!state.plan || saving || !visible.current) return;
    if (
      !(await confirm({
        title: t("Import reviewed Bots device copies?"),
        message: t(
          "Add the reviewed pages, specialists and task drafts alongside existing work. Computer links, tool policies, pending remote actions and conversation links are excluded. Existing notes and drafts stay in place.",
        ),
        confirmLabel: t("Import device copies"),
        destructive: false,
      }))
    )
      return;
    if (visible.current) await model.apply();
  }, [state.plan, saving, confirm, t, model]);
  return (
    <SettingsSection title={t("Backup and restore")}>
      <Text style={styles.muted}>
        {t(
          "Import a Bot JSON backup as device copies. Existing pages, drafts and selection stay in place; review computer and capability choices separately afterward.",
        )}
      </Text>
      <Button variant="outline" disabled={!active || saving} onPress={backup}>
        {t("Download current Bots backup")}
      </Button>
      {!!backupNotice && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {backupNotice}
        </Text>
      )}
      <Field label={t("Bots backup JSON")}>
        <FormTextInput
          accessibilityLabel={t("Bots backup JSON")}
          initialValue={state.text}
          onChangeText={edit}
          maxLength={SONG_BACKUP_MAX_CHARACTERS + 1}
          multiline
          editable={active && !saving && !state.savePending}
          style={styles.editor}
        />
      </Field>
      <Button
        variant="outline"
        disabled={!active || saving || state.savePending || !state.text.trim()}
        onPress={review}
      >
        {t("Review backup import")}
      </Button>
      {state.plan && (
        <View style={styles.record}>
          <Text style={styles.text}>{t("Import review")}</Text>
          <Text style={styles.text}>
            {t("Spaces")}: {state.plan.added.spaces} · {t("Specialists")}: {state.plan.added.dots} ·{" "}
            {t("Pages")}: {state.plan.added.pages} · {t("Task drafts")}:{" "}
            {state.plan.added.taskDrafts}
            {!!state.plan.added.projects && (
              <>
                {" "}
                · {t("Projects")}: {state.plan.added.projects}
              </>
            )}
          </Text>
          <Text style={styles.muted}>
            {t("Excluded computer links")}: {state.plan.excluded.linkedSpaces} ·{" "}
            {t("Shared-page bindings")}: {state.plan.excluded.sharedPages} ·{" "}
            {t("Pending remote actions")}: {state.plan.excluded.pendingOperations} ·{" "}
            {t("Conversation links")}: {state.plan.excluded.chatLinks}
          </Text>
          <Button
            disabled={!active || saving || state.savePending || state.status === "saved"}
            onPress={apply}
          >
            {t("Import device copies")}
          </Button>
        </View>
      )}
      {state.code && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {restoreMessage(state.code, t)}
        </Text>
      )}
      {state.savePending && !saving && (
        <Button disabled={!active} onPress={retry}>
          {t("Retry saving imported copies")}
        </Button>
      )}
      {state.status === "saved" && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t("Device copies imported and saved. Existing work is preserved.")}
        </Text>
      )}
    </SettingsSection>
  );
}
function restoreMessage(code: string, t: (key: string) => string) {
  if (code === "DOTS_RESTORE_INVALID")
    return t(
      "This is not a valid Bots v1 JSON backup. Check the complete backup text. (DOTS_RESTORE_INVALID)",
    );
  if (code === "DOTS_RESTORE_LIMIT")
    return t(
      "The backup or combined work exceeds Bots storage limits. No data was replaced. (DOTS_RESTORE_LIMIT)",
    );
  if (code === "DOTS_RESTORE_STALE")
    return t(
      "Existing work changed after review. Review the backup again before importing. (DOTS_RESTORE_STALE)",
    );
  if (code === "DOTS_RESTORE_SAVE_UNCONFIRMED")
    return t(
      "Imported copies are in the current draft; storage is not confirmed. Retry saving without importing them again. (DOTS_RESTORE_SAVE_UNCONFIRMED)",
    );
  return t(
    "Restore is unavailable while existing data is loading or has a storage problem. Resolve it and review again. (DOTS_RESTORE_UNAVAILABLE)",
  );
}
