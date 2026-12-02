import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { LocalVideoViewer } from "@/features/file-previews/local-video-preview";

/** Shared-upload video playback reuses the workspace video viewer on every platform. */
export function UploadVideo({ uri, label }: { uri: string; label: string }) {
  return (
    <View style={styles.container}>
      <LocalVideoViewer uri={uri} label={label} />
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  container: { height: 360, width: "100%" },
}));
