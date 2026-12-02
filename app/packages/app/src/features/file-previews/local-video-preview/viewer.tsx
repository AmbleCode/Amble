import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { VIDEO_PLAYBACK_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

function htmlEscape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

const playbackError = `Could not play this video. Reopen it to reconnect, or download it to use another player. (${VIDEO_PLAYBACK_DIAGNOSTIC_CODES.FAILED})`;

export function LocalVideoViewer({ uri, label }: { uri: string; label: string }) {
  // A new source owns a fresh native view and failure state. Late native events
  // from the previous view cannot replace the selected video's presentation.
  return <NativeVideoPlayer key={uri} uri={uri} label={label} />;
}

function NativeVideoPlayer({ uri, label }: { uri: string; label: string }) {
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,video{width:100%;height:100%;margin:0;background:#000}video{object-fit:contain}p{color:white;font:14px system-ui;padding:16px}</style><video aria-label="${htmlEscape(label)}" src="${htmlEscape(uri)}" preload="metadata" controls playsinline></video><script>document.querySelector('video').addEventListener('error',()=>{document.querySelector('video').remove();document.body.insertAdjacentHTML('beforeend','<p>Could not play this video. Reopen it to reconnect, or download it to use another player. (${VIDEO_PLAYBACK_DIAGNOSTIC_CODES.FAILED})</p>')})</script>`;
  const source = useMemo(() => ({ html }), [html]);
  return (
    // Chat centers its content. WebView's default flex: 1 supplies no width in
    // that cross axis; reserve it here for chat, Files and uploaded videos alike.
    <View style={styles.container} testID="local-video-viewer">
      {failed ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {playbackError}
        </Text>
      ) : (
        <WebView
          source={source}
          style={styles.player}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction
          allowFileAccess
          originWhitelist={["http://*", "https://*", "file://*"]}
          onError={fail}
          onHttpError={fail}
          onContentProcessDidTerminate={fail}
          onRenderProcessGone={fail}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: "100%", minHeight: 0, backgroundColor: "#000" },
  player: { flex: 1, backgroundColor: "#000" },
  error: { color: "#fff", padding: 16, textAlign: "center" },
});
