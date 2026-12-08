import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { AttachmentThumbnail } from "@/components/attachment-pill";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { useSessionStore } from "@/stores/session-store";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { artifactOpenRequest, artifactOpensInTab, screenshotOpenRequest } from "./file-tab-request";
import {
  AGENT_ARTIFACT_KIND_LABELS,
  isWorkspaceArtifact,
  projectAgentArtifacts,
  type AgentArtifactBucket,
  type AgentArtifactItem,
} from "./projection";
import { collectLinkedArtifacts } from "./sources";
import { classifyUploadPreview } from "./upload-preview";
import { useUploadPreview } from "./use-upload-preview";
import { AgentArtifactUploadSheet, type UploadArtifact } from "./upload-viewer";

type ScreenshotItem = Extract<AgentArtifactItem, { kind: "screenshot" }>;

const TILE_SIZE = 84;
const TILE_ICON_SIZE = 40;

interface ArtifactTileProps {
  label: string;
  accessibilityLabel: string;
  testID: string;
  onPress: () => void;
  children: ReactNode;
}

/** One square grid cell: preview on top, file name underneath. */
function ArtifactTile({ label, accessibilityLabel, testID, onPress, children }: ArtifactTileProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={styles.tile}
      testID={testID}
    >
      <View style={styles.tilePreview}>{children}</View>
      <Text style={styles.tileLabel} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Screenshot preview: the captured image with its name underneath. Tapping it opens the
 * attachment lightbox the message image already uses. Inline daemon images have no local
 * metadata to resolve, so they render from their data URI.
 */
function ScreenshotTile({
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
      <MaterialFileIcon fileName={item.label} size={TILE_ICON_SIZE} />
    </View>
  );
  let preview = placeholder;
  if (!imageFailed) {
    if (dataUri) {
      preview = (
        <Image source={dataUriSource} style={styles.tileImage} onError={handleImageError} />
      );
    } else if (item.metadata) {
      preview = (
        <AttachmentThumbnail metadata={item.metadata} size={TILE_SIZE} onError={handleImageError} />
      );
    }
  }
  return (
    <ArtifactTile
      label={item.label}
      accessibilityLabel={`Open ${AGENT_ARTIFACT_KIND_LABELS.screenshot} ${item.label}`}
      testID={`agent-artifact-screenshot-${item.id}`}
      onPress={handlePress}
    >
      {preview}
    </ArtifactTile>
  );
}

/**
 * One shared or generated file. Images resolve through the host download-token path and
 * render as thumbnails; every other type shows the file-type placeholder icon. Tapping the
 * tile opens the upload viewer, which asks the host for a bounded download token.
 */
function UploadTile({
  serverId,
  item,
  uploadsSupported,
  onOpen,
}: {
  serverId: string;
  item: UploadArtifact;
  uploadsSupported: boolean;
  onOpen: (item: UploadArtifact) => void;
}) {
  const handlePress = useCallback(() => onOpen(item), [item, onOpen]);
  const previewKind = classifyUploadPreview(item.mimeType, item.label);
  const supported = isWorkspaceArtifact(item) || uploadsSupported;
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
    <ArtifactTile
      label={item.label}
      accessibilityLabel={`Open ${AGENT_ARTIFACT_KIND_LABELS[item.kind]} ${item.label}`}
      testID={`agent-artifact-${item.kind}-${item.id}`}
      onPress={handlePress}
    >
      {uri && !imageFailed ? (
        <Image source={imageSource} style={styles.tileImage} onError={handleImageError} />
      ) : (
        <View testID={`agent-artifact-placeholder-${item.id}`}>
          <MaterialFileIcon fileName={item.label} size={TILE_ICON_SIZE} />
        </View>
      )}
    </ArtifactTile>
  );
}

export interface AgentArtifactsListProps {
  serverId: string;
  agentId?: string;
  buckets: readonly AgentArtifactBucket[];
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
}

/** Lists chat-linked artifacts as a grid; screenshots open in the attachment lightbox. */
export function AgentArtifactsList({
  serverId,
  agentId,
  buckets,
  onOpenWorkspaceFile,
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
        <Text style={styles.meta}>
          No files, recordings or screenshots have been shared or created in this conversation.
        </Text>
      ) : null}
      {buckets.map((bucket) => (
        <View key={bucket.kind} style={styles.section} testID={`agent-artifacts-${bucket.kind}`}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{AGENT_ARTIFACT_KIND_LABELS[bucket.kind]}</Text>
            <Text style={styles.meta}>{String(bucket.items.length)}</Text>
          </View>
          <View style={styles.gallery}>
            {bucket.items.map((item) =>
              item.kind === "screenshot" ? (
                <ScreenshotTile
                  key={`${item.kind}:${item.id}`}
                  item={item}
                  onOpen={openScreenshot}
                />
              ) : (
                <UploadTile
                  key={`${item.kind}:${item.id}`}
                  serverId={serverId}
                  item={item}
                  uploadsSupported={uploadsSupported}
                  onOpen={openUpload}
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

/** Collects shared and generated files from the agent's loaded conversation. */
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
  const buckets = useMemo(
    () =>
      projectAgentArtifacts(
        collectLinkedArtifacts([...(streamTail ?? []), ...(streamHead ?? [])], workspaceRoot),
      ),
    [streamHead, streamTail, workspaceRoot],
  );
  return (
    <AgentArtifactsList
      key={`${serverId}:${agentId}:${workspaceRoot}`}
      serverId={serverId}
      agentId={agentId}
      buckets={buckets}
      onOpenWorkspaceFile={onOpenWorkspaceFile}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3], padding: theme.spacing[4] },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  section: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  gallery: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  tile: { width: TILE_SIZE, alignItems: "flex-start", gap: theme.spacing[1] },
  tilePreview: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
    backgroundColor: theme.colors.surface2,
  },
  tileImage: { width: "100%", height: "100%" },
  tileLabel: {
    width: TILE_SIZE,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
