import { useCallback, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { StorePublishSheet } from "@/features/store-publishing/store-publish";
import type { ConnectedBuildModel } from "@/features/native-builds/connected-build";

/** Review Publish on Mac for the selected connected target, pinned to its synced tree. */
export function NativeConnectedPublish({
  model,
  active,
}: {
  model: ConnectedBuildModel;
  active: boolean;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const parentActive = useRetainedPanelActive();
  const [publishing, setPublishing] = useState(false);
  const closePublish = useCallback(() => setPublishing(false), []);
  const openPublish = useCallback(async () => {
    if (await model.preparePublish()) setPublishing(true);
  }, [model]);
  const destination = state.destination;
  if (state.phase !== "ready" || !destination || !state.receipt) return null;
  return (
    <View style={styles.root}>
      <Button variant="outline" size="sm" onPress={openPublish} disabled={!active || !parentActive}>
        Review Publish on Mac
      </Button>
      <StorePublishSheet
        key={JSON.stringify([destination.serverId, destination.workspaceId, state.receipt.digest])}
        serverId={destination.serverId}
        cwd={destination.cwd}
        workspaceId={destination.workspaceId}
        sourceLock="current-tree"
        visible={parentActive && active && publishing}
        onClose={closePublish}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2], minWidth: 0 },
}));
