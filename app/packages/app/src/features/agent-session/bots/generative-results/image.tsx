// The show_image card: a local image from the host shown in the conversation. The host checks
// the path when the Bot calls the tool; the app loads the bytes over its own session and caches
// them by path and modification time so a changed image refreshes.
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ImageArgs } from "@getpaseo/protocol/bot-generative-results";
import { useAssistantImage } from "@/assistant-image/use-assistant-image";
import { Button } from "@/components/ui/button";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { CardFrame, styles as frameStyles, useGenerativeText } from "./frame";

const LOADING_RATIO = 16 / 9;
const MIN_RATIO = 0.75;
const MAX_RATIO = 3;

export function ImageCard({
  value,
  serverId,
}: {
  value: ImageArgs;
  serverId: string | null | undefined;
}) {
  const { t } = useTranslation();
  const tx = useGenerativeText();
  const client = useHostRuntimeClient(serverId ?? "");
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const occurrenceKey = useMemo(
    () => `bot-card-image:${serverId ?? ""}:${value.path}:${value.mtime ?? 0}:${attempt}`,
    [serverId, value.path, value.mtime, attempt],
  );
  const image = useAssistantImage({
    source: value.path,
    occurrenceKey,
    client,
    serverId: serverId ?? undefined,
  });
  const binding = image.status === "failed" ? null : image.binding;
  const ratio =
    image.status === "loaded"
      ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, image.aspectRatio))
      : LOADING_RATIO;
  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-image">
      {image.status === "failed" ? (
        <View style={styles.message}>
          <Text accessibilityRole="alert" style={frameStyles.hint}>
            {image.message || t("message.attachments.imageLoadFailed")}
          </Text>
          <Button size="sm" variant="ghost" onPress={retry} testID="bot-generative-image-retry">
            {tx("retry")}
          </Button>
        </View>
      ) : (
        <View style={styles.frame}>
          {binding ? (
            <>
              <Image
                ref={binding.onRef}
                accessibilityLabel={value.title ?? value.caption ?? "Image"}
                onError={binding.onError}
                onLoad={binding.onLoad}
                resizeMode="contain"
                source={{ uri: binding.uri }}
                style={[styles.image, { aspectRatio: ratio }]}
                testID="bot-generative-image-content"
              />
              {image.status === "loading" ? (
                <View style={styles.loading} pointerEvents="none">
                  <ActivityIndicator size="small" />
                </View>
              ) : null}
            </>
          ) : (
            <View style={[styles.image, styles.placeholder, { aspectRatio: ratio }]}>
              <ActivityIndicator size="small" />
              <Text style={frameStyles.hint}>
                {t("message.attachments.imagePreviewUnavailable")}
              </Text>
            </View>
          )}
        </View>
      )}
    </CardFrame>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: {
    position: "relative",
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
    backgroundColor: theme.colors.surface2,
  },
  image: {
    width: "100%",
  },
  loading: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
  message: {
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
}));
