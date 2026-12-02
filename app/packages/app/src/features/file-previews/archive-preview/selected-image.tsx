import { useCallback, useMemo, useRef, useState } from "react";
import { Image, Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
export function ArchiveImage({ uri, path }: { uri: string; path: string }) {
  const [failedUri, setFailedUri] = useState<string>();
  const source = useMemo(() => ({ uri }), [uri]);
  const currentUri = useRef(uri);
  currentUri.current = uri;
  const onError = useCallback(() => {
    if (currentUri.current === uri) setFailedUri(uri);
  }, [uri]);
  if (failedUri === uri)
    return (
      <Text accessibilityRole="alert" style={styles.error}>
        The selected image could not be decoded. (ARCHIVE_IMAGE_DECODE)
      </Text>
    );
  return (
    <Image
      accessibilityLabel={path}
      source={source}
      style={styles.image}
      resizeMode="contain"
      onError={onError}
    />
  );
}
const styles = StyleSheet.create((theme) => ({
  image: { width: "100%", height: 360 },
  error: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
