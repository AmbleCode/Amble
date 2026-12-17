import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";

/**
 * Where new worktrees are created on this computer. The daemon expands the placeholders and reads
 * the setting live on the next worktree, so saving needs no restart. Older hosts omit the field.
 */
export function WorktreeDirectoryRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const saved = config?.worktreeDirectory;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const open = useCallback(() => {
    setDraft(saved ?? "");
    setError(undefined);
    setEditing(true);
  }, [saved]);
  const close = useCallback(() => {
    if (saving) return;
    setEditing(false);
    setError(undefined);
  }, [saving]);
  const save = useCallback(async () => {
    if (!owner || saving) return;
    const next = draft.trim();
    setSaving(true);
    setError(undefined);
    try {
      const result = await patchConfig({ worktreeDirectory: next });
      if (result?.worktreeDirectory !== next) {
        throw new Error(t("worktreeDirectory.saveFailed"));
      }
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("worktreeDirectory.saveFailed"));
    } finally {
      setSaving(false);
    }
  }, [draft, owner, patchConfig, saving, t]);

  const header = useMemo<SheetHeader>(
    () => ({ title: t("worktreeDirectory.sheetTitle") }),
    [t],
  );

  if (!isConnected || !config || typeof saved !== "string") return null;
  const shown = saved.trim() || t("worktreeDirectory.valueDefault");
  const canSave = !saving && draft.trim() !== saved && owner;

  return (
    <>
      <SettingsRow
        label={t("worktreeDirectory.title")}
        hint={t("worktreeDirectory.hint")}
        error={!editing ? error : undefined}
        testID="host-page-worktree-directory"
      >
        <View style={styles.trailing}>
          <Text
            style={styles.value}
            numberOfLines={1}
            testID="host-page-worktree-directory-value"
          >
            {shown}
          </Text>
          <Button
            variant="outline"
            size="sm"
            onPress={open}
            disabled={!owner}
            accessibilityLabel={t("worktreeDirectory.editAccessibilityLabel")}
            testID="host-page-worktree-directory-edit"
          >
            {t("worktreeDirectory.edit")}
          </Button>
        </View>
      </SettingsRow>
      {editing ? (
        <AdaptiveModalSheet
          header={header}
          visible
          onClose={close}
          testID="host-page-worktree-directory-sheet"
          desktopMaxWidth={560}
        >
          <FormTextInput
            initialValue={draft}
            onChangeText={setDraft}
            placeholder={t("worktreeDirectory.placeholder")}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!saving}
            accessibilityLabel={t("worktreeDirectory.title")}
            testID="host-page-worktree-directory-input"
          />
          {error ? (
            <Text
              accessibilityRole="alert"
              style={settingsStyles.rowError}
              testID="host-page-worktree-directory-error"
            >
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button variant="ghost" onPress={close} disabled={saving}>
              {t("common.actions.cancel")}
            </Button>
            <Button
              variant="default"
              onPress={save}
              loading={saving}
              disabled={!canSave}
              testID="host-page-worktree-directory-save"
            >
              {saving ? t("worktreeDirectory.saving") : t("worktreeDirectory.save")}
            </Button>
          </View>
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  value: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    maxWidth: 220,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
}));
