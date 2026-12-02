import { Text, View } from "react-native";
import { remoteAppStyles } from "./styles";

/**
 * Native fallback. Paired phones render remote apps through the platform
 * decoder surface, which is not built yet; failing closed is better than a
 * blank video element. Web and Electron use `viewer.web.tsx`.
 */

export interface RemoteAppViewerProps {
  serverId: string;
  sourceId: string;
  grant?: "view" | "control";
  title?: string;
  onDisconnect?: () => void;
  viewingStatusId?: string;
}

export function RemoteAppViewer({ title, sourceId }: RemoteAppViewerProps) {
  return (
    <View style={remoteAppStyles.root} testID="remote-app-viewer-unavailable">
      <View style={remoteAppStyles.overlay}>
        <Text style={remoteAppStyles.overlayText} accessibilityRole="alert">
          Remote apps open in Amble on the host computer. Viewing on this device is not available
          yet.
        </Text>
        <Text style={remoteAppStyles.overlayText}>{title ?? sourceId}</Text>
      </View>
    </View>
  );
}
