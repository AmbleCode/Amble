import React, { createElement } from "react";
import { Image, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { DemoVideo } from "./demo";
import { resolveDemoImage } from "./demo-media";

function posterUri(path: string): string | undefined {
  const source = resolveDemoImage(path);
  return source ? Image.resolveAssetSource(source)?.uri : undefined;
}

/**
 * Muted and looping. With reduced motion the
 * video does not start by itself: the poster shows until the person presses play on
 * the native controls (which also provide pause, scrubbing and keyboard operation).
 * The source is always a Amble release download (see demo.ts); no audio ever autoplays.
 */
export function DemoVideoPlayer({
  video,
  reducedMotion,
}: {
  video: DemoVideo;
  reducedMotion: boolean;
}) {
  return (
    <View style={styles.root}>
      {createElement("video", {
        src: video.src,
        poster: posterUri(video.poster),
        "aria-label": video.alt,
        controls: true,
        muted: true,
        loop: true,
        playsInline: true,
        autoPlay: !reducedMotion,
        preload: reducedMotion ? "none" : "metadata",
        style: { width: "100%", aspectRatio: "16 / 9", borderRadius: 8, background: "#000" },
      })}
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  root: { width: "100%", minWidth: 0 },
}));
