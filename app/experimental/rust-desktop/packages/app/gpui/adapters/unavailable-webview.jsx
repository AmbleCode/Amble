import React from "react";
import { Text } from "react-native";

// Never forward a URL, HTML, injected script, ref or message handler to another renderer.
export function WebView() {
  return <Text accessibilityRole="alert">This view requires the standard Amble desktop app.</Text>;
}
export default WebView;
