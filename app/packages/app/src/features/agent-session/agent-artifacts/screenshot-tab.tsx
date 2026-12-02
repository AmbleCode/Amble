import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useAttachmentPreviewUrl } from "@/attachments/use-attachment-preview-url";
import { ZoomableImage } from "@/components/zoomable-viewport/image";
import { useSessionStore } from "@/stores/session-store";
import { collectLinkedArtifacts } from "./sources";

/** Persist only an identity; canonical history and the local attachment store own the image. */
export function ScreenshotArtifactFilePane({
  serverId,
  agentId,
  artifactId,
}: {
  serverId: string;
  agentId: string;
  artifactId: string;
}) {
  const tail = useSessionStore((state) => state.sessions[serverId]?.agentStreamTail.get(agentId));
  const head = useSessionStore((state) => state.sessions[serverId]?.agentStreamHead.get(agentId));
  const screenshot = useMemo(
    () =>
      collectLinkedArtifacts([...(tail ?? []), ...(head ?? [])]).screenshots?.find(
        (item) => item.id === artifactId,
      ),
    [tail, head, artifactId],
  );
  const attachmentPreview = useAttachmentPreviewUrl(screenshot?.metadata);
  const attachmentUrl = attachmentPreview.status === "ready" ? attachmentPreview.url : null;
  const uri = screenshot?.dataUri ?? attachmentUrl;
  return uri ? (
    <ScreenshotImage key={uri} uri={uri} label={screenshot?.label ?? "Screenshot"} />
  ) : (
    <View style={styles.state}>
      <Text style={styles.text}>
        This screenshot is unavailable on this device. Open its conversation to load the image.
      </Text>
    </View>
  );
}

function ScreenshotImage({ uri, label }: { uri: string; label: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const handleError = useCallback(() => setFailed(true), []);
  return failed ? (
    <View style={styles.state}>
      <Text style={styles.text}>{t("message.attachments.imageLoadFailed")}</Text>
    </View>
  ) : (
    <ZoomableImage
      uri={uri}
      accessibilityLabel={label}
      onError={handleError}
      style={styles.image}
      testID="agent-artifact-screenshot-tab"
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  image: { flex: 1, minHeight: 0, minWidth: 0 },
  state: { flex: 1, alignItems: "center", justifyContent: "center", padding: theme.spacing[4] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
