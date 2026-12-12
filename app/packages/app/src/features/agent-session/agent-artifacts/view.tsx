import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Files, Trash2 } from "lucide-react-native";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { AttachmentThumbnail } from "@/components/attachment-pill";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useSessionStore } from "@/stores/session-store";
import type { Theme } from "@/styles/theme";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { confirmDialog } from "@/utils/confirm-dialog";
import { artifactOpenRequest, artifactOpensInTab, screenshotOpenRequest } from "./file-tab-request";
import { hostArtifactSources } from "./host-list";
import {
  AGENT_ARTIFACT_KIND_LABELS,
  isWorkspaceArtifact,
  projectAgentArtifacts,
  type AgentArtifactBucket,
  type AgentArtifactItem,
} from "./projection";
import { artifactDetails, splitArtifactName } from "./row-details";
import { collectLinkedArtifacts } from "./sources";
import { classifyUploadPreview } from "./upload-preview";
import { useHostArtifacts } from "./use-host-artifacts";
import { useUploadPreview } from "./use-upload-preview";
import { AgentArtifactUploadSheet, type UploadArtifact } from "./upload-viewer";

type ScreenshotItem = Extract<AgentArtifactItem, { kind: "screenshot" }>;

const THUMBNAIL_SIZE = 48;
const DELETE_ICON_SIZE = 16;
const ICON_SIZE = 24;
const EMPTY_ICON_SIZE = 32;

const ThemedFiles = withUnistyles(Files);
const ThemedTrash = withUnistyles(Trash2);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

interface ArtifactRowProps {
  item: AgentArtifactItem;
  onPress: () => void;
  onDelete?: (item: AgentArtifactItem) => void;
  children: ReactNode;
}

/** One list row: preview, then the file name over its type, size and time. */
function ArtifactRow({ item, onPress, onDelete, children }: ArtifactRowProps) {
  const { stem, extension } = splitArtifactName(item.label);
  const details = artifactDetails(item);
  const handleDelete = useCallback(() => onDelete?.(item), [item, onDelete]);
  const row = (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={`Open ${AGENT_ARTIFACT_KIND_LABELS[item.kind]} ${item.label}`}
      onPress={onPress}
      style={onDelete ? styles.rowBesideAction : styles.row}
      highlightStyle={styles.rowPressed}
      testID={`agent-artifact-${item.kind}-${item.id}`}
    >
      <View style={styles.thumbnail}>{children}</View>
      <View style={styles.copy}>
        {/* The stem gives way first, so a long name still ends in its extension. */}
        <View style={styles.nameLine}>
          <Text style={styles.nameStem} numberOfLines={1}>
            {stem}
          </Text>
          {extension ? <Text style={styles.nameExtension}>{extension}</Text> : null}
        </View>
        {details ? (
          <Text style={styles.meta} numberOfLines={1}>
            {details}
          </Text>
        ) : null}
      </View>
    </PressHighlight>
  );
  if (!onDelete) return row;
  return (
    <View style={styles.actionLine}>
      {row}
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={`Delete ${item.label} from artifacts`}
        onPress={handleDelete}
        style={styles.action}
        highlightStyle={styles.rowPressed}
        testID={`agent-artifact-delete-${item.id}`}
      >
        <ThemedTrash size={DELETE_ICON_SIZE} uniProps={mutedColor} />
      </PressHighlight>
    </View>
  );
}

/**
 * Screenshot row: the captured image beside its name. Tapping it opens the
 * attachment lightbox the message image already uses. Inline daemon images have no local
 * metadata to resolve, so they render from their data URI.
 */
function ScreenshotRow({
  item,
  onOpen,
}: {
  item: ScreenshotItem;
  onOpen: (item: ScreenshotItem) => void;
}) {
  const handlePress = useCallback(() => onOpen(item), [item, onOpen]);
  const [imageFailed, setImageFailed] = useState(false);
  const dataUri = item.dataUri ?? null;
  const dataUriSource = useMemo(() => ({ uri: dataUri ?? "" }), [dataUri]);
  const handleImageError = useCallback(() => setImageFailed(true), []);
  useEffect(() => {
    setImageFailed(false);
  }, [dataUri, item.metadata]);
  const placeholder = (
    <View testID={`agent-artifact-placeholder-${item.id}`}>
      <MaterialFileIcon fileName={item.label} size={ICON_SIZE} />
    </View>
  );
  let preview = placeholder;
  if (!imageFailed) {
    if (dataUri) {
      preview = (
        <Image source={dataUriSource} style={styles.thumbnailImage} onError={handleImageError} />
      );
    } else if (item.metadata) {
      preview = (
        <AttachmentThumbnail
          metadata={item.metadata}
          size={THUMBNAIL_SIZE}
          onError={handleImageError}
        />
      );
    }
  }
  return (
    <ArtifactRow item={item} onPress={handlePress}>
      {preview}
    </ArtifactRow>
  );
}

/**
 * One shared or generated file. Images resolve through the host download-token path and
 * render as thumbnails; every other type shows the file-type placeholder icon. Tapping the
 * row opens the upload viewer, which asks the host for a bounded download token.
 */
function UploadRow({
  serverId,
  item,
  uploadsSupported,
  onOpen,
  onDelete,
}: {
  serverId: string;
  item: UploadArtifact;
  uploadsSupported: boolean;
  onOpen: (item: UploadArtifact) => void;
  onDelete?: (item: AgentArtifactItem) => void;
}) {
  const unavailable = item.unavailable === true;
  const handlePress = useCallback(() => {
    if (!unavailable) onOpen(item);
  }, [item, onOpen, unavailable]);
  const previewKind = classifyUploadPreview(item.mimeType, item.label);
  const supported = !unavailable && (isWorkspaceArtifact(item) || uploadsSupported);
  const preview = useUploadPreview({
    serverId,
    artifact: item,
    enabled: previewKind === "image" && supported,
  });
  const uri =
    preview.status === "ready" && preview.source.kind === "uri" ? preview.source.uri : null;
  const imageSource = useMemo(() => ({ uri: uri ?? "" }), [uri]);
  const [imageFailed, setImageFailed] = useState(false);
  const handleImageError = useCallback(() => setImageFailed(true), []);
  useEffect(() => {
    setImageFailed(false);
  }, [uri]);
  return (
    <ArtifactRow item={item} onPress={handlePress} onDelete={onDelete}>
      {uri && !imageFailed ? (
        <Image source={imageSource} style={styles.thumbnailImage} onError={handleImageError} />
      ) : (
        <View testID={`agent-artifact-placeholder-${item.id}`}>
          <MaterialFileIcon fileName={item.label} size={ICON_SIZE} />
        </View>
      )}
    </ArtifactRow>
  );
}

export interface AgentArtifactsListProps {
  serverId: string;
  agentId?: string;
  buckets: readonly AgentArtifactBucket[];
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
  /** Set when the host keeps the list and this device may delete from it. */
  onDelete?: (item: AgentArtifactItem) => void;
}

/** Lists chat-linked artifacts in sections; screenshots open in the attachment lightbox. */
export function AgentArtifactsList({
  serverId,
  agentId,
  buckets,
  onOpenWorkspaceFile,
  onDelete,
}: AgentArtifactsListProps) {
  const [screenshot, setScreenshot] = useState<ScreenshotItem | null>(null);
  const screenshotSource = useMemo<ImageLightboxSource | null>(() => {
    if (screenshot?.dataUri) return { type: "uri", uri: screenshot.dataUri };
    return screenshot?.metadata ? { type: "attachment", metadata: screenshot.metadata } : null;
  }, [screenshot]);
  const [upload, setUpload] = useState<UploadArtifact | null>(null);
  const uploadsSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.uploadDownload === true,
  );
  const closeScreenshot = useCallback(() => setScreenshot(null), []);
  const closeUpload = useCallback(() => setUpload(null), []);
  const openScreenshot = useCallback((item: ScreenshotItem) => setScreenshot(item), []);
  const openScreenshotInTab = useCallback(() => {
    if (!screenshot || !agentId || !onOpenWorkspaceFile) return;
    onOpenWorkspaceFile(screenshotOpenRequest(agentId, screenshot));
    setScreenshot(null);
  }, [screenshot, agentId, onOpenWorkspaceFile]);
  const openUploadInTab = useCallback(() => {
    if (!upload || !onOpenWorkspaceFile) return;
    onOpenWorkspaceFile(artifactOpenRequest(upload));
    setUpload(null);
  }, [upload, onOpenWorkspaceFile]);
  const openUpload = useCallback(
    (item: UploadArtifact) => {
      if (artifactOpensInTab(item) && onOpenWorkspaceFile) {
        onOpenWorkspaceFile(artifactOpenRequest(item));
        return;
      }
      setUpload(item);
    },
    [onOpenWorkspaceFile],
  );
  return (
    <View style={styles.root} testID="agent-artifacts">
      {buckets.length === 0 ? (
        <View style={styles.empty}>
          <ThemedFiles size={EMPTY_ICON_SIZE} uniProps={mutedColor} />
          <Text style={styles.emptyText}>
            No files, recordings or screenshots have been shared or created in this conversation.
          </Text>
        </View>
      ) : null}
      {buckets.map((bucket) => (
        <View key={bucket.kind} testID={`agent-artifacts-${bucket.kind}`}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{AGENT_ARTIFACT_KIND_LABELS[bucket.kind]}</Text>
            <Text style={styles.meta}>{String(bucket.items.length)}</Text>
          </View>
          <View>
            {bucket.items.map((item) =>
              item.kind === "screenshot" ? (
                <ScreenshotRow
                  key={`${item.kind}:${item.id}`}
                  item={item}
                  onOpen={openScreenshot}
                />
              ) : (
                <UploadRow
                  key={`${item.kind}:${item.id}`}
                  serverId={serverId}
                  item={item}
                  uploadsSupported={uploadsSupported}
                  onOpen={openUpload}
                  onDelete={onDelete}
                />
              ),
            )}
          </View>
        </View>
      ))}
      <AttachmentLightbox
        source={screenshotSource}
        onClose={closeScreenshot}
        onOpenInTab={agentId && onOpenWorkspaceFile ? openScreenshotInTab : undefined}
      />
      {upload ? (
        <AgentArtifactUploadSheet
          key={`${serverId}:${upload.kind}:${upload.id}`}
          serverId={serverId}
          artifact={upload}
          onClose={closeUpload}
          onOpenInTab={onOpenWorkspaceFile ? openUploadInTab : undefined}
        />
      ) : null}
    </View>
  );
}

export interface AgentArtifactsViewProps {
  serverId: string;
  agentId: string;
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
}

/**
 * The chat's artifacts: the host's saved record where it keeps one, otherwise what the
 * loaded conversation shows.
 */
export function AgentArtifactsView({
  serverId,
  agentId,
  onOpenWorkspaceFile,
}: AgentArtifactsViewProps) {
  const workspaceRoot = useSessionStore((state) => {
    const session = state.sessions[serverId];
    return session?.agents.get(agentId)?.cwd ?? session?.agentDetails.get(agentId)?.cwd;
  });
  const streamTail = useSessionStore((state) =>
    state.sessions[serverId]?.agentStreamTail.get(agentId),
  );
  const streamHead = useSessionStore((state) =>
    state.sessions[serverId]?.agentStreamHead.get(agentId),
  );
  const { supported, list, remove } = useHostArtifacts(serverId, agentId);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const buckets = useMemo(() => {
    if (supported) {
      return projectAgentArtifacts(hostArtifactSources(list?.artifacts ?? [], list?.cwd ?? null));
    }
    return projectAgentArtifacts(
      collectLinkedArtifacts([...(streamTail ?? []), ...(streamHead ?? [])], workspaceRoot),
    );
  }, [supported, list, streamHead, streamTail, workspaceRoot]);
  const handleDelete = useCallback(
    async (item: AgentArtifactItem) => {
      const confirmed = await confirmDialog({
        title: "Delete from artifacts?",
        message: `${item.label} leaves this chat's list, with the copy this computer saved. Files in your projects are not touched.`,
        confirmLabel: "Delete",
        destructive: true,
      });
      if (confirmed && remove) setDeleteFailed(!(await remove(item.id)));
    },
    [remove],
  );
  if (supported && !list) {
    return <Text style={styles.emptyText}>Loading artifacts…</Text>;
  }
  return (
    <>
      {deleteFailed ? (
        <Text style={styles.meta}>Could not delete. Reconnect to this computer and try again.</Text>
      ) : null}
      <AgentArtifactsList
        key={`${serverId}:${agentId}:${workspaceRoot}`}
        serverId={serverId}
        agentId={agentId}
        buckets={buckets}
        onOpenWorkspaceFile={onOpenWorkspaceFile}
        onDelete={remove ? handleDelete : undefined}
      />
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The sheet owns the content inset, so the list adds none of its own.
  root: { gap: theme.spacing[6] },
  empty: {
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[8],
  },
  emptyText: {
    maxWidth: 280,
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[1],
  },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  // The row hangs into the sheet's gutter so its preview stays on the heading's rail.
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    marginHorizontal: -theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  rowPressed: { backgroundColor: theme.colors.interactionHighlight },
  actionLine: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  rowBesideAction: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    marginLeft: -theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  // A full touch target, hung into the sheet's gutter like the row.
  action: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  thumbnail: {
    width: THUMBNAIL_SIZE,
    height: THUMBNAIL_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
    backgroundColor: theme.colors.surface2,
  },
  thumbnailImage: { width: "100%", height: "100%" },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  nameLine: { flexDirection: "row", minWidth: 0 },
  nameStem: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  nameExtension: {
    flexShrink: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
