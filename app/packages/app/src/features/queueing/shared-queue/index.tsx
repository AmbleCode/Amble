import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { QueueActionButtons } from "@/composer/queue-actions";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { useSessionStore } from "@/stores/session-store";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import { buildTaskModePrompt, parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { useSharedQueueStore, updateSharedQueue } from "./store";
import {
  mergePendingQueue,
  presentQueuedText,
  type LocalQueueItem,
  type PendingQueueRow,
} from "./model";
import { QueueDisclosure } from "./disclosure";
import { queueDisclosureScope, useQueueDisclosure } from "./disclosure-state";
import { QueueAttachments, QueueMessage } from "./message";
import { RemoteQueueAttachments } from "./remote-attachments";
import { useRemoteQueueSend } from "./remote-send";
import { queueEditAttribution, useQueueComposerEntry } from "./composer-edit";
import { QueueMoveButtons, type QueueMoveFocus } from "./move-buttons";
export { SharedQueueEditDetails, useSharedQueueComposerEdit } from "./composer-edit";
export {
  queueDisclosureScope,
  toggleQueueClosed,
  useHostQueueToggle,
  useQueueDisclosure,
} from "./disclosure-state";
export { queueToggleLabel } from "./disclosure";

interface QueueEditDraft {
  entry: SharedQueueEntry;
  text: string;
  serverId: string;
  agentId: string;
}

function canEditInComposer(client: DaemonClient, onEdit: unknown): boolean {
  return (
    client.getLastServerInfoMessage?.()?.features?.sharedPendingQueueComposerEdit === true &&
    onEdit !== undefined
  );
}

function QueueRemoteEditor({
  draft,
  originalText,
  attachmentCount,
  supportsEdit,
  waitingForAttachments,
  pending,
  onChangeDraft,
  onDiscardDraft,
  onSave,
}: {
  draft: string;
  originalText: string;
  attachmentCount: number;
  supportsEdit: boolean;
  waitingForAttachments: boolean;
  pending: boolean;
  onChangeDraft(text: string): void;
  onDiscardDraft(): void;
  onSave(): void;
}) {
  return (
    <View style={styles.editor}>
      <EditingTextInput
        style={styles.editorInput}
        multiline
        initialValue={draft}
        onChangeText={onChangeDraft}
        editable={!pending}
        accessibilityLabel="Queued message text"
      />
      {attachmentCount > 0 ? (
        <Text style={styles.meta}>
          {attachmentCount} attachment{attachmentCount === 1 ? "" : "s"} will stay with this
          request.
        </Text>
      ) : null}
      {!supportsEdit ? (
        <Text style={styles.meta} accessibilityRole="alert">
          This host cannot safely edit queued attachments. Update the host or edit on the
          originating device.
        </Text>
      ) : null}
      {supportsEdit && waitingForAttachments ? (
        <Text style={styles.meta} accessibilityRole="alert">
          Waiting for the originating device to upload these attachments before this edit can be
          saved.
        </Text>
      ) : null}
      <View style={styles.remoteActions}>
        <Button
          size="sm"
          variant="outline"
          accessibilityLabel="Discard queued edit"
          onPress={onDiscardDraft}
          disabled={pending}
        >
          Discard
        </Button>
        {supportsEdit ? (
          <Button
            size="sm"
            accessibilityLabel="Save queued edit"
            onPress={onSave}
            disabled={
              pending || (waitingForAttachments && Boolean(draft.trim())) || draft === originalText
            }
          >
            Save
          </Button>
        ) : null}
      </View>
    </View>
  );
}

type QueueAction = "edit" | "delete";

function queuePendingText(action: QueueAction | null): string {
  if (action === "delete") return "Deleting...";
  return action === "edit" ? "Editing..." : "Sending...";
}

function queueFailedText(action: QueueAction | null): string {
  if (action === "delete") return "Could not delete.";
  return action === "edit" ? "Could not edit." : "Could not send.";
}

function QueueRemoteStatus({
  editing,
  supportsSend,
  waitingForAttachments,
  pendingAction,
  sendPending,
  failedAction,
  sendFailed,
}: {
  editing: boolean;
  supportsSend: boolean;
  waitingForAttachments: boolean;
  pendingAction: QueueAction | null;
  sendPending: boolean;
  failedAction: QueueAction | null;
  sendFailed: boolean;
}) {
  return (
    <>
      {!editing && !supportsSend ? (
        <Text style={styles.meta}>Update the host to send this queued request here.</Text>
      ) : null}
      {!editing && supportsSend && waitingForAttachments ? (
        <Text style={styles.meta}>
          Waiting for the originating device to upload attachments before sending.
        </Text>
      ) : null}
      {pendingAction || sendPending ? (
        <Text style={styles.meta} accessibilityLiveRegion="polite">
          {queuePendingText(pendingAction)}
        </Text>
      ) : null}
      {failedAction || sendFailed ? (
        <Text style={styles.meta} accessibilityRole="alert">
          {queueFailedText(failedAction)} Try again. (SHARED_QUEUE_UNAVAILABLE)
        </Text>
      ) : null}
    </>
  );
}

/**
 * Host-only rows keep attached bytes on the host while editing their text.
 */
function QueueRemoteActions({
  client,
  entry,
  serverId,
  onEdit,
  onDraft,
  onDiscardDraft,
  initialDraft,
}: {
  client: DaemonClient;
  entry: SharedQueueEntry;
  serverId: string;
  onEdit?: (entry: SharedQueueEntry) => void;
  onDraft: (entry: SharedQueueEntry, text: string) => void;
  onDiscardDraft: (entry: SharedQueueEntry) => void;
  initialDraft?: string;
}) {
  const [pendingAction, setPendingAction] = useState<QueueAction | null>(null);
  const claiming = useRef(false);
  const [failedAction, setFailedAction] = useState<QueueAction | null>(null);
  const remoteSend = useRemoteQueueSend({ client, entry, serverId });
  const clearSendError = remoteSend.clearError;
  const sendNow = remoteSend.send;
  const send = useCallback(() => {
    setFailedAction(null);
    sendNow();
  }, [sendNow]);
  const [editing, setEditing] = useState(initialDraft !== undefined);
  // The host holds the wire text, which can carry request-scoped task guidance.
  // The editor shows the person's request and rebuilds the same framing on save.
  const [expectedText, setExpectedText] = useState(entry.text);
  const original = useMemo(() => parseTaskModePrompt(expectedText), [expectedText]);
  const [draft, setDraft] = useState(initialDraft ?? original.text);
  const supportsEdit =
    client.getLastServerInfoMessage?.()?.features?.sharedPendingQueueEdit === true;
  const supportsComposerEdit = canEditInComposer(client, onEdit);
  const supportsSend = remoteSend.supported;
  const waitingForAttachments = remoteSend.waitingForAttachments;
  const cancel = useCallback(async (): Promise<boolean> => {
    const owner = useSharedQueueStore.getState().hosts[serverId]?.sourceId;
    try {
      const { sourceId: _sessionId, ...snapshot } = await client.cancelSharedQueue(
        entry.sourceId,
        entry.agentId,
        entry.id,
      );
      // A replaced connection must not restore its old snapshot or publisher identity.
      if (
        owner &&
        useSharedQueueStore.getState().hosts[serverId]?.sourceId === owner &&
        useSessionStore.getState().sessions[serverId]?.client === client
      ) {
        updateSharedQueue(serverId, snapshot);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [client, entry.agentId, entry.id, entry.sourceId, serverId]);
  const edit = useCallback(() => {
    if (claiming.current) return;
    clearSendError();
    if (supportsComposerEdit) {
      // A lost Edit reply can leave the host's held replacement visible on reconnect.
      // Restoring that existing draft needs no second host mutation or live connection.
      if (entry.heldForEditing) {
        onEdit?.(entry);
        return;
      }
      if (waitingForAttachments) return;
      claiming.current = true;
      setPendingAction("edit");
      setFailedAction(null);
      const owner = useSharedQueueStore.getState().hosts[serverId]?.sourceId;
      void (async () => {
        try {
          const { sourceId: _sessionId, ...snapshot } = await client.editSharedQueue({
            sourceId: entry.sourceId,
            agentId: entry.agentId,
            itemId: entry.id,
            expectedText: entry.text,
            text: entry.text,
            holdForEditing: true,
            editorLabel:
              useSharedQueueStore.getState().hosts[serverId]?.sourceLabel ?? "This device",
          });
          if (
            !owner ||
            useSharedQueueStore.getState().hosts[serverId]?.sourceId !== owner ||
            useSessionStore.getState().sessions[serverId]?.client !== client
          )
            return;
          const held = snapshot.entries.find(
            (candidate) =>
              candidate.agentId === entry.agentId &&
              candidate.order === entry.order &&
              candidate.heldForEditing,
          );
          if (!held) throw new Error("SHARED_QUEUE_ITEM_CHANGED");
          onEdit?.(held);
          updateSharedQueue(serverId, snapshot);
        } catch {
          setFailedAction("edit");
        } finally {
          claiming.current = false;
          setPendingAction(null);
        }
      })();
      return;
    }
    const presented = parseTaskModePrompt(entry.text);
    if (supportsEdit || entry.attachmentCount > 0) {
      setExpectedText(entry.text);
      setDraft(presented.text);
      setFailedAction(null);
      setEditing(true);
      onDraft(entry, presented.text);
      return;
    }
    claiming.current = true;
    setPendingAction("edit");
    setFailedAction(null);
    void (async () => {
      const claimed = await cancel();
      claiming.current = false;
      setPendingAction(null);
      if (claimed) onEdit?.(entry);
      else setFailedAction("edit");
    })();
  }, [
    cancel,
    clearSendError,
    client,
    entry,
    onDraft,
    onEdit,
    serverId,
    supportsComposerEdit,
    supportsEdit,
    waitingForAttachments,
  ]);
  const save = useCallback(() => {
    if (claiming.current || !supportsEdit || (waitingForAttachments && draft.trim())) return;
    claiming.current = true;
    setPendingAction("edit");
    setFailedAction(null);
    const owner = useSharedQueueStore.getState().hosts[serverId]?.sourceId;
    void (async () => {
      try {
        if (!draft.trim()) {
          if (!(await cancel())) throw new Error("SHARED_QUEUE_UNAVAILABLE");
          onDiscardDraft(entry);
          setEditing(false);
          return;
        }
        const { sourceId: _sessionId, ...snapshot } = await client.editSharedQueue({
          sourceId: entry.sourceId,
          agentId: entry.agentId,
          itemId: entry.id,
          expectedText,
          text: buildTaskModePrompt({
            mode: original.mode,
            text: draft,
          }),
        });
        if (
          owner &&
          useSharedQueueStore.getState().hosts[serverId]?.sourceId === owner &&
          useSessionStore.getState().sessions[serverId]?.client === client
        ) {
          updateSharedQueue(serverId, snapshot);
          onDiscardDraft(entry);
          setEditing(false);
        }
      } catch {
        setFailedAction("edit");
      } finally {
        claiming.current = false;
        setPendingAction(null);
      }
    })();
  }, [
    cancel,
    client,
    draft,
    entry,
    expectedText,
    onDiscardDraft,
    original.mode,
    serverId,
    supportsEdit,
    waitingForAttachments,
  ]);
  // The host retires the request's identity and releases its staged files, so a late
  // upload from the originating device cannot bring it back. An item that is already
  // sending or sent resolves on the host's next snapshot and keeps its existing state.
  const remove = useCallback(() => {
    if (claiming.current || remoteSend.pending || entry.heldForEditing || !waitingForAttachments)
      return;
    clearSendError();
    claiming.current = true;
    setPendingAction("delete");
    setFailedAction(null);
    void (async () => {
      try {
        if (await cancel()) onDiscardDraft(entry);
        else setFailedAction("delete");
      } finally {
        claiming.current = false;
        setPendingAction(null);
      }
    })();
  }, [cancel, clearSendError, entry, onDiscardDraft, remoteSend.pending, waitingForAttachments]);
  const changeDraft = useCallback(
    (text: string) => {
      setDraft(text);
      onDraft(entry, text);
    },
    [entry, onDraft],
  );
  const discardDraft = useCallback(() => {
    onDiscardDraft(entry);
    setEditing(false);
  }, [entry, onDiscardDraft]);
  const pending = pendingAction !== null || remoteSend.pending;
  const editable = supportsEdit || onEdit !== undefined || entry.attachmentCount > 0;
  return (
    <View style={[styles.remoteActionGroup, editing && styles.editingGroup]}>
      {editing ? (
        <QueueRemoteEditor
          draft={draft}
          originalText={original.text}
          attachmentCount={entry.attachmentCount}
          supportsEdit={supportsEdit}
          waitingForAttachments={waitingForAttachments}
          pending={pending}
          onChangeDraft={changeDraft}
          onDiscardDraft={discardDraft}
          onSave={save}
        />
      ) : null}
      {!editing ? (
        <QueueActionButtons
          onEdit={edit}
          onSendNow={send}
          editLabel={`Edit queued request from ${entry.sourceLabel}`}
          sendNowLabel={`Send queued request from ${entry.sourceLabel} now`}
          editDisabled={pending || !editable || (supportsComposerEdit && waitingForAttachments)}
          sendDisabled={
            pending || !supportsSend || waitingForAttachments || entry.heldForEditing === true
          }
          onDelete={waitingForAttachments && !entry.heldForEditing ? remove : undefined}
          deleteLabel={`Delete queued request from ${entry.sourceLabel}`}
          deleteDisabled={pending}
        />
      ) : null}
      <QueueRemoteStatus
        editing={editing}
        supportsSend={supportsSend}
        waitingForAttachments={waitingForAttachments}
        pendingAction={pendingAction}
        sendPending={remoteSend.pending}
        failedAction={failedAction}
        sendFailed={remoteSend.failed}
      />
    </View>
  );
}

function queueSourceSuffix(hostOwned: boolean | undefined, online: boolean): string {
  if (hostOwned) return " · Held on host";
  if (!online) return " · Device offline";
  return "";
}

/** The composer's single queue, including requests published by other devices. */
export function PendingQueue<T extends LocalQueueItem>({
  serverId,
  agentId,
  local,
  renderLocalActions,
  renderLocalAttachments,
  describeLocal,
  onEditShared,
  onMoveLocal,
}: {
  serverId: string;
  agentId: string;
  local: readonly T[];
  renderLocalActions(item: T): ReactNode;
  /** Local rows render real previews; shared summaries keep their count. */
  renderLocalAttachments?(item: T): ReactNode;
  describeLocal?(item: T): string | undefined;
  /** Called after the host retires a text-only shared request so its text can become a draft. */
  onEditShared?(entry: SharedQueueEntry): void;
  /** Moves one of this device's requests earlier or later among its own. */
  onMoveLocal?(id: string, offset: -1 | 1): void;
}) {
  const shared = useSharedQueueStore((state) => state.hosts[serverId]);
  const composerEntry = useQueueComposerEntry(serverId, agentId);
  const [drafts, setDrafts] = useState<Record<string, QueueEditDraft>>({});
  const client = useSessionStore((state) => state.sessions[serverId]?.client);
  const rows = mergePendingQueue({ agentId, local, shared }).filter(
    (row) =>
      !composerEntry ||
      row.shared?.sourceId !== composerEntry.sourceId ||
      row.shared?.id !== composerEntry.id,
  );
  const localOrder = rows.flatMap((row) => (row.local ? [row.local.id] : []));
  // A host that shares the queue but ignores a new order would send in the old one while this
  // device is offline, so it gets no controls.
  const features = client?.getLastServerInfoMessage?.()?.features;
  const reorderable =
    onMoveLocal !== undefined &&
    localOrder.length > 1 &&
    (!features?.sharedPendingQueue || features.sharedPendingQueueReorder === true);
  const [moveFocus, setMoveFocus] = useState<QueueMoveFocus | null>(null);
  const move = useCallback(
    (id: string, offset: -1 | 1) => {
      setMoveFocus({ id, offset });
      onMoveLocal?.(id, offset);
    },
    [onMoveLocal],
  );
  const clearMoveFocus = useCallback(() => setMoveFocus(null), []);
  const draftKey = useCallback(
    (entry: SharedQueueEntry) => JSON.stringify([serverId, agentId, entry.sourceId, entry.id]),
    [serverId, agentId],
  );
  const recordDraft = useCallback(
    (entry: SharedQueueEntry, text: string) =>
      setDrafts((current) => ({
        ...current,
        [draftKey(entry)]: { entry, text, serverId, agentId },
      })),
    [draftKey, serverId, agentId],
  );
  const discardDraftByKey = useCallback(
    (key: string) =>
      setDrafts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      }),
    [],
  );
  const discardDraft = useCallback(
    (entry: SharedQueueEntry) => discardDraftByKey(draftKey(entry)),
    [discardDraftByKey, draftKey],
  );
  const pending = local.length > 0 && shared?.status !== "synced";
  const disclosure = useQueueDisclosure(queueDisclosureScope(serverId, agentId));
  let pendingMessage = "Waiting to share this device's queue with the host...";
  if (shared?.status === "unsupported")
    pendingMessage = "Update the host to share queued requests.";
  if (shared?.status === "error")
    pendingMessage =
      "Queue sharing needs to reconnect. Your requests are still queued on this device.";
  const presentRow = useCallback(
    (row: PendingQueueRow<T>) => {
      const presented = presentQueuedText(row.text);
      return {
        text: presented.text,
        description: row.local ? describeLocal?.(row.local) : undefined,
      };
    },
    [describeLocal],
  );
  const renderItem = useCallback(
    (row: PendingQueueRow<T>) => {
      const presented = presentRow(row);
      const sourceSuffix = queueSourceSuffix(row.hostOwned, row.online);
      const attribution = row.shared ? queueEditAttribution(row.shared) : row.sourceLabel;
      let attachmentPreviews: ReactNode = undefined;
      if (row.local) {
        attachmentPreviews = renderLocalAttachments?.(row.local);
      } else if (row.shared?.attachmentLabels?.length && client) {
        attachmentPreviews = (
          <RemoteQueueAttachments entry={row.shared} client={client} serverId={serverId} />
        );
      }
      return (
        <View key={row.key} style={styles.item} testID="pending-queue-item">
          <View style={styles.header}>
            <View style={styles.headerContent}>
              <Text style={styles.device} testID="pending-queue-device">
                {attribution}
                {sourceSuffix}
              </Text>
            </View>
            {reorderable && row.local ? (
              <QueueMoveButtons
                id={row.local.id}
                position={localOrder.indexOf(row.local.id)}
                count={localOrder.length}
                focus={moveFocus}
                onMove={move}
                onFocused={clearMoveFocus}
              />
            ) : null}
          </View>
          <QueueAttachments count={row.attachmentCount} previews={attachmentPreviews} />
          <View style={styles.body}>
            <QueueMessage
              text={presented.text}
              sourceLabel={row.sourceLabel}
              online={row.online}
              hostOwned={row.hostOwned}
              attachmentCount={0}
              description={presented.description}
            />
            {row.local ? renderLocalActions(row.local) : null}
            {!row.local && row.shared && client ? (
              <QueueRemoteActions
                key={serverId}
                client={client}
                entry={row.shared}
                serverId={serverId}
                onEdit={onEditShared}
                onDraft={recordDraft}
                onDiscardDraft={discardDraft}
                initialDraft={drafts[draftKey(row.shared)]?.text}
              />
            ) : null}
          </View>
        </View>
      );
    },
    [
      clearMoveFocus,
      client,
      discardDraft,
      draftKey,
      drafts,
      localOrder,
      move,
      moveFocus,
      onEditShared,
      presentRow,
      recordDraft,
      renderLocalActions,
      renderLocalAttachments,
      reorderable,
      serverId,
    ],
  );
  if (!rows.length) return null;
  // A closed queue whose toggle lives in the pill row shows nothing, so it must not take a slot
  // in the composer's column either: the column's gap would push the input down by one gap.
  // The disclosure stays mounted because it publishes the count the pill row shows.
  const hidden = disclosure.closed && disclosure.hosted && !pending;
  return (
    <View style={hidden ? styles.hidden : styles.container} testID="pending-queue">
      {rows.length ? (
        <QueueDisclosure
          key={JSON.stringify([serverId, agentId])}
          scope={queueDisclosureScope(serverId, agentId)}
          items={rows}
          renderItem={renderItem}
        />
      ) : null}
      {pending ? (
        <Text style={styles.meta} accessibilityLiveRegion="polite">
          {pendingMessage}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2] },
  hidden: { display: "none" },
  item: {
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  headerContent: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  body: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  device: {
    flexShrink: 1,
    maxWidth: "100%",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  remoteActionGroup: {
    alignItems: "flex-end",
    flexShrink: 0,
    maxWidth: "100%",
    gap: theme.spacing[1],
  },
  editingGroup: { width: "100%", alignItems: "stretch" },
  editor: { width: "100%", gap: theme.spacing[2] },
  editorInput: {
    minHeight: 88,
    maxHeight: 240,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.border,
    borderWidth: theme.borderWidth[1],
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[2],
  },
  remoteActions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
}));

export {
  clearQueueDeliveryStatus,
  clearQueueDeliveryStatusForHost,
  queueDeliveryKey,
  readQueueDeliveryStatus,
  setQueueDeliveryStatus,
  useQueueDeliveryStatus,
  useQueueDeliveryStore,
  type QueueDeliveryStatus,
} from "./delivery-status";
