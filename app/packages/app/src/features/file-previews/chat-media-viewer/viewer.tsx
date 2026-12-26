import { useCallback, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Modal, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import X from "lucide-react-native/icons/x";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import { useAssistantImage } from "@/assistant-image/use-assistant-image";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import {
  LocalVideoViewer,
  useLocalVideoSource,
} from "@/features/file-previews/local-video-preview";
import {
  AgentArtifactUploadSheet,
  type UploadArtifact,
} from "@/features/agent-session/agent-artifacts";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { HostProfile } from "@/types/host-connection";
import { useChatMediaViewerStore, type ChatMediaViewerRequest } from "./store";

/**
 * The single mount point for chat media opened from a link. A file link stores its
 * request here, the host resolves it through the same assistant-image and
 * workspace-video gateways the inline chat surfaces use, and the overlay closes
 * back to the conversation.
 */
export function ChatMediaViewerHost() {
  const request = useChatMediaViewerStore((state) => state.request);
  const close = useChatMediaViewerStore((state) => state.close);
  if (!request) {
    return null;
  }
  return (
    <ChatMediaViewer
      key={`${request.serverId}:${request.path}:${request.kind}`}
      request={request}
      onClose={close}
    />
  );
}

function ChatMediaViewer({
  request,
  onClose,
}: {
  request: ChatMediaViewerRequest;
  onClose: () => void;
}) {
  const client = useSessionStore((state) => state.sessions[request.serverId]?.client ?? null);
  const hosts = useHosts();
  const daemonProfile = useMemo(
    () => hosts.find((host) => host.serverId === request.serverId),
    [hosts, request.serverId],
  );

  if (request.kind === "image") {
    return <ChatImageViewer request={request} client={client} onClose={onClose} />;
  }
  if (request.kind === "audio") {
    // The shared artifact sheet already owns bounded audio reads, the player and
    // route-aware recovery, so a chat-linked recording keeps those owners.
    return (
      <AgentArtifactUploadSheet
        serverId={request.serverId}
        artifact={chatAudioArtifact(request)}
        onClose={onClose}
      />
    );
  }
  return (
    <ChatVideoViewer
      request={request}
      client={client}
      daemonProfile={daemonProfile}
      onClose={onClose}
    />
  );
}

function chatAudioArtifact(request: ChatMediaViewerRequest): UploadArtifact {
  // Match the read target the preview hook will use, including foreign absolute
  // paths, so token scoping and the actual read agree on the file.
  const target = resolveFilePreviewReadTarget({
    path: request.path,
    workspaceRoot: request.workspaceRoot,
  });
  return {
    kind: "generated",
    id: `chat-media:${request.path}`,
    cwd: target?.cwd ?? request.workspaceRoot,
    path: target?.path ?? request.path,
    label: request.label,
    mimeType: "",
    tier: "deliverable",
  };
}

function ChatImageViewer({
  request,
  client,
  onClose,
}: {
  request: ChatMediaViewerRequest;
  client: DaemonClient | null;
  onClose: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  const { t } = useTranslation();
  const occurrenceKey = useMemo(
    () => `chat-media:${request.serverId}:${request.path}:${attempt}`,
    [attempt, request.path, request.serverId],
  );
  const image = useAssistantImage({
    source: request.path,
    occurrenceKey,
    client,
    workspaceRoot: request.workspaceRoot,
    serverId: request.serverId,
  });
  const lightboxSource = useMemo(() => {
    if (image.status !== "loaded") {
      return null;
    }
    return {
      type: "uri" as const,
      uri: image.binding.uri,
      contentSize: { width: image.aspectRatio, height: 1 },
    };
  }, [image]);
  const binding = image.status === "failed" ? null : image.binding;
  const imageSource = useMemo(() => (binding ? { uri: binding.uri } : null), [binding]);

  const placeholder = useMemo(
    () => (
      <View pointerEvents="box-none" style={styles.root}>
        <MediaStatePanel
          label={request.label}
          message={
            image.status === "failed"
              ? image.message
              : t("message.attachments.imagePreviewUnavailable")
          }
          loading={image.status === "loading"}
          onClose={onClose}
          onRetry={retry}
        >
          {binding && imageSource ? (
            <Image
              ref={binding.onRef}
              source={imageSource}
              onLoad={binding.onLoad}
              onError={binding.onError}
              style={styles.imageProbe}
              testID="chat-media-image-probe"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            />
          ) : null}
        </MediaStatePanel>
      </View>
    ),
    [binding, image, imageSource, onClose, request.label, retry, t],
  );
  return <AttachmentLightbox source={lightboxSource} placeholder={placeholder} onClose={onClose} />;
}

function ChatVideoViewer({
  request,
  client,
  daemonProfile,
  onClose,
}: {
  request: ChatMediaViewerRequest;
  client: DaemonClient | null;
  daemonProfile: HostProfile | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const readTarget = useMemo(
    () =>
      resolveFilePreviewReadTarget({
        path: request.path,
        workspaceRoot: request.workspaceRoot,
      }),
    [request.path, request.workspaceRoot],
  );
  const source = useLocalVideoSource({
    client,
    daemonProfile,
    cwd: readTarget?.cwd ?? null,
    path: readTarget?.path ?? null,
    enabled: true,
  });

  if (source.status === "blocked") {
    return (
      <MediaStateModal
        label={request.label}
        message={t("panels.file.videoLocalOnly")}
        onClose={onClose}
      />
    );
  }
  if (source.status === "error") {
    return <MediaStateModal label={request.label} message={source.message} onClose={onClose} />;
  }

  return (
    <MediaStateModal
      label={request.label}
      loading={source.status !== "ready"}
      fillContent
      onClose={onClose}
    >
      {source.status === "ready" ? (
        <LocalVideoViewer
          uri={source.uri}
          label={t("panels.file.videoPlayerLabel", { filename: request.label })}
        />
      ) : null}
    </MediaStateModal>
  );
}

interface MediaStateProps {
  label: string;
  message?: string;
  loading?: boolean;
  fillContent?: boolean;
  children?: ReactNode;
  onClose: () => void;
  onRetry?: () => void;
}

function MediaStateModal(props: MediaStateProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const safeArea = useMemo(
    () => ({ paddingTop: insets.top, paddingBottom: insets.bottom }),
    [insets.top, insets.bottom],
  );
  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      visible
      onRequestClose={props.onClose}
    >
      <View style={[styles.root, safeArea]}>
        <Pressable
          testID="chat-media-backdrop"
          accessibilityRole="button"
          accessibilityLabel={t("common.actions.dismiss")}
          onPress={props.onClose}
          style={styles.backdrop}
        />
        <MediaStatePanel {...props} />
      </View>
    </Modal>
  );
}

function MediaStatePanel({
  label,
  message,
  loading = false,
  fillContent = false,
  children,
  onClose,
  onRetry,
}: MediaStateProps) {
  const { t } = useTranslation();
  return (
    <View style={[styles.sheet, fillContent && styles.videoSheet]}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {label}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.actions.close")}
          onPress={onClose}
          style={styles.close}
          testID="chat-media-close"
        >
          <X size={18} color={styles.closeIcon.color} />
        </Pressable>
      </View>
      <View style={[styles.content, fillContent && styles.videoContent]}>
        {children ?? null}
        {loading ? <ActivityIndicator testID="chat-media-loading" /> : null}
        {!loading && message ? (
          <Text style={styles.message} testID="chat-media-message">
            {message}
          </Text>
        ) : null}
        {!loading && message && onRetry ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={styles.retry}
            testID="chat-media-retry"
          >
            <Text style={styles.retryText}>{t("common.actions.retry")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.9)",
  },
  sheet: {
    width: "100%",
    maxWidth: 960,
    maxHeight: "90%",
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  // Reserve a viewport before media metadata loads; intrinsic video height must
  // never size the dialog beyond the screen and hide the playback controls.
  videoSheet: {
    height: "90%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  title: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  close: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  closeIcon: {
    color: theme.colors.foregroundMuted,
  },
  content: {
    minHeight: 200,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
  },
  videoContent: {
    flex: 1,
    minHeight: 0,
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  imageProbe: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0,
  },
  retry: {
    minHeight: 44,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  retryText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
}));
