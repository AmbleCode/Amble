import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Files from "lucide-react-native/icons/files";
import Trash2 from "lucide-react-native/icons/trash";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { AttachmentThumbnail } from "@/components/attachment-pill";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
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
import { artifactDetails } from "./row-details";
import {
  ARTIFACT_SORT_LABELS,
  ARTIFACT_SORTS,
  arrangeArtifacts,
  clampArtifactName,
  useArtifactSort,
  type ArtifactSort,
} from "./sort";
import { collectLinkedArtifacts } from "./sources";
import { classifyUploadPreview } from "./upload-preview";
import { useHostArtifacts } from "./use-host-artifacts";
import { useUploadPreview } from "./use-upload-preview";
import { AgentArtifactUploadSheet, type UploadArtifact } from "./upload-viewer";

type ScreenshotItem = Extract<AgentArtifactItem, { kind: "screenshot" }>;

const THUMBNAIL_SIZE = 40;
// Two lines of a tile at its narrowest, ellipsis and extension included.
const NAME_LENGTH = 28;
const DELETE_ICON_SIZE = 16;
const ICON_SIZE = 24;
const EMPTY_ICON_SIZE = 32;

const ThemedFiles = withUnistyles(Files);
const ThemedTrash = withUnistyles(Trash2);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

interface ArtifactTileProps {
  item: AgentArtifactItem;
  onPress: () => void;
  onDelete?: (item: AgentArtifactItem) => void;
  children: ReactNode;
}

/** One grid tile: preview, then the file name over its type and time. */
function ArtifactTile({ item, onPress, onDelete, children }: ArtifactTileProps) {
  const compact = useIsCompactFormFactor();
  const details = artifactDetails(item);
  const handleDelete = useCallback(() => onDelete?.(item), [item, onDelete]);
  return (
    <View style={compact ? styles.cellCompact : styles.cell}>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={`Open ${AGENT_ARTIFACT_KIND_LABELS[item.kind]} ${item.label}`}
            onPress={onPress}
            style={styles.tile}
            highlightStyle={styles.pressed}
            testID={`agent-artifact-${item.kind}-${item.id}`}
          >
            <View style={styles.thumbnail}>{children}</View>
            <Text style={styles.name} numberOfLines={2}>
              {clampArtifactName(item.label, NAME_LENGTH)}
            </Text>
            {details ? (
              <Text style={styles.meta} numberOfLines={1}>
                {details}
              </Text>
            ) : null}
          </PressHighlight>
        </TooltipTrigger>
        <TooltipContent>
          <Text style={styles.tooltipText}>{item.label}</Text>
        </TooltipContent>
      </Tooltip>
      {onDelete ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={`Delete ${item.label} from artifacts`}
          onPress={handleDelete}
          style={styles.action}
          highlightStyle={styles.pressed}
          testID={`agent-artifact-delete-${item.id}`}
        >
          <ThemedTrash size={DELETE_ICON_SIZE} uniProps={mutedColor} />
        </PressHighlight>
      ) : null}
    </View>
  );
}

/**
 * Screenshot row: the captured image beside its name. Tapping it opens the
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
    <ArtifactTile item={item} onPress={handlePress}>
      {preview}
    </ArtifactTile>
  );
}

/**
 * One shared or generated file. Images resolve through the host download-token path and
 * render as thumbnails; every other type shows the file-type placeholder icon. Tapping the
 * row opens the upload viewer, which asks the host for a bounded download token.
 */
function UploadTile({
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
    <ArtifactTile item={item} onPress={handlePress} onDelete={onDelete}>
      {uri && !imageFailed ? (
        <Image source={imageSource} style={styles.thumbnailImage} onError={handleImageError} />
      ) : (
        <View testID={`agent-artifact-placeholder-${item.id}`}>
          <MaterialFileIcon fileName={item.label} size={ICON_SIZE} />
        </View>
      )}
    </ArtifactTile>
  );
}

function SortOption({
  value,
  selected,
  onSelect,
}: {
  value: ArtifactSort;
  selected: boolean;
  onSelect: (value: ArtifactSort) => void;
}) {
  const handleSelect = useCallback(() => onSelect(value), [onSelect, value]);
  return (
    <DropdownMenuItem
      selected={selected}
      onSelect={handleSelect}
      testID={`agent-artifacts-sort-${value}`}
    >
      {ARTIFACT_SORT_LABELS[value]}
    </DropdownMenuItem>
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
  const [query, setQuery] = useState("");
  const [sort, setSort] = useArtifactSort();
  const shown = useMemo(() => arrangeArtifacts(buckets, query, sort), [buckets, query, sort]);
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
      ) : (
        <View style={styles.toolbar}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Search artifacts"
            clearAccessibilityLabel="Clear search"
            size="md"
            style={styles.search}
            testID="agent-artifacts-search"
          />
          <DropdownMenu>
            <DropdownTrigger
              size="md"
              accessibilityLabel="Sort artifacts"
              testID="agent-artifacts-sort"
            >
              {ARTIFACT_SORT_LABELS[sort]}
            </DropdownTrigger>
            <DropdownMenuContent side="bottom" align="end" width={180}>
              {ARTIFACT_SORTS.map((value) => (
                <SortOption
                  key={value}
                  value={value}
                  selected={value === sort}
                  onSelect={setSort}
                />
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </View>
      )}
      {buckets.length > 0 && shown.length === 0 ? (
        <Text style={styles.noMatch}>No artifacts match your search.</Text>
      ) : null}
      {shown.map((bucket) => (
        <View key={bucket.kind} testID={`agent-artifacts-${bucket.kind}`}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{AGENT_ARTIFACT_KIND_LABELS[bucket.kind]}</Text>
            <Text style={styles.meta}>{String(bucket.items.length)}</Text>
          </View>
          <View style={styles.grid}>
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
  toolbar: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  search: { maxWidth: "100%" },
  noMatch: {
    textAlign: "center",
    paddingVertical: theme.spacing[8],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  // Cells carry half the gap each; the grid gives the outer half back.
  grid: { flexDirection: "row", flexWrap: "wrap", margin: -theme.spacing[1] },
  cell: { width: "25%", padding: theme.spacing[1] },
  cellCompact: { width: "50%", padding: theme.spacing[1] },
  tile: {
    flexGrow: 1,
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  pressed: { backgroundColor: theme.colors.interactionHighlight },
  // A full touch target over the tile's top-right corner.
  action: {
    position: "absolute",
    top: theme.spacing[1],
    right: theme.spacing[1],
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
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
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
