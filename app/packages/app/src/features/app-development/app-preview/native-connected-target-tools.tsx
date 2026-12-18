import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ConnectedBuildModel } from "@/features/native-builds/connected-build";
import type { ConnectedBuildPeer } from "@getpaseo/protocol/connected-build";
import type {
  NativePreviewTarget,
  NativePreviewUpdateMode,
} from "@getpaseo/protocol/native-preview-control";
import { NativeConnectedBuildTools } from "./native-connected-build-tools";

/** Selected-target build readiness and signed export for a connected target. */
export function NativeConnectedTargetTools({
  model,
  source,
  target,
  updateMode,
  active,
}: {
  model: ConnectedBuildModel;
  source: ConnectedBuildPeer;
  target: NativePreviewTarget;
  updateMode?: NativePreviewUpdateMode;
  active: boolean;
}) {
  const state = model.getState();
  const destination = state.destination;
  if (state.phase !== "ready" || !destination || !state.receipt) return null;
  return (
    <View style={styles.root} testID="native-connected-target-tools">
      <NativeConnectedBuildTools
        source={source}
        destination={destination}
        receipt={state.receipt}
        target={target}
        updateMode={updateMode}
        active={active}
        verifySource={() => model.preparePublish()}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3], minWidth: 0 },
}));
