import { lazy, Suspense } from "react";
import { Text, View } from "react-native";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspace } from "@/stores/session-store-hooks";
import { hostDisplayName } from "@/types/host-connection";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import type { LocalPublishModel } from "@/features/store-publishing/local-publish/state/index";
import { PreviewTargetsPanel } from "./panel";
import type { PreviewTargetsProps } from "./controller";
import { styles } from "./styles";

const LocalPublishPanel = lazy(() =>
  import("@/features/store-publishing/local-publish").then((module) => ({
    default: module.LocalPublishPanel,
  })),
);
function BuildsFallback() {
  return <Text style={styles.note}>Loading built apps…</Text>;
}
const buildsFallback = <BuildsFallback />;
export type PreviewSource = "development" | "builds";
const options = [
  { value: "builds" as const, label: "Built apps", testID: "preview-source-builds" },
  { value: "development" as const, label: "Development", testID: "preview-source-development" },
];

/** Compose existing owners; keep their state mounted while changing source categories. */
export function PreviewSourcesPanel(
  props: PreviewTargetsProps & {
    source: PreviewSource;
    onSourceChange(source: PreviewSource): void;
    visitedBuilds: boolean;
    localModel: LocalPublishModel;
  },
) {
  const workspace = useWorkspace(props.serverId, props.workspaceId);
  const hosts = useHosts();
  const buildsAvailable = useSessionStore((state) => {
    const info = state.sessions[props.serverId]?.serverInfo;
    return (
      info?.features?.localPublish === true && info.permissions?.includes("publish.manage") === true
    );
  });
  const showBuilds = buildsAvailable && props.source === "builds";
  const host = hosts.find((candidate) => candidate.serverId === props.serverId);
  return (
    <View style={styles.content}>
      {buildsAvailable ? (
        <>
          <SegmentedControl
            options={options}
            value={props.source}
            onValueChange={props.onSourceChange}
            testID="preview-source"
            fill
          />
          <Text style={styles.note}>Built apps are recommended for faster viewing.</Text>
        </>
      ) : null}
      <View style={showBuilds ? styles.hidden : styles.content}>
        <PreviewTargetsPanel {...props} active={props.active && !showBuilds} />
      </View>
      {buildsAvailable && props.visitedBuilds && workspace ? (
        <View style={showBuilds ? styles.content : styles.hidden}>
          <Suspense fallback={buildsFallback}>
            <LocalPublishPanel
              key={JSON.stringify([props.serverId, props.workspaceId])}
              serverId={props.serverId}
              workspaceId={props.workspaceId}
              workspaceKey={buildWorkspaceTabPersistenceKey(props)}
              projectName={workspace.projectDisplayName ?? workspace.name}
              hostLabel={host ? hostDisplayName(host) : "the selected computer"}
              active={props.active && showBuilds}
              providedModel={props.localModel}
              onOpened={props.onSelected}
              embedded
            />
          </Suspense>
        </View>
      ) : null}
    </View>
  );
}
