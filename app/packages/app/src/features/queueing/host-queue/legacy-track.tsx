import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Pencil from "lucide-react-native/icons/pencil";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import type { ImageLightboxSource } from "@/components/attachment-lightbox";
import { mutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { paneContentToolbarIconSize, ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { COMPOSER_PADDING_HORIZONTAL } from "@/composer/input/toolbar-rails";
import type { RestoredQueuedMessage } from "@/composer/queue/actions";
import { useIsCompactFormFactor } from "@/constants/layout";
import { deviceLabel } from "./device-line";
import { ImageStrip } from "./images";
import { applyLegacySnapshot } from "./legacy-store";
import { QueueMessageText } from "./message";

const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedPencil = withUnistyles(Pencil);
const ThemedX = withUnistyles(X);

interface LegacyTrackProps {
  serverId: string;
  client: DaemonClient | null;
  entries: readonly SharedQueueEntry[];
  onRestore: (message: RestoredQueuedMessage) => void;
  onError: (error: unknown) => void;
}

/** Messages an older app left in the host's shared queue. */
export function LegacyQueueTrack(props: LegacyTrackProps): ReactElement | null {
  const { t } = useTranslation();
  if (!props.client || props.entries.length === 0) return null;
  return (
    <View style={styles.rows} role="list" aria-label={t("heldQueue.olderTitle")}>
      {props.entries.map((entry) => (
        <LegacyRow
          key={`${entry.sourceId}\n${entry.id}`}
          {...props}
          client={props.client!}
          entry={entry}
        />
      ))}
    </View>
  );
}

function useStagedImages(client: DaemonClient, entry: SharedQueueEntry) {
  const count = entry.staged
    ? (entry.attachmentLabels?.filter((label) => label.kind === "image").length ?? 0)
    : 0;
  const { sourceId, agentId, id } = entry;
  const [sources, setSources] = useState<readonly ImageLightboxSource[]>([]);
  useEffect(() => {
    let current = true;
    void (async () => {
      const found: ImageLightboxSource[] = [];
      for (let imageIndex = 0; imageIndex < Math.min(count, 4); imageIndex += 1) {
        const request = { sourceId, agentId, itemId: id, imageIndex };
        const { image } = await client.getSharedQueueImage(request);
        if (image) found.push({ type: "uri", uri: `data:${image.mimeType};base64,${image.data}` });
      }
      if (current) setSources(found);
      // The row keeps its attachment count when an image cannot be read.
    })().catch(() => undefined);
    return () => {
      current = false;
    };
  }, [agentId, client, count, id, sourceId]);
  return sources;
}

function LegacyRow({
  serverId,
  client,
  entry,
  onRestore,
  onError,
}: LegacyTrackProps & { client: DaemonClient; entry: SharedQueueEntry }): ReactElement {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const iconSize = paneContentToolbarIconSize(isCompact);
  const images = useStagedImages(client, entry);
  const [busy, setBusy] = useState(false);
  const text = useMemo(() => parseTaskModePrompt(entry.text).text, [entry.text]);
  const features = client.getLastServerInfoMessage()?.features;
  const canSend =
    features?.sharedPendingQueueSend === true && (entry.staged || entry.attachmentCount === 0);
  const from = deviceLabel(
    {
      deviceName: entry.sourceLabel,
      ...(entry.editedBy
        ? {
            editedBy: entry.editedBy.deviceLabel,
            editedAt: new Date(entry.editedBy.timestamp).toISOString(),
          }
        : {}),
    },
    t,
  );

  const run = useCallback(
    (action: () => Promise<void>) => {
      setBusy(true);
      action()
        .catch(onError)
        .finally(() => setBusy(false));
    },
    [onError],
  );
  const cancel = useCallback(async () => {
    const { sourceId, agentId, id } = entry;
    applyLegacySnapshot(serverId, await client.cancelSharedQueue(sourceId, agentId, id));
  }, [client, entry, serverId]);
  const handleCancel = useCallback(() => run(cancel), [cancel, run]);
  const handleEdit = useCallback(
    () =>
      run(async () => {
        // The host must give the message up before the box gets it, or it could send twice.
        await cancel();
        onRestore({ text: entry.text, attachments: [], providerSwitch: null });
      }),
    [cancel, entry.text, onRestore, run],
  );
  const handleSendNow = useCallback(
    () =>
      run(async () => {
        const { sourceId, agentId, id } = entry;
        applyLegacySnapshot(
          serverId,
          await client.sendSharedQueue({
            sourceId,
            agentId,
            itemId: id,
            expectedText: entry.text,
          }),
        );
      }),
    [client, entry, run, serverId],
  );

  return (
    <View style={styles.row} role="listitem">
      <View style={styles.body}>
        <Text style={styles.status} numberOfLines={2}>
          {from ?? t("heldQueue.olderTitle")}
        </Text>
        {text ? <QueueMessageText text={text} /> : null}
        <ImageStrip sources={images} />
        {entry.attachmentCount > 0 ? (
          <Text style={styles.status}>
            {t("composer.queue.attachmentCount", { count: entry.attachmentCount })}
          </Text>
        ) : null}
      </View>
      {/* Editing would drop attachments the host holds, so only text can be edited. */}
      {entry.attachmentCount === 0 ? (
        <ToolbarButton
          label={t("composer.queue.edit")}
          tooltipSide="top"
          compact={isCompact}
          disabled={busy}
          onPress={handleEdit}
        >
          <ThemedPencil size={iconSize} uniProps={mutedIconColorMapping} />
        </ToolbarButton>
      ) : null}
      <ToolbarButton
        label={t("composer.queue.sendNow")}
        tooltipSide="top"
        compact={isCompact}
        disabled={busy || !canSend}
        onPress={handleSendNow}
      >
        <ThemedArrowUp size={iconSize} uniProps={mutedIconColorMapping} />
      </ToolbarButton>
      <ToolbarButton
        label={t("composer.queue.cancel")}
        tooltipSide="top"
        compact={isCompact}
        disabled={busy}
        onPress={handleCancel}
      >
        <ThemedX size={iconSize} uniProps={mutedIconColorMapping} />
      </ToolbarButton>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  rows: { gap: theme.spacing[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: COMPOSER_PADDING_HORIZONTAL,
    paddingRight: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  body: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  status: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
