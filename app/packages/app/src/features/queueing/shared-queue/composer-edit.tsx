import { useCallback, useEffect, useRef } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { create } from "zustand";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueEntry, SharedQueueSnapshot } from "@getpaseo/protocol/shared-queue";
import type { ActiveTurnBehavior } from "@getpaseo/protocol/messages";
import { Button } from "@/components/ui/button";
import { formatMessageTimestamp } from "@/utils/time";
import { useSessionStore } from "@/stores/session-store";
import { RemoteQueueAttachments } from "./remote-attachments";
import { updateSharedQueue, useSharedQueueStore } from "./store";
import { heldEditInputOverrides } from "./held-edit-input";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";

interface ComposerEdit {
  entry: SharedQueueEntry;
  pending: boolean;
  error?: "discard" | "submit";
  /** Wire text of the last save. The host may have applied it even if the reply was lost. */
  attempted?: string;
}
const edits = create<{ drafts: Record<string, ComposerEdit | undefined> }>(() => ({ drafts: {} }));
const scopeKey = (serverId: string, agentId: string) => JSON.stringify([serverId, agentId]);

function setEdit(key: string, draft: ComposerEdit | undefined) {
  edits.setState((state) => ({ drafts: { ...state.drafts, [key]: draft } }));
}

export function queueEditAttribution(entry: Pick<SharedQueueEntry, "sourceLabel" | "editedBy">) {
  const editor = entry.editedBy;
  return editor
    ? `${entry.sourceLabel} · Edited by ${editor.deviceLabel} · ${formatMessageTimestamp(new Date(editor.timestamp))}`
    : entry.sourceLabel;
}

export function useQueueComposerEntry(serverId: string, agentId: string) {
  return edits((state) => state.drafts[scopeKey(serverId, agentId)]?.entry);
}

/** The composer owns text; the host retains the suspended request and its bytes. */
export function useSharedQueueComposerEdit({
  serverId,
  agentId,
  client,
}: {
  serverId: string;
  agentId: string;
  client: DaemonClient | null;
}) {
  const key = scopeKey(serverId, agentId);
  const draft = edits((state) => state.drafts[key]);
  const currentScope = useRef(key);
  currentScope.current = key;
  const hostEntries = useSharedQueueStore((state) => state.hosts[serverId]?.entries);
  const hostRetired = useSharedQueueStore((state) => state.hosts[serverId]?.retired);
  // The held request can be sent, cancelled or replaced while the composer still shows it.
  // Its identity is then dead, so every later save or send against it would fail.
  useEffect(() => {
    if (!draft || draft.pending) return;
    const { entry, attempted } = draft;
    const gone = hostRetired?.some(
      (item) =>
        item.sourceId === entry.sourceId && item.agentId === entry.agentId && item.id === entry.id,
    );
    if (!gone) return;
    // A save whose reply was lost can leave its held replacement behind. Keep editing that.
    const replacement = hostEntries?.find(
      (candidate) =>
        candidate.agentId === entry.agentId &&
        candidate.order === entry.order &&
        candidate.heldForEditing &&
        candidate.text === attempted,
    );
    setEdit(key, replacement ? { ...draft, entry: replacement } : undefined);
  }, [draft, hostEntries, hostRetired, key]);
  const typedEntry = useRef<SharedQueueEntry | null>(null);
  const adopt = useCallback(
    (entry: SharedQueueEntry) => {
      if (entry.heldForEditing) setEdit(key, { entry, pending: false });
    },
    [key],
  );
  const isCurrent = useCallback(
    (owner: string | undefined) =>
      currentScope.current === key &&
      useSessionStore.getState().sessions[serverId]?.client === client &&
      useSharedQueueStore.getState().hosts[serverId]?.sourceId === owner,
    [client, key, serverId],
  );
  const applySnapshot = useCallback(
    (snapshot: SharedQueueSnapshot) => {
      // RPC replies carry a transport-session ID, never the publisher identity.
      const { revision, entries, retired } = snapshot;
      updateSharedQueue(serverId, { revision, entries, retired });
    },
    [serverId],
  );
  const discard = useCallback(async () => {
    const current = edits.getState().drafts[key];
    if (!current || current.pending || !client) return false;
    setEdit(key, { ...current, pending: true, error: undefined });
    const owner = useSharedQueueStore.getState().hosts[serverId]?.sourceId;
    try {
      const snapshot = await client.cancelSharedQueue(
        current.entry.sourceId,
        agentId,
        current.entry.id,
      );
      if (!isCurrent(owner)) return false;
      applySnapshot(snapshot);
      setEdit(key, undefined);
      return true;
    } catch {
      if (isCurrent(owner)) setEdit(key, { ...current, pending: false, error: "discard" });
      return false;
    } finally {
      const live = edits.getState().drafts[key];
      if (live?.entry === current.entry && live.pending) setEdit(key, { ...live, pending: false });
    }
  }, [agentId, applySnapshot, client, isCurrent, key, serverId]);
  const onTextChanged = useCallback(
    (text: string) => {
      const entry = edits.getState().drafts[key]?.entry;
      if (!entry) return;
      if (text.trim()) typedEntry.current = entry;
      else if (parseTaskModePrompt(entry.text).text.trim() || typedEntry.current === entry)
        void discard();
    },
    [discard, key],
  );
  const submit = useCallback(
    async (
      wireText: string,
      sendNow: boolean,
      activeTurnBehavior: ActiveTurnBehavior = "interrupt",
    ) => {
      const current = edits.getState().drafts[key];
      if (!current || current.pending || !client) return false;
      setEdit(key, { ...current, pending: true, error: undefined, attempted: wireText });
      const owner = useSharedQueueStore.getState().hosts[serverId]?.sourceId;
      let entry = current.entry;
      try {
        const snapshot = await client.editSharedQueue({
          sourceId: entry.sourceId,
          agentId,
          itemId: entry.id,
          expectedText: entry.text,
          text: wireText,
          holdForEditing: sendNow,
          editorLabel: useSharedQueueStore.getState().hosts[serverId]?.sourceLabel ?? "This device",
        });
        if (!isCurrent(owner)) return false;
        applySnapshot(snapshot);
        const replacement = snapshot.entries.find(
          (candidate) => candidate.agentId === agentId && candidate.order === entry.order,
        );
        if (!replacement) throw new Error("SHARED_QUEUE_ITEM_CHANGED");
        entry = replacement;
        // A failed explicit send keeps the current replacement identity for retry.
        setEdit(key, { entry, pending: true, attempted: wireText });
        if (sendNow) {
          const sent = await client.sendSharedQueue({
            sourceId: entry.sourceId,
            agentId,
            itemId: entry.id,
            expectedText: entry.text,
            activeTurnBehavior,
          });
          if (!isCurrent(owner)) return false;
          applySnapshot(sent);
        }
        setEdit(key, undefined);
        return true;
      } catch {
        if (isCurrent(owner))
          setEdit(key, { entry, pending: false, error: "submit", attempted: wireText });
        return false;
      } finally {
        const live = edits.getState().drafts[key];
        if (live?.pending && live.entry === entry) setEdit(key, { ...live, pending: false });
      }
    },
    [agentId, applySnapshot, client, isCurrent, key, serverId],
  );
  return {
    inputOverrides: (hasExternalContent: boolean) =>
      heldEditInputOverrides(draft?.entry, hasExternalContent),
    entry: draft?.entry,
    pending: draft?.pending ?? false,
    error: draft?.error,
    adopt,
    discard,
    submit,
    onTextChanged,
  };
}

export function SharedQueueEditDetails({
  entry,
  client,
  serverId,
  error,
  pending,
  onDiscard,
}: {
  entry: SharedQueueEntry;
  client: DaemonClient;
  serverId: string;
  error?: "discard" | "submit";
  pending: boolean;
  onDiscard(): unknown;
}) {
  return (
    <View style={styles.details} testID="shared-queue-composer-edit">
      <Text style={styles.meta}>{queueEditAttribution(entry)}</Text>
      {entry.attachmentCount > 0 ? (
        <RemoteQueueAttachments entry={entry} client={client} serverId={serverId} />
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error === "discard"
            ? "Could not discard this request. Try again."
            : "Could not save or send this request. Your draft is kept."}{" "}
          (SHARED_QUEUE_UNAVAILABLE)
        </Text>
      ) : null}
      {error === "discard" || !parseTaskModePrompt(entry.text).text.trim() ? (
        <Button size="sm" variant="outline" disabled={pending} onPress={onDiscard}>
          {error === "discard" ? "Retry discard" : "Discard request"}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  details: { gap: theme.spacing[2], paddingHorizontal: theme.spacing[3] },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
