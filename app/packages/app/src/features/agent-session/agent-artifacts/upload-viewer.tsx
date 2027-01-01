import { useHostMayHaveFeature } from "@/features/host-presence/update-notices";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import Download from "lucide-react-native/icons/download";
import { AdaptiveModalSheet, SheetHeaderIconButton } from "@/components/adaptive-modal-sheet";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { ZoomableImage } from "@/components/zoomable-viewport/image";
import { getFileTypeLabel } from "@/attachments/file-types";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useHosts, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useKeepFile } from "@/features/agent-session/artifacts/keep";
import { useDownloadStore } from "@/stores/download-store";
import { useSessionStore } from "@/stores/session-store";
import {
  openDesktopTarget,
  useDesktopOpenTargets,
  type DesktopOpenTarget,
} from "@/workspace/desktop-open-targets";
import { resolveWorkspaceFilePaths } from "@/workspace/file-open";
import { requestArtifactDownloadToken, type DownloadableArtifact } from "./download";
import { isWorkspaceArtifact } from "./projection";
import { UploadAudioPlayer } from "./upload-audio-player";
import {
  classifyUploadPreview,
  formatByteSize,
  uploadPreviewNeedsExternalApp,
  type UploadPreviewKind,
} from "./upload-preview";
import { UploadVideo } from "./upload-video";
import { useUploadPreview, type UploadPreviewState } from "./use-upload-preview";
import {
  LocalVideoViewer,
  useLocalVideoSource,
} from "@/features/file-previews/local-video-preview";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { HostProfile } from "@/types/host-connection";
import { SpreadsheetPreview } from "@/features/file-previews/spreadsheet-preview";
import { spreadsheetPreviewName } from "@/features/file-previews/spreadsheet-preview/formats/index";
import { FilePdfPreview } from "@/file-pane/pdf-preview";
import { FileReaderPreview } from "@/features/file-previews/file-readers";
import { OpenArtifactInTabButton } from "./open-in-tab-button";
import { HostIdlePreview } from "@/features/preview-lifecycle/preview-idle";

export type UploadArtifact = DownloadableArtifact;

/** The desktop target that hands a file to the operating system's default application. */
const SYSTEM_DEFAULT_TARGET_ID = "system-default";

/**
 * Hands a file this app cannot render to the host's default application. The desktop
 * bridge only exists in the Electron wrapper and only reaches a local daemon, so this
 * stays absent everywhere else rather than offering a button that cannot work.
 */
export function OpenOnHostAction({
  serverId,
  artifact,
  kind,
}: {
  serverId: string;
  artifact: UploadArtifact;
  kind: UploadPreviewKind;
}) {
  const isLocalDaemon = useIsLocalDaemon(serverId);
  const { targets, isAvailable } = useDesktopOpenTargets({ isLocalExecution: isLocalDaemon });
  const systemDefault: DesktopOpenTarget | undefined = useMemo(
    () => targets.find((target) => target.id === SYSTEM_DEFAULT_TARGET_ID),
    [targets],
  );
  // Only a workspace artifact has a local path the host can open; the uploads root is
  // not one of the editor bridge's workspaces.
  const openTarget = useMemo(() => {
    if (!isWorkspaceArtifact(artifact)) return null;
    const absolutePath = resolveWorkspaceFilePaths({
      path: artifact.path,
      workspaceRoot: artifact.cwd,
    })?.absolutePath;
    if (!absolutePath) return null;
    return {
      editorId: SYSTEM_DEFAULT_TARGET_ID,
      workspacePath: artifact.cwd,
      filePath: absolutePath,
    };
  }, [artifact]);
  const [error, setError] = useState<string | null>(null);
  const handlePress = useCallback(() => {
    if (!openTarget) return;
    setError(null);
    void openDesktopTarget(openTarget).catch(() => {
      // The editor bridge can include an absolute host path in its failure text.
      setError("Could not open this file on this computer.");
    });
  }, [openTarget]);
  if (
    !isAvailable ||
    !systemDefault ||
    !openTarget ||
    (!uploadPreviewNeedsExternalApp(kind) &&
      kind !== "spreadsheet" &&
      kind !== "pdf" &&
      kind !== "document")
  ) {
    return null;
  }
  return (
    <View style={styles.actionGroup}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${artifact.label} on this computer`}
        onPress={handlePress}
        style={styles.action}
        testID="agent-artifact-upload-open-on-host"
      >
        <Text style={styles.actionLabel}>Open on this computer</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function ArtifactVideoPreview({
  client,
  daemonProfile,
  artifact,
}: {
  client: DaemonClient | null;
  daemonProfile: HostProfile | undefined;
  artifact: DownloadableArtifact;
}) {
  const source = useLocalVideoSource({
    client,
    daemonProfile,
    cwd: isWorkspaceArtifact(artifact) ? artifact.cwd : null,
    path: artifact.path,
    uploadPath: isWorkspaceArtifact(artifact) ? undefined : artifact.path,
    enabled: true,
  });
  if (source.status === "blocked")
    return (
      <Text style={styles.note}>
        Video playback is available on this computer or over LAN. Download this video to play it
        over a remote connection.
      </Text>
    );
  if (source.status === "error") return <Text style={styles.error}>{source.message}</Text>;
  if (source.status !== "ready") return <ActivityIndicator />;
  return (
    <View style={styles.image}>
      <LocalVideoViewer uri={source.uri} label={artifact.label} />
    </View>
  );
}

function UploadImagePreview({
  uri,
  label,
  fullTab,
}: {
  uri: string;
  label: string;
  fullTab: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const handleError = useCallback(() => setFailed(true), []);
  if (failed) {
    return (
      <Text style={styles.error} testID="agent-artifact-upload-image-error">
        Could not display this image. Download it to open it.
      </Text>
    );
  }
  return (
    // ZoomableImage flexes to fill its parent. Give it a measured area inside this
    // content-sized sheet; applying height to the flexible viewport itself collapses it.
    <View style={fullTab ? styles.previewArea : styles.image}>
      <ZoomableImage
        uri={uri}
        accessibilityLabel={label}
        onError={handleError}
        testID="agent-artifact-upload-image"
      />
    </View>
  );
}

function UploadPreview({
  kind,
  label,
  supported,
  connected,
  state,
  fullTab,
  onDownload,
  mimeType,
  enabled,
}: {
  kind: UploadPreviewKind;
  label: string;
  supported: boolean;
  connected: boolean;
  state: UploadPreviewState;
  fullTab: boolean;
  onDownload: () => void;
  mimeType: string;
  enabled: boolean;
}) {
  const { t } = useTranslation();
  if (!supported) {
    return (
      <Text style={styles.note}>
        This host cannot open uploaded files yet. Update the host to preview them.
      </Text>
    );
  }
  if (kind === "binary") {
    return <Text style={styles.note}>No preview for this file type. Download it to open it.</Text>;
  }
  if (!connected) {
    return <Text style={styles.note}>Connect to the host to preview this file.</Text>;
  }
  if (state.status === "idle" || state.status === "loading") {
    return (
      <ActivityIndicator
        accessibilityLabel="Loading artifact preview"
        testID="agent-artifact-upload-loading"
      />
    );
  }
  if (state.status === "unavailable") {
    return (
      <Text style={styles.note} testID="agent-artifact-upload-unavailable">
        {t("artifactsLibrary.unavailable")}
      </Text>
    );
  }
  if (state.status === "error") {
    return <Text style={styles.error}>{state.message}</Text>;
  }
  if (state.status !== "ready") {
    return null;
  }
  if (state.source.kind === "document") {
    return (
      <FileReaderPreview
        bytes={state.source.bytes}
        fileName={label}
        mimeType={mimeType}
        enabled={enabled}
      />
    );
  }
  if (state.source.kind === "spreadsheet") {
    return (
      <View style={styles.previewArea}>
        <SpreadsheetPreview
          bytes={state.source.bytes}
          filename={label}
          decoderFilename={spreadsheetPreviewName(label, mimeType)}
        />
      </View>
    );
  }
  if (state.source.kind === "pdf") {
    return (
      <FilePdfPreview
        bytes={state.source.bytes}
        size={state.source.bytes.byteLength}
        onDownload={onDownload}
      />
    );
  }
  if (state.source.kind === "text") {
    // Markdown renders as the document the agent wrote; everything else stays source,
    // because a code or data file is read literally.
    if (kind === "markdown") {
      return (
        <ScrollView
          style={fullTab ? styles.previewArea : undefined}
          testID="agent-artifact-upload-markdown"
        >
          <MarkdownRenderer text={state.source.text} remoteImages="block" />
        </ScrollView>
      );
    }
    return (
      <ScrollView style={fullTab ? styles.previewArea : undefined}>
        <Text selectable style={styles.text} testID="agent-artifact-upload-text">
          {state.source.text}
        </Text>
      </ScrollView>
    );
  }
  if (kind === "image") {
    return (
      <UploadImagePreview
        key={state.source.uri}
        uri={state.source.uri}
        label={label}
        fullTab={fullTab}
      />
    );
  }
  if (kind === "audio") {
    return <UploadAudioPlayer uri={state.source.uri} />;
  }
  if (kind === "video") {
    return <UploadVideo uri={state.source.uri} label={label} />;
  }
  return null;
}

export interface AgentArtifactUploadSheetProps {
  serverId: string;
  artifact: UploadArtifact;
  onClose: () => void;
  onOpenInTab?: () => void;
}

interface ArtifactUploadView {
  serverId: string;
  artifact: UploadArtifact;
  client: DaemonClient | null;
  daemonProfile: HostProfile | undefined;
  supported: boolean;
  connected: boolean;
  kind: UploadPreviewKind;
  label: string;
  mimeType: string;
  enabled: boolean;
  showMetadata: boolean;
  video: boolean;
  flexiblePreview: boolean;
  preview: UploadPreviewState;
  meta: string;
  handleDownload: () => void;
  downloadDisabled: boolean;
  /** The artifact record says no original or copy can be opened, or the preview found it gone. */
  unavailable: boolean;
  /** The document viewer saves the original bytes itself, so no generic download is offered. */
  viewerOwnsDownload: boolean;
}

/**
 * Resolves the host connection, preview state and generic download action once so a sheet
 * header and its body, or a standalone tab, share the same authorization and disabled state.
 */
function useArtifactUploadView({
  serverId,
  artifact,
  enabled,
  showMetadata,
}: {
  serverId: string;
  artifact: UploadArtifact;
  enabled: boolean;
  showMetadata: boolean;
}): ArtifactUploadView {
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const connected = useHostRuntimeIsConnected(serverId);
  const uploadsSupported = useHostMayHaveFeature(serverId, "uploadDownload");
  const supported = isWorkspaceArtifact(artifact) || uploadsSupported;
  const hosts = useHosts();
  const daemonProfile = useMemo(
    () => hosts.find((host) => host.serverId === serverId),
    [hosts, serverId],
  );
  const startDownload = useDownloadStore((state) => state.startDownload);
  const kind = classifyUploadPreview(artifact.mimeType, artifact.label);
  const video = kind === "video";
  const flexiblePreview = !showMetadata || ["spreadsheet", "pdf", "document"].includes(kind);
  const preview = useUploadPreview({
    serverId,
    artifact,
    enabled: enabled && supported && !video && artifact.unavailable !== true,
    cache: showMetadata,
  });
  const meta = useMemo(
    () =>
      [getFileTypeLabel(artifact.label) ?? artifact.mimeType, formatByteSize(artifact.byteSize)]
        .filter((part): part is string => Boolean(part))
        .join(" · "),
    [artifact.byteSize, artifact.label, artifact.mimeType],
  );
  const handleDownload = useCallback(() => {
    if (!client || !supported) return;
    void startDownload({
      serverId,
      scopeId: isWorkspaceArtifact(artifact) ? artifact.cwd : serverId,
      fileName: artifact.label,
      path: artifact.path,
      daemonProfile,
      downloadClient: client,
      getConnectionRoute: () => client.getConnectionRoute(),
      requestFileDownloadToken: async () => {
        const payload = await requestArtifactDownloadToken(client, artifact);
        return {
          token: payload.token,
          fileName: payload.fileName,
          mimeType: payload.mimeType,
          error: payload.error,
        };
      },
    });
  }, [artifact, client, daemonProfile, serverId, startDownload, supported]);
  const viewerOwnsDownload =
    preview.status === "ready" && ["spreadsheet", "pdf"].includes(preview.source.kind);
  const unavailable = artifact.unavailable === true || preview.status === "unavailable";
  return {
    serverId,
    artifact,
    client,
    daemonProfile,
    supported,
    connected,
    kind,
    label: artifact.label,
    mimeType: artifact.mimeType,
    enabled,
    showMetadata,
    video,
    flexiblePreview,
    preview,
    meta,
    handleDownload,
    downloadDisabled: !connected || !client || !supported || unavailable,
    unavailable,
    viewerOwnsDownload,
  };
}

/**
 * Opens one shared or generated file in the existing sheet. The host issues a single-use download
 * token; bytes are fetched only for kinds this surface can present. The header's download action
 * reuses the shared download store, so it stays reachable without scrolling the preview.
 */
export function AgentArtifactUploadSheet({
  serverId,
  artifact,
  onClose,
  onOpenInTab,
}: AgentArtifactUploadSheetProps) {
  const kind = classifyUploadPreview(artifact.mimeType, artifact.label);
  const document = kind === "spreadsheet" || kind === "pdf" || kind === "document";
  const view = useArtifactUploadView({
    serverId,
    artifact,
    enabled: true,
    showMetadata: true,
  });
  const header = useMemo(() => {
    const download =
      view.viewerOwnsDownload || view.unavailable ? null : (
        <SheetHeaderIconButton
          icon={Download}
          label={`Download ${artifact.label}`}
          onPress={view.handleDownload}
          disabled={view.downloadDisabled}
          testID="agent-artifact-upload-download"
        />
      );
    return {
      title: artifact.label,
      actions:
        download || (onOpenInTab && !view.unavailable) ? (
          <>
            {download}
            {onOpenInTab && !view.unavailable ? (
              <OpenArtifactInTabButton onPress={onOpenInTab} />
            ) : null}
          </>
        ) : undefined,
    };
  }, [
    artifact.label,
    onOpenInTab,
    view.downloadDisabled,
    view.handleDownload,
    view.unavailable,
    view.viewerOwnsDownload,
  ]);
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={document ? 1100 : 720}
      desktopHeight={document ? "85%" : undefined}
      snapPoints={document ? documentSnapPoints : undefined}
      scrollable={!document}
      contentStyle={document ? styles.documentContent : undefined}
      testID="agent-artifact-upload-sheet"
    >
      <HostIdlePreview
        serverId={serverId}
        identity={JSON.stringify([serverId, artifact])}
        onIdle={onClose}
      >
        <AgentArtifactUploadBody view={view} inlineDownload={false} />
      </HostIdlePreview>
    </AdaptiveModalSheet>
  );
}

/** Shared authorized preview and actions, composed into a sheet or a workspace tab. */
export function AgentArtifactUploadContent({
  serverId,
  artifact,
  enabled = true,
  showMetadata = true,
}: {
  serverId: string;
  artifact: UploadArtifact;
  enabled?: boolean;
  showMetadata?: boolean;
}) {
  const view = useArtifactUploadView({ serverId, artifact, enabled, showMetadata });
  return <AgentArtifactUploadBody view={view} inlineDownload />;
}

function AgentArtifactUploadBody({
  view,
  inlineDownload,
}: {
  view: ArtifactUploadView;
  /** A full tab has no sheet header, so the generic download stays in the body. */
  inlineDownload: boolean;
}) {
  const { t } = useTranslation();
  const {
    serverId,
    artifact,
    client,
    daemonProfile,
    supported,
    connected,
    kind,
    label,
    mimeType,
    enabled,
    showMetadata,
    video,
    flexiblePreview,
    preview,
    meta,
    handleDownload,
    downloadDisabled,
    unavailable,
    viewerOwnsDownload,
  } = view;
  let previewContent = (
    <UploadPreview
      kind={kind}
      label={label}
      supported={supported}
      connected={connected && Boolean(client)}
      state={preview}
      fullTab={!showMetadata}
      onDownload={handleDownload}
      mimeType={mimeType}
      enabled={enabled}
    />
  );
  if (unavailable) {
    previewContent = (
      <Text style={styles.note} testID="agent-artifact-upload-unavailable">
        {t("artifactsLibrary.unavailable")}
      </Text>
    );
  } else if (["audio", "video"].includes(kind) && !enabled) previewContent = <View />;
  else if (video && supported) {
    previewContent = (
      <ArtifactVideoPreview client={client} daemonProfile={daemonProfile} artifact={artifact} />
    );
  }
  return (
    <View
      style={[styles.body, flexiblePreview && styles.fullBody]}
      testID="agent-artifact-upload-viewer"
    >
      {showMetadata ? <Text style={styles.meta}>{meta}</Text> : null}
      {!unavailable && !isWorkspaceArtifact(artifact) ? (
        <KeepUploadAction serverId={serverId} artifact={artifact} />
      ) : null}
      <View style={flexiblePreview ? styles.previewArea : undefined}>{previewContent}</View>
      {!unavailable ? (
        <OpenOnHostAction serverId={serverId} artifact={artifact} kind={kind} />
      ) : null}
      {inlineDownload && !viewerOwnsDownload && !unavailable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Download ${artifact.label}`}
          onPress={handleDownload}
          disabled={downloadDisabled}
          style={styles.download}
          testID="agent-artifact-upload-download"
        >
          <Text style={styles.downloadLabel}>Download</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A sent attachment can be kept with a note; a kept copy is already there. */
function KeepUploadAction({ serverId, artifact }: { serverId: string; artifact: UploadArtifact }) {
  const { t } = useTranslation();
  const load = useCallback(async () => ({ uploadPath: artifact.path }), [artifact.path]);
  const keep = useKeepFile({
    serverId,
    identity: artifact.path,
    fileName: artifact.label,
    mimeType: artifact.mimeType,
    load,
  });
  if (!keep.supported || /[\\/]uploads[\\/]kept[\\/]/.test(artifact.path)) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={keep.open}
        style={styles.action}
        testID="agent-artifact-upload-keep"
      >
        <Text style={styles.actionLabel}>{t("Keep a copy")}</Text>
      </Pressable>
      {keep.panel}
    </>
  );
}

const documentSnapPoints = ["90%"];

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3], padding: theme.spacing[4] },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.palette.red[500], fontSize: theme.fontSize.sm },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: "monospace",
  },
  image: { height: 320, width: "100%", flexShrink: 0 },
  previewArea: { flex: 1, minHeight: 0, width: "100%" },
  documentContent: { flex: 1, minHeight: 0 },
  fullBody: {
    flex: 1,
    minHeight: 0,
    padding: 0,
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface0,
  },
  actionGroup: { gap: theme.spacing[2] },
  action: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  actionLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  download: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  downloadLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
}));
