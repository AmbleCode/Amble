import { useCallback, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { useAttachmentPreviewUrl } from "@/attachments/use-attachment-preview-url";
import { FilePdfPreview } from "@/file-pane/pdf-preview";
import { SpreadsheetThumbnail } from "@/features/file-previews/spreadsheet-preview";
import { useSessionStore } from "@/stores/session-store";
import { isWorkspaceArtifact, type AgentArtifactItem } from "./projection";
import { classifyUploadPreview } from "./upload-preview";
import { useUploadPreview } from "./use-upload-preview";
import { useVideoThumbnail } from "./use-video-thumbnail";

export function ArtifactThumbnailFallback({
  label,
  loading = false,
}: {
  label: string;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.fallback}>
      <MaterialFileIcon fileName={label} size={40} />
      <Text style={styles.note}>
        {t(loading ? "artifactsLibrary.thumbnailLoading" : "artifactsLibrary.thumbnailUnavailable")}
      </Text>
    </View>
  );
}

function ThumbnailImage({ uri, label }: { uri: string; label: string }) {
  const source = useMemo(() => ({ uri }), [uri]);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  if (failed) return <ArtifactThumbnailFallback label={label} />;
  return (
    <Image
      source={source}
      style={styles.image}
      resizeMode="contain"
      onError={fail}
      testID="artifact-image-thumbnail"
    />
  );
}

function ScreenshotThumbnail({
  artifact,
}: {
  artifact: Extract<AgentArtifactItem, { kind: "screenshot" }>;
}) {
  const localPreview = useAttachmentPreviewUrl(artifact.metadata ?? null);
  const localUri = localPreview.status === "ready" ? localPreview.url : null;
  const uri = artifact.dataUri ?? localUri;
  return uri ? (
    <ThumbnailImage key={uri} uri={uri} label={artifact.label} />
  ) : (
    <ArtifactThumbnailFallback label={artifact.label} />
  );
}

function FileThumbnail({
  serverId,
  artifact,
}: {
  serverId: string;
  artifact: Exclude<AgentArtifactItem, { kind: "screenshot" }>;
}) {
  const uploadsSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.uploadDownload === true,
  );
  const kind = classifyUploadPreview(artifact.mimeType, artifact.label);
  const supported =
    ["image", "text", "markdown", "spreadsheet", "pdf"].includes(kind) &&
    (isWorkspaceArtifact(artifact) || uploadsSupported);
  const preview = useUploadPreview({
    serverId,
    artifact,
    enabled: supported,
    cache: false,
    maxBytesLimit: kind === "image" ? 8 * 1024 * 1024 : 2 * 1024 * 1024,
  });
  if (preview.status !== "ready")
    return (
      <ArtifactThumbnailFallback
        label={artifact.label}
        loading={supported && ["idle", "loading"].includes(preview.status)}
      />
    );
  const source = preview.source;
  if (source.kind === "uri")
    return <ThumbnailImage key={source.uri} uri={source.uri} label={artifact.label} />;
  if (source.kind === "pdf")
    return <FilePdfPreview bytes={source.bytes} size={source.bytes.byteLength} thumbnail />;
  if (source.kind === "spreadsheet")
    return <SpreadsheetThumbnail bytes={source.bytes} filename={artifact.label} />;
  if (source.kind !== "text") return <ArtifactThumbnailFallback label={artifact.label} />;
  return (
    <View style={styles.document} testID="artifact-text-thumbnail">
      <Text style={styles.documentText} numberOfLines={11}>
        {source.text.slice(0, 1200)}
      </Text>
    </View>
  );
}

function VideoThumbnail({
  serverId,
  artifact,
}: {
  serverId: string;
  artifact: Exclude<AgentArtifactItem, { kind: "screenshot" }>;
}) {
  const preview = useVideoThumbnail(serverId, artifact);
  return preview.uri ? (
    <ThumbnailImage key={preview.uri} uri={preview.uri} label={artifact.label} />
  ) : (
    <ArtifactThumbnailFallback label={artifact.label} loading={preview.loading} />
  );
}

/** Mount only for visible cards; every file read uses its original token authority. */
export function AgentArtifactThumbnail({
  serverId,
  artifact,
}: {
  serverId: string;
  artifact: AgentArtifactItem;
}) {
  let thumbnail;
  if (artifact.kind === "screenshot") {
    thumbnail = <ScreenshotThumbnail artifact={artifact} />;
  } else if (classifyUploadPreview(artifact.mimeType, artifact.label) === "video") {
    thumbnail = (
      <VideoThumbnail
        key={`${serverId}:${artifact.kind}:${artifact.path}`}
        serverId={serverId}
        artifact={artifact}
      />
    );
  } else {
    thumbnail = <FileThumbnail serverId={serverId} artifact={artifact} />;
  }
  return (
    <View
      style={styles.container}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {thumbnail}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    width: "100%",
    height: 180,
    overflow: "hidden",
    backgroundColor: theme.colors.surface1,
  },
  image: { width: "100%", height: "100%" },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, textAlign: "center" },
  document: {
    flex: 1,
    width: "100%",
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface0,
  },
  documentText: { fontSize: theme.fontSize.sm, color: theme.colors.foreground, lineHeight: 18 },
}));
