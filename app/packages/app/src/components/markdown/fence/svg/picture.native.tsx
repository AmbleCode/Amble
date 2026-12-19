import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { WebView } from "react-native-webview";
import { allowsPictureNavigation, svgPictureDocument } from "./picture-document";
import { MAX_PICTURE_HEIGHT, type SvgPictureViewProps } from "./types";

const ORIGIN_WHITELIST = ["*"];
const onlyThisDocument = (load: { url: string }) => allowsPictureNavigation(load.url);

export function SvgPictureView({ picture, label, onError }: SvgPictureViewProps) {
  const [width, setWidth] = useState(0);
  const measure = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const source = useMemo(() => ({ html: svgPictureDocument(picture.uri) }), [picture.uri]);
  const drawnWidth = Math.min(
    width,
    picture.width,
    (MAX_PICTURE_HEIGHT * picture.width) / picture.height,
  );
  const size = useMemo(
    () => ({ width: drawnWidth, height: (drawnWidth * picture.height) / picture.width }),
    [drawnWidth, picture.width, picture.height],
  );
  return (
    <View style={styles.column} onLayout={measure}>
        {drawnWidth > 0 ? (
          <View
            style={size}
            pointerEvents="none"
            accessible
            accessibilityRole="image"
            accessibilityLabel={label}
          >
            <WebView
              source={source}
              originWhitelist={ORIGIN_WHITELIST}
              onShouldStartLoadWithRequest={onlyThisDocument}
              onError={onError}
              javaScriptEnabled={false}
              domStorageEnabled={false}
              scrollEnabled={false}
              bounces={false}
              setSupportMultipleWindows={false}
              allowsLinkPreview={false}
              style={styles.webView}
            />
          </View>
        ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { alignSelf: "stretch", alignItems: "flex-start" },
  webView: { backgroundColor: "transparent" },
});
