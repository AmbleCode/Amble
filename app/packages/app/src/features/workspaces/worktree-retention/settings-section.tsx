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
  confirmAndRemoveWorktree,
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
    config?.worktreeAutoCleanup !== undefined || config?.worktreeKeepCount !== undefined;
  if (!isConnected || !config || !supported) return null;
  return (
    <SettingsSection title={t("worktreeRetention.title")} testID="host-page-worktree-retention">
      <SettingsCard>
        <AutoCleanupRow serverId={serverId} />
        <KeepCountRow serverId={serverId} />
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
      // Turning it on lets Amble delete without asking each time, so ask once here.
      if (
        next &&
        !(await confirmDialog({
          title: t("worktreeRetention.autoCleanup.confirmTitle"),
          message: t("worktreeRetention.autoCleanup.confirmMessage"),
          confirmLabel: t("worktreeRetention.autoCleanup.confirmAction"),
          destructive: true,
        }))
      ) {
        return;
      }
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
  const owner = useOwner(serverId);
  const [entries, setEntries] = useState<ManagedWorktreeEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [removingPath, setRemovingPath] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<{ path: string; text: string } | null>(null);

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
      setRemovingPath(path);
      setRemoveError(null);
      try {
        const failure = await confirmAndRemoveWorktree(client, path, () =>
          confirmDialog({
            title: t("worktreeRetention.remove.confirmTitle"),
            message: t("worktreeRetention.remove.confirmMessage", { name }),
            confirmLabel: t("worktreeRetention.remove.action"),
            destructive: true,
          }),
        );
        if (failure !== null) {
          setRemoveError({ path, text: failure || t("worktreeRetention.remove.failed") });
        }
      } catch (cause) {
        setRemoveError({
          path,
          text:
            cause instanceof Error && cause.message
              ? cause.message
              : t("worktreeRetention.remove.failed"),
        });
      } finally {
        setRemovingPath(null);
        await refresh();
      }
    },
    [client, refresh, removingPath, t],
  );

  const refreshButton = useMemo(
    () => (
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
    ),
    [client, loading, refresh, t],
  );

  const rows = useMemo(() => {
    const now = new Date();
    return (entries ?? []).map((entry) => buildWorktreeRow(entry, now));
  }, [entries]);

  return (
    <SettingsSection
      title={t("worktreeRetention.list.title")}
      info={t("worktreeRetention.list.info")}
      trailing={refreshButton}
      style={styles.list}
      testID="host-page-worktree-list"
      flush
    >
      <SettingsCard>
        {loadError ? (
          <View style={styles.errorRow}>
            <Text
              accessibilityRole="alert"
              style={[settingsStyles.rowError, styles.errorText]}
              testID="host-page-worktree-list-error"
            >
              {t("worktreeRetention.list.loadFailed")}
            </Text>
            <Button
              variant="outline"
              size="sm"
              onPress={refresh}
              disabled={loading}
              testID="host-page-worktree-list-retry"
            >
              {t("worktreeRetention.list.retry")}
            </Button>
          </View>
        ) : null}
        {entries === null && !loadError ? (
          <Text style={[styles.empty, styles.pad]} testID="host-page-worktree-list-loading">
            {t("worktreeRetention.list.loading")}
          </Text>
        ) : null}
        {entries && rows.length === 0 && !loadError ? (
          <Text style={[styles.empty, styles.pad]} testID="host-page-worktree-list-empty">
            {t("worktreeRetention.list.empty")}
          </Text>
        ) : null}
        {rows.map((row, index) => (
          <WorktreeRow
            key={row.key}
            row={row}
            index={index}
            owner={owner}
            removingPath={removingPath}
            removeError={removeError}
            onRemove={remove}
          />
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}

type WorktreeRowModel = ReturnType<typeof buildWorktreeRow>;

function WorktreeRow({
  row,
  index,
  owner,
  removingPath,
  removeError,
  onRemove,
}: {
  row: WorktreeRowModel;
  index: number;
  owner: boolean;
  removingPath: string | null;
  removeError: { path: string; text: string } | null;
  onRemove: (path: string, name: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const hint = useMemo(
    () => (
      <View testID={`host-page-worktree-hint-${index}`}>
        <Text style={styles.hintLine} numberOfLines={1}>
          {row.ownerTitle
            ? t("worktreeRetention.list.chat", { title: row.ownerTitle })
            : t("worktreeRetention.list.noChat")}
          {row.ownedByLiveChat ? ` · ${t("worktreeRetention.list.liveChat")}` : ""}
        </Text>
        <Text style={styles.hintLine} numberOfLines={1}>
          {row.lastUsed
            ? t("worktreeRetention.list.lastUsed", { time: row.lastUsed })
            : t("worktreeRetention.list.lastUsedUnknown")}
          {" · "}
          {t("worktreeRetention.list.size", { size: row.size })}
        </Text>
        {row.disabledReason ? (
          <Text style={styles.hintLine} testID={`host-page-worktree-reason-${index}`}>
            {row.disabledReason}
          </Text>
        ) : null}
      </View>
    ),
    [index, row, t],
  );
  return (
    <SettingsRow
      label={row.title}
      hint={hint}
      error={removeError?.path === row.path ? removeError.text : undefined}
      errorTestID={`host-page-worktree-remove-error-${index}`}
      testID={`host-page-worktree-row-${index}`}
    >
      <Button
        variant="outline"
        size="sm"
        onPress={() => void onRemove(row.path, row.title)}
        disabled={!owner || !row.canRemove || removingPath !== null}
        loading={removingPath === row.path}
        accessibilityLabel={t("worktreeRetention.remove.accessibilityLabel", { name: row.title })}
        testID={`host-page-worktree-remove-${index}`}
      >
        {removingPath === row.path
          ? t("worktreeRetention.remove.removing")
          : t("worktreeRetention.remove.action")}
      </Button>
    </SettingsRow>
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
    marginTop: theme.spacing[3],
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  errorText: {
    flex: 1,
  },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  hintLine: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  pad: {
    padding: theme.spacing[4],
  },
}));
