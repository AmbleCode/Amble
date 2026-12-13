import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import { useHosts } from "@/runtime/host-runtime";
import { useDownloadStore } from "@/stores/download-store";

const MAX_PREVIEW_BASE64_CHARS = 8 * 1024 * 1024; // 6 MiB staged image, base64 encoded.

function safeImageUri(image: { mimeType: string; data: string } | null): string | null {
  if (
    !image ||
    !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(image.mimeType) ||
    image.data.length === 0 ||
    image.data.length > MAX_PREVIEW_BASE64_CHARS ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)
  )
    return null;
  return `data:${image.mimeType};base64,${image.data}`;
}

function RemoteImageTile({
  imageIndex,
  label,
  uri,
  failed,
  onOpen,
  onRetry,
  onError,
}: {
  imageIndex: number;
  label: string;
  uri?: string;
  failed?: boolean;
  onOpen(uri: string): void;
  onRetry(imageIndex: number): void;
  onError(imageIndex: number): void;
}) {
  const source = useMemo(() => ({ uri: uri ?? "" }), [uri]);
  const open = useCallback(() => {
    if (uri) onOpen(uri);
  }, [onOpen, uri]);
  const retry = useCallback(() => onRetry(imageIndex), [imageIndex, onRetry]);
  const fail = useCallback(() => onError(imageIndex), [imageIndex, onError]);
  if (uri)
    return (
      <Pressable
        testID={`queued-remote-image-${imageIndex}`}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`Expand ${label}`}
        style={styles.frame}
      >
        <Image source={source} style={styles.thumbnail} accessibilityLabel={label} onError={fail} />
      </Pressable>
    );
  return (
    <Pressable
      onPress={failed ? retry : undefined}
      disabled={!failed}
      accessibilityRole={failed ? "button" : "text"}
      accessibilityLabel={failed ? `Retry ${label}` : `Loading ${label}`}
      style={styles.placeholder}
    >
      <Text style={styles.label} accessibilityRole={failed ? "alert" : undefined}>
        {failed ? "Image unavailable. Retry" : "Loading image..."}
      </Text>
    </Pressable>
  );
}

function invalidateGeneration(generation: { current: number }): void {
  generation.current++;
}

/** Visible host-owned images use the same authorized, entry-scoped RPC as the lightbox. */
export function RemoteQueueAttachments({
  entry,
  client,
  serverId,
}: {
  entry: SharedQueueEntry;
  client: DaemonClient;
  serverId: string;
}) {
  const [lightbox, setLightbox] = useState<{ entryKey: string; uri: string } | null>(null);
  const [images, setImages] = useState<{
    entryKey: string;
    uris: Record<number, string>;
    failed: Record<number, boolean>;
  } | null>(null);
  const generation = useRef(0);
  const hosts = useHosts();
  const daemonProfile = hosts.find((host) => host.serverId === serverId);
  const startDownload = useDownloadStore((state) => state.startDownload);
  const labels = entry.attachmentLabels;
  const entryKey = JSON.stringify([serverId, entry.sourceId, entry.agentId, entry.id]);
  const imageIndicesKey =
    labels
      ?.filter((attachment) => attachment.kind === "image" && attachment.imageIndex !== undefined)
      .map((attachment) => attachment.imageIndex)
      .join(",") ?? "";
  const fetchImage = useCallback(
    async (imageIndex: number, current: number) => {
      if (generation.current !== current) return;
      setImages((state) => ({
        entryKey,
        uris: state?.entryKey === entryKey ? state.uris : {},
        failed: { ...(state?.entryKey === entryKey ? state.failed : {}), [imageIndex]: false },
      }));
      try {
        const response = await client.getSharedQueueImage({
          sourceId: entry.sourceId,
          agentId: entry.agentId,
          itemId: entry.id,
          imageIndex,
        });
        const uri = safeImageUri(response.image);
        if (generation.current !== current) return;
        setImages((state) => ({
          entryKey,
          uris: {
            ...(state?.entryKey === entryKey ? state.uris : {}),
            ...(uri ? { [imageIndex]: uri } : {}),
          },
          failed: { ...(state?.entryKey === entryKey ? state.failed : {}), [imageIndex]: !uri },
        }));
      } catch {
        if (generation.current !== current) return;
        setImages((state) => ({
          entryKey,
          uris: state?.entryKey === entryKey ? state.uris : {},
          failed: { ...(state?.entryKey === entryKey ? state.failed : {}), [imageIndex]: true },
        }));
      }
    },
    [client, entry.agentId, entry.id, entry.sourceId, entryKey],
  );
  const markImageFailed = useCallback(
    (imageIndex: number) => {
      setImages((state) => {
        if (state?.entryKey !== entryKey) return state;
        const uris = { ...state.uris };
        delete uris[imageIndex];
        return { entryKey, uris, failed: { ...state.failed, [imageIndex]: true } };
      });
    },
    [entryKey],
  );
  useEffect(() => {
    const current = ++generation.current;
    const indices = imageIndicesKey.split(",").filter(Boolean).map(Number);
    // Serial reads avoid a burst of large image responses on a narrow phone.
    void (async () => {
      for (const imageIndex of indices) {
        if (generation.current !== current) return;
        await fetchImage(imageIndex, current);
      }
    })();
    return () => invalidateGeneration(generation);
  }, [entryKey, fetchImage, imageIndicesKey]);
  const openImage = useCallback(
    (uri: string) => {
      setLightbox({ entryKey, uri });
    },
    [entryKey],
  );
  const retryImage = useCallback(
    (imageIndex: number) => {
      void fetchImage(imageIndex, generation.current);
    },
    [fetchImage],
  );
  const closeLightbox = useCallback(() => setLightbox(null), []);
  const lightboxSource = useMemo(
    () => (lightbox?.entryKey === entryKey ? { type: "uri" as const, uri: lightbox.uri } : null),
    [entryKey, lightbox],
  );
  const downloadFile = (attachmentIndex: number, label: string) => {
    void startDownload({
      serverId,
      scopeId: entry.agentId,
      fileName: label,
      path: `shared-queue:${entry.sourceId}:${entry.id}:${attachmentIndex}`,
      daemonProfile,
      downloadClient: client,
      getConnectionRoute: () => client.getConnectionRoute(),
      requestFileDownloadToken: async () => {
        const response = await client.getSharedQueueFileToken({
          sourceId: entry.sourceId,
          agentId: entry.agentId,
          itemId: entry.id,
          attachmentIndex,
        });
        return response.file
          ? {
              token: response.file.token,
              fileName: response.file.fileName,
              mimeType: response.file.mimeType,
              error: null,
            }
          : { token: null, fileName: null, mimeType: null, error: "File unavailable" };
      },
    });
  };
  if (!labels?.length) return null;
  let attachmentIndex = 0;
  const otherOccurrences = new Map<string, number>();
  return (
    <View style={styles.container}>
      {labels.map((attachment) => {
        if (attachment.kind === "image" && attachment.imageIndex !== undefined) {
          const imageIndex = attachment.imageIndex;
          const uri = images?.entryKey === entryKey ? images.uris[imageIndex] : undefined;
          const failed = images?.entryKey === entryKey && images.failed[imageIndex];
          return (
            <RemoteImageTile
              key={`image:${imageIndex}`}
              imageIndex={imageIndex}
              label={attachment.label}
              uri={uri}
              failed={failed}
              onOpen={openImage}
              onRetry={retryImage}
              onError={markImageFailed}
            />
          );
        }
        const fileIndex = attachmentIndex++;
        if (
          attachment.kind === "file" &&
          client.getLastServerInfoMessage()?.features?.sharedPendingQueueFileTokens === true
        )
          return (
            <Pressable
              key={`file:${fileIndex}`}
              style={styles.file}
              accessibilityRole="button"
              accessibilityLabel={`Download ${attachment.label}`}
              // oxlint-disable-next-line react-perf/jsx-no-new-function-as-prop -- entry-scoped file index
              onPress={() => downloadFile(fileIndex, attachment.label)}
            >
              <Text style={styles.link}>Download {attachment.label}</Text>
            </Pressable>
          );
        const otherKey = `${attachment.kind}:${attachment.label}`;
        const occurrence = otherOccurrences.get(otherKey) ?? 0;
        otherOccurrences.set(otherKey, occurrence + 1);
        return (
          <Text key={`${otherKey}:${occurrence}`} style={styles.label}>
            {attachment.label}
          </Text>
        );
      })}
      <AttachmentLightbox source={lightboxSource} onClose={closeLightbox} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    minWidth: 0,
    maxWidth: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
  },
  frame: {
    flexShrink: 0,
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    overflow: "hidden",
  },
  thumbnail: { width: 48, height: 48 },
  placeholder: { minWidth: 48, minHeight: 48, justifyContent: "center" },
  file: { maxWidth: "100%", flexShrink: 1 },
  label: { maxWidth: "100%", color: theme.colors.mutedForeground, fontSize: theme.fontSize.sm },
  link: { maxWidth: "100%", color: theme.colors.accent, fontSize: theme.fontSize.sm },
}));
