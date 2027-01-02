import { useCallback, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import {
  LIBRARY_BACKUP_MAX_BYTES,
  type LibraryBackupItem,
  type LibraryBackupSkipped,
} from "@getpaseo/protocol/library-backup";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSwitch } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import { useFilePicker } from "@/hooks/use-file-picker";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

/** The slice of the daemon client this section uses, so it is testable without a socket. */
export interface LibraryBackupClient {
  exportLibraryBackup(): Promise<{
    content: string | null;
    skipped: LibraryBackupSkipped[];
    error: string | null;
  }>;
  restoreLibraryBackup(
    content: string,
    apply?: string[],
  ): Promise<{ items: LibraryBackupItem[]; error: string | null }>;
}

/** Owner only, and gated once on `server_info.features.libraryBackup`. */
export function LibraryBackupSection({ serverId }: { serverId: string }) {
  const supported = useHostFeature(serverId, "libraryBackup");
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as LibraryBackupClient | null;
  if (!supported || !isOwner || !client) return null;
  return <Connected key={serverId} client={client} />;
}

interface Review {
  content: string;
  items: LibraryBackupItem[];
  chosen: ReadonlySet<string>;
  done: boolean;
}

function Connected({ client }: { client: LibraryBackupClient }) {
  const { t } = useTranslation();
  const { pickFiles } = useFilePicker();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<LibraryBackupSkipped[]>([]);
  const [review, setReview] = useState<Review | null>(null);

  const run = useCallback(
    async (task: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await task();
      } catch {
        setError(t("libraryBackup.failedAll"));
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  const save = useCallback(
    () =>
      void run(async () => {
        setReview(null);
        const answer = await client.exportLibraryBackup();
        if (answer.content === null) return setError(answer.error);
        setSkipped(answer.skipped);
        await saveFileToDevice(
          new TextEncoder().encode(answer.content),
          `amble-backup-${new Date().toISOString().slice(0, 10)}.json`,
          { isActive: () => true, unbounded: true, mimeType: "application/json" },
        );
      }),
    [client, run],
  );

  const open = useCallback(
    () =>
      void run(async () => {
        const file = (await pickFiles())?.[0];
        if (!file) return;
        setReview(null);
        setSkipped([]);
        if ((file.byteSize ?? 0) > LIBRARY_BACKUP_MAX_BYTES)
          return setError(t("libraryBackup.tooLarge"));
        const bytes = await file.readBytes(LIBRARY_BACKUP_MAX_BYTES);
        if (bytes.length > LIBRARY_BACKUP_MAX_BYTES) return setError(t("libraryBackup.tooLarge"));
        const content = new TextDecoder().decode(bytes);
        const answer = await client.restoreLibraryBackup(content);
        if (answer.error) return setError(answer.error);
        const chosen = new Set(
          answer.items.filter((item) => item.status === "new" && !item.flagged).map((i) => i.id),
        );
        setReview({ content, items: answer.items, chosen, done: false });
      }),
    [client, pickFiles, run, t],
  );

  const apply = useCallback(() => {
    if (!review) return;
    void run(async () => {
      const answer = await client.restoreLibraryBackup(review.content, [...review.chosen]);
      if (answer.error) return setError(answer.error);
      setReview({ ...review, items: answer.items, done: true });
    });
  }, [client, review, run]);

  const choose = useCallback((id: string, on: boolean) => {
    setReview((current) => {
      if (!current) return current;
      const chosen = new Set(current.chosen);
      if (on) chosen.add(id);
      else chosen.delete(id);
      return { ...current, chosen };
    });
  }, []);
  const close = useCallback(() => setReview(null), []);

  const leftOut = skipped.length
    ? `${t("libraryBackup.leftOut")} ${skipped.map((i) => `${i.name} (${i.reason})`).join(", ")}`
    : undefined;

  return (
    <SettingsSection title={t("libraryBackup.title")}>
      <SettingsCard>
        <SettingsRow hint={leftOut ?? t("libraryBackup.hint")} error={error}>
          <View style={styles.actions}>
            <Button size="sm" variant="outline" disabled={busy} onPress={save}>
              {t("libraryBackup.save")}
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onPress={open}>
              {t("libraryBackup.restore")}
            </Button>
          </View>
        </SettingsRow>
        {review?.items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            done={review.done}
            on={review.chosen.has(item.id)}
            busy={busy}
            onChange={choose}
          />
        ))}
        {review ? (
          <SettingsRow hint={review.items.length ? undefined : t("libraryBackup.nothing")}>
            <View style={styles.actions}>
              {review.done ? null : (
                <Button size="sm" disabled={busy || review.chosen.size === 0} onPress={apply}>
                  {t("libraryBackup.apply")}
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={busy} onPress={close}>
                {t(review.done ? "libraryBackup.done" : "libraryBackup.cancel")}
              </Button>
            </View>
          </SettingsRow>
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

function ItemRow({
  item,
  done,
  on,
  busy,
  onChange,
}: {
  item: LibraryBackupItem;
  done: boolean;
  on: boolean;
  busy: boolean;
  onChange: (id: string, on: boolean) => void;
}) {
  const { t } = useTranslation();
  const toggle = useCallback((value: boolean) => onChange(item.id, value), [item.id, onChange]);
  const status = item.status === "new" ? null : t(`libraryBackup.${item.status}`);
  const detail = [t(`libraryBackup.${item.kind}`), item.detail, status, item.note]
    .filter(Boolean)
    .join(" · ");
  if (item.status !== "new" || done) return <SettingsRow label={item.name} hint={detail} />;
  return (
    <SettingsSwitch
      label={item.name}
      hint={detail}
      value={on}
      onValueChange={toggle}
      disabled={busy}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
