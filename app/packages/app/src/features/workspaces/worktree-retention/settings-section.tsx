import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { ManagedWorktreeEntry } from "@getpaseo/protocol/messages";
import {
  listWorktrees,
  removeWorktree,
  type WorktreeRetentionClient,
} from "./remove-client";
import { DEFAULT_KEEP_COUNT, buildWorktreeRow, parseKeepCount } from "./view-model";

/**
 * Settings > Worktrees: the keep-limit cleanup switches and the managed worktree list (ADR-0448).
 * Hidden on hosts that do not advertise the settings.
 */
export function WorktreeRetentionSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config } = useDaemonConfig(serverId);
  const supported =
    config?.worktreeAutoCleanup !== undefined ||
    config?.worktreeKeepCount !== undefined ||
    config?.worktreeAskBeforeDelete !== undefined;
  if (!isConnected || !config || !supported) return null;
  return (
    <SettingsSection title={t("worktreeRetention.title")} testID="host-page-worktree-retention">
      <SettingsCard>
        <AutoCleanupRow serverId={serverId} />
        <KeepCountRow serverId={serverId} />
        <AskBeforeDeleteRow serverId={serverId} />
      </SettingsCard>
      <ManagedWorktreesList serverId={serverId} />
    </SettingsSection>
  );
}

function useOwner(serverId: string): boolean {
  return useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
}

function AutoCleanupRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const owner = useOwner(serverId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const change = useCallback(
    async (next: boolean) => {
      setSaving(true);
      setError(undefined);
      try {
        const saved = await patchConfig({ worktreeAutoCleanup: next });
        if (saved?.worktreeAutoCleanup !== next) throw new Error("NOT_SAVED");
      } catch {
        setError(t("worktreeRetention.saveFailed"));
      } finally {
        setSaving(false);
      }
    },
    [patchConfig, t],
  );
  return (
    <SettingsRow
      label={t("worktreeRetention.autoCleanup.title")}
      hint={t("worktreeRetention.autoCleanup.hint")}
      error={error}
      testID="host-page-worktree-auto-cleanup"
    >
      <Switch
        value={config?.worktreeAutoCleanup === true}
        onValueChange={change}
        disabled={!owner || saving}
        accessibilityLabel={t("worktreeRetention.autoCleanup.title")}
        testID="host-page-worktree-auto-cleanup-switch"
      />
    </SettingsRow>
  );
}

function AskBeforeDeleteRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const owner = useOwner(serverId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const change = useCallback(
    async (next: boolean) => {
      setSaving(true);
      setError(undefined);
      try {
        const saved = await patchConfig({ worktreeAskBeforeDelete: next });
        if (saved?.worktreeAskBeforeDelete !== next) throw new Error("NOT_SAVED");
      } catch {
        setError(t("worktreeRetention.saveFailed"));
      } finally {
        setSaving(false);
      }
    },
    [patchConfig, t],
  );
  return (
    <SettingsRow
      label={t("worktreeRetention.askBeforeDelete.title")}
      hint={t("worktreeRetention.askBeforeDelete.hint")}
      error={error}
      testID="host-page-worktree-ask-before-delete"
    >
      <Switch
        value={config?.worktreeAskBeforeDelete !== false}
        onValueChange={change}
        disabled={!owner || saving}
        accessibilityLabel={t("worktreeRetention.askBeforeDelete.title")}
        testID="host-page-worktree-ask-before-delete-switch"
      />
    </SettingsRow>
  );
}

function KeepCountRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const owner = useOwner(serverId);
  const saved = config?.worktreeKeepCount ?? DEFAULT_KEEP_COUNT;
  const [draft, setDraft] = useState(String(saved));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    setDraft(String(saved));
  }, [saved]);
  const parsed = parseKeepCount(draft);
  const invalid = draft.trim() !== "" && parsed === null;
  const canSave = owner && !saving && parsed !== null && parsed !== saved;
  const save = useCallback(async () => {
    if (parsed === null) return;
    setSaving(true);
    setError(undefined);
    try {
      const result = await patchConfig({ worktreeKeepCount: parsed });
      if (result?.worktreeKeepCount !== parsed) throw new Error("NOT_SAVED");
    } catch {
      setError(t("worktreeRetention.saveFailed"));
    } finally {
      setSaving(false);
    }
  }, [parsed, patchConfig, t]);
  return (
    <SettingsRow
      label={t("worktreeRetention.keepCount.title")}
      hint={t("worktreeRetention.keepCount.hint")}
      error={invalid ? t("worktreeRetention.keepCount.invalid") : error}
      testID="host-page-worktree-keep-count"
    >
      <View style={styles.trailing}>
        <FormTextInput
          initialValue={draft}
          onChangeText={setDraft}
          keyboardType="number-pad"
          autoCapitalize="none"
          autoCorrect={false}
          editable={owner && !saving}
          invalid={invalid}
          style={styles.keepInput}
          accessibilityLabel={t("worktreeRetention.keepCount.title")}
          testID="host-page-worktree-keep-count-input"
        />
        <Button
          variant="outline"
          size="sm"
          onPress={save}
          disabled={!canSave}
          loading={saving}
          testID="host-page-worktree-keep-count-save"
        >
          {t("worktreeRetention.keepCount.save")}
        </Button>
      </View>
    </SettingsRow>
  );
}

function ManagedWorktreesList({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId) as unknown as WorktreeRetentionClient | null;
  const { config } = useDaemonConfig(serverId);
  const owner = useOwner(serverId);
  const [entries, setEntries] = useState<ManagedWorktreeEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [removingPath, setRemovingPath] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<{ path: string; text: string } | null>(null);
  const askBeforeDelete = config?.worktreeAskBeforeDelete !== false;

  const refresh = useCallback(async () => {
    if (!client) return;
    setLoading(true);
    setLoadError(false);
    try {
      setEntries(await listWorktrees(client));
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const remove = useCallback(
    async (path: string, name: string) => {
      if (!client || removingPath) return;
      if (askBeforeDelete) {
        const confirmed = await confirmDialog({
          title: t("worktreeRetention.remove.confirmTitle"),
          message: t("worktreeRetention.remove.confirmMessage", { name }),
          confirmLabel: t("worktreeRetention.remove.action"),
          destructive: true,
        });
        if (!confirmed) return;
      }
      setRemovingPath(path);
      setRemoveError(null);
      try {
        const failure = await removeWorktree(client, path);
        if (failure !== null) {
          setRemoveError({ path, text: failure || t("worktreeRetention.remove.failed") });
        }
      } catch (cause) {
        setRemoveError({
          path,
          text: cause instanceof Error && cause.message
            ? cause.message
            : t("worktreeRetention.remove.failed"),
        });
      } finally {
        setRemovingPath(null);
        await refresh();
      }
    },
    [askBeforeDelete, client, refresh, removingPath, t],
  );

  const rows = useMemo(() => {
    const now = new Date();
    return (entries ?? []).map((entry) => buildWorktreeRow(entry, now));
  }, [entries]);

  return (
    <View style={styles.list} testID="host-page-worktree-list">
      <View style={styles.listHeader}>
        <Text style={styles.listTitle}>{t("worktreeRetention.list.title")}</Text>
        <Button
          variant="outline"
          size="sm"
          onPress={refresh}
          disabled={loading || !client}
          loading={loading}
          testID="host-page-worktree-list-refresh"
        >
          {loading ? t("worktreeRetention.list.refreshing") : t("worktreeRetention.list.refresh")}
        </Button>
      </View>
      <SettingsCard>
        {loadError ? (
          <Text
            accessibilityRole="alert"
            style={[settingsStyles.rowError, styles.pad]}
            testID="host-page-worktree-list-error"
          >
            {t("worktreeRetention.list.loadFailed")}
          </Text>
        ) : null}
        {entries && rows.length === 0 && !loadError ? (
          <Text style={[styles.empty, styles.pad]} testID="host-page-worktree-list-empty">
            {t("worktreeRetention.list.empty")}
          </Text>
        ) : null}
        {rows.map((row, index) => (
          <View
            key={row.key}
            style={[settingsStyles.row, index > 0 ? settingsStyles.rowBorder : null]}
            testID={`host-page-worktree-row-${index}`}
          >
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle} numberOfLines={1}>
                {row.title}
              </Text>
              <Text style={settingsStyles.rowHint} numberOfLines={1}>
                {row.ownerTitle
                  ? t("worktreeRetention.list.chat", { title: row.ownerTitle })
                  : t("worktreeRetention.list.noChat")}
                {row.ownedByLiveChat ? ` · ${t("worktreeRetention.list.liveChat")}` : ""}
              </Text>
              <Text style={settingsStyles.rowHint} numberOfLines={1}>
                {row.lastUsed
                  ? t("worktreeRetention.list.lastUsed", { time: row.lastUsed })
                  : t("worktreeRetention.list.lastUsedUnknown")}
                {" · "}
                {t("worktreeRetention.list.size", { size: row.size })}
              </Text>
              {row.disabledReason ? (
                <Text style={settingsStyles.rowHint} testID={`host-page-worktree-reason-${index}`}>
                  {row.disabledReason}
                </Text>
              ) : null}
              {removeError?.path === row.path ? (
                <Text
                  accessibilityRole="alert"
                  style={settingsStyles.rowError}
                  testID={`host-page-worktree-remove-error-${index}`}
                >
                  {removeError.text}
                </Text>
              ) : null}
            </View>
            <Button
              variant="outline"
              size="sm"
              onPress={() => void remove(row.path, row.title)}
              disabled={!owner || !row.canRemove || removingPath !== null}
              loading={removingPath === row.path}
              accessibilityLabel={t("worktreeRetention.remove.accessibilityLabel", {
                name: row.title,
              })}
              testID={`host-page-worktree-remove-${index}`}
            >
              {removingPath === row.path
                ? t("worktreeRetention.remove.removing")
                : t("worktreeRetention.remove.action")}
            </Button>
          </View>
        ))}
      </SettingsCard>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  keepInput: {
    width: 88,
  },
  list: {
    gap: theme.spacing[2],
    marginTop: theme.spacing[3],
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  listTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  pad: {
    padding: theme.spacing[4],
  },
}));
