import { useCallback, useRef, useState } from "react";
import type { CSSProperties, SyntheticEvent } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
// RN-web ImageUriCache marks every data URI as loaded and bypasses decoder error callbacks.
// This web-only engine boundary receives only preflighted, bounded local raster data URIs.
const imageStyle: CSSProperties = {
  width: "100%",
  height: 360,
  objectFit: "contain",
  display: "block",
};
export function ArchiveImage({ uri, path }: { uri: string; path: string }) {
  const [failedUri, setFailedUri] = useState<string>();
  const currentUri = useRef(uri);
  currentUri.current = uri;
  const onError = useCallback(() => {
    if (currentUri.current === uri) setFailedUri(uri);
  }, [uri]);
  const onLoad = useCallback(
    (event: SyntheticEvent<HTMLImageElement>) => {
      // Some engines finish header loading before raster decoding; decode() supplies the final result.
      void event.currentTarget.decode().catch(onError);
    },
    [onError],
  );
  if (failedUri === uri)
    return (
      <Text accessibilityRole="alert" style={styles.error}>
        The selected image could not be decoded. (ARCHIVE_IMAGE_DECODE)
      </Text>
    );
  return <img alt={path} src={uri} style={imageStyle} onError={onError} onLoad={onLoad} />;
}
const styles = StyleSheet.create((theme) => ({
  error: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
