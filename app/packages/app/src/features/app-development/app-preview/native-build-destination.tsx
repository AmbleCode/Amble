import { useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { useHostFeature } from "@/runtime/host-features";
import {
  ConnectedBuildPanel,
  useConnectedMacOffer,
  type ConnectedBuildPreviewInput,
  type ConnectedBuildPublishInput,
  type ConnectedBuildPanelProps,
} from "@/features/native-builds/connected-build";
import { StorePublishSheet } from "@/features/store-publishing/store-publish";
import { useIsCompactFormFactor } from "@/constants/layout";
import { NativeConnectedBuildTools } from "./native-connected-build-tools";

interface NativeBuildDestinationProps {
  serverId: string;
  workspaceId: string;
  projectId: string;
  children: ReactNode;
  renderPreview(input: ConnectedBuildPreviewInput): ReactNode;
}

export function NativeBuildDestination(props: NativeBuildDestinationProps) {
  const supported = useHostFeature(props.serverId, "connectedBuild");
  const parentActive = useRetainedPanelActive();
  const compact = useIsCompactFormFactor();
  const [remote, setRemote] = useState(false);
  const [opened, setOpened] = useState(false);
  const remoteVisible = supported === true && remote;
  const { sourceIsMac, otherMacs } = useConnectedMacOffer(props.serverId);
  // A project already hosted on a Mac builds natively there; with no other Mac paired the
  // remote destination has nothing to offer, so keep the native panel as the only choice.
  const offered = supported === true && (remoteVisible || !sourceIsMac || otherMacs > 0);
  const toggleDestination = useCallback(() => {
    setOpened(true);
    setRemote((current) => !current);
  }, []);
  const useThisComputer = useCallback(() => setRemote(false), []);
  const renderPublish = useCallback(
    (input: ConnectedBuildPublishInput) => (
      <StorePublishSheet
        key={JSON.stringify([input.serverId, input.workspaceId, input.receipt.digest])}
        serverId={input.serverId}
        cwd={input.cwd}
        workspaceId={input.workspaceId}
        sourceLock="current-tree"
        visible={parentActive && remoteVisible && input.visible}
        onClose={input.onClose}
      />
    ),
    [parentActive, remoteVisible],
  );
  const renderBuildTools = useCallback<NonNullable<ConnectedBuildPanelProps["renderBuildTools"]>>(
    (input) => <NativeConnectedBuildTools {...input} />,
    [],
  );
  return (
    <View style={styles.root}>
      {offered ? (
        <View style={styles.actions}>
          <Button
            variant="ghost"
            size={compact ? "md" : "sm"}
            accessibilityLabel={
              remoteVisible ? "Use this computer for native preview" : "Build on a connected Mac"
            }
            onPress={toggleDestination}
          >
            {remoteVisible ? "Use this computer" : "Build on a Mac"}
          </Button>
        </View>
      ) : null}
      <RetainedPanel active={!remoteVisible} testID="native-local-build">
        {props.children}
      </RetainedPanel>
      {opened ? (
        <RetainedPanel active={remoteVisible} testID="native-connected-build">
          <ConnectedBuildPanel
            serverId={props.serverId}
            workspaceId={props.workspaceId}
            projectId={props.projectId}
            active={parentActive && remoteVisible}
            onUseThisComputer={useThisComputer}
            renderPreview={props.renderPreview}
            renderPublish={renderPublish}
            renderBuildTools={renderBuildTools}
          />
        </RetainedPanel>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0 },
  actions: {
    alignItems: "flex-start",
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
  },
}));
