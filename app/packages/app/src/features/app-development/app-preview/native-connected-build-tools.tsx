import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getElectronHost } from "@/desktop/electron/host";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import type { ConnectedBuildPanelProps } from "@/features/native-builds/connected-build";
import {
  createNativeBuildReadinessModel,
  NativeBuildReadinessPanel,
} from "@/features/native-builds/native-build-readiness";
import {
  createRuntimeNativeArtifactExportModel,
  NativeArtifactExportSheet,
  type NativeArtifactExportInput,
  type NativeArtifactExportUiClient,
} from "@/features/native-builds/native-artifact-export";
import type { NativeBuildReadinessClient } from "@getpaseo/client/native-build-readiness";
import type { ConnectedBuildPeer } from "@getpaseo/protocol/connected-build";
import type { NativeBuildReadinessBinding } from "@getpaseo/protocol/native-build-readiness";

export type NativeConnectedBuildToolsInput = Parameters<
  NonNullable<ConnectedBuildPanelProps["renderBuildTools"]>
>[0];
interface SelectedBuildClient {
  getConnectionState(): { status: string };
  getLastServerInfoMessage(): {
    serverId?: string;
    platform?: string | null;
    permissions?: readonly string[];
    features?: {
      connectedBuild?: boolean;
      nativeBuildReadiness?: boolean;
      nativeArtifactExport?: boolean;
      fileDownloadTransport?: boolean;
      publishAllowed?: boolean;
      appActionPolicy?: boolean;
    };
  } | null;
  nativeBuildReadiness: NativeBuildReadinessClient;
  nativeArtifactExport: NativeArtifactExportUiClient;
}
export interface NativeConnectedBuildToolsRuntime {
  getClient(serverId: string): SelectedBuildClient | null;
  getSnapshot(serverId: string): {
    clientGeneration: number;
    activeConnectionId: string | null;
    connectionEpoch?: number;
  } | null;
  subscribe(serverId: string, listener: () => void): () => void;
  getHosts?(): readonly { serverId: string; label: string }[];
}
export interface NativeConnectedBuildToolsOptions {
  input: NativeConnectedBuildToolsInput;
  runtime: NativeConnectedBuildToolsRuntime;
  desktopSave?: (request: unknown) => Promise<unknown>;
  /** Synchronous prop admission fence, including a render preceding its effect adapter. */
  currentInput?(): NativeConnectedBuildToolsInput;
}
const peer = (value: ConnectedBuildPeer): ConnectedBuildPeer => ({
  serverId: value.serverId,
  projectId: value.projectId,
  workspaceId: value.workspaceId,
});
export function nativeConnectedBuildToolsScope(input: NativeConnectedBuildToolsInput): string {
  return JSON.stringify([
    peer(input.source),
    peer(input.destination),
    input.target.id,
    input.target.platform,
  ]);
}
function inputStamp(input: NativeConnectedBuildToolsInput): string {
  return JSON.stringify([
    nativeConnectedBuildToolsScope(input),
    input.receipt,
    input.updateMode,
    input.active,
  ]);
}
function readinessBinding(input: NativeConnectedBuildToolsInput): NativeBuildReadinessBinding {
  return {
    source: peer(input.source),
    target: peer(input.destination),
    sourceDigest: input.receipt.digest,
    intent: {
      kind: "simulator-preview",
      nativeTargetId: input.target.id,
      ...(input.updateMode ? { updateMode: input.updateMode } : {}),
    },
  };
}
/** Composes existing models for one selected native target; owns no host service. */
export function createNativeConnectedBuildTools(options: NativeConnectedBuildToolsOptions) {
  let input = options.input;
  const scope = nativeConnectedBuildToolsScope(input);
  let visible = true;
  let closed = false;
  let revision = 0;
  let exportOpen = false;
  let identity: string | null = null;
  const clientIds = new WeakMap<object, number>();
  let nextClientId = 0;
  const latest = () => options.currentInput?.() ?? input;
  function selected(serverId: string, mac = false) {
    const client = options.runtime.getClient(serverId);
    const snapshot = options.runtime.getSnapshot(serverId);
    const info = client?.getLastServerInfoMessage();
    if (
      !client ||
      !snapshot ||
      client.getConnectionState().status !== "connected" ||
      info?.serverId !== serverId ||
      info.features?.connectedBuild !== true ||
      !info.permissions?.includes("workspace.read") ||
      !info.permissions.includes("workspace.write") ||
      (mac && info.platform !== "macos")
    )
      return null;
    let clientId = clientIds.get(client);
    if (clientId === undefined) {
      clientId = ++nextClientId;
      clientIds.set(client, clientId);
    }
    return {
      client,
      info,
      identity: JSON.stringify([
        serverId,
        snapshot.clientGeneration,
        snapshot.activeConnectionId,
        snapshot.connectionEpoch,
        clientId,
      ]),
    };
  }
  function connections() {
    const current = latest();
    if (closed || nativeConnectedBuildToolsScope(current) !== scope) return null;
    const source = selected(current.source.serverId);
    const target = selected(current.destination.serverId, true);
    return source && target
      ? { source, target, identity: JSON.stringify([source.identity, target.identity]) }
      : null;
  }
  const labels = () => ({
    project: latest().destination.label,
    computer:
      options.runtime.getHosts?.().find((host) => host.serverId === latest().destination.serverId)
        ?.label ?? "Selected Mac",
    target: latest().target.label,
  });
  const exportInput = (): NativeArtifactExportInput => {
    const current = latest();
    const label = labels();
    return {
      scope: {
        source: peer(current.source),
        target: peer(current.destination),
        nativeTargetId: current.target.id,
      },
      sourceReceipt: current.receipt,
      labels: { project: label.project, mac: label.computer, target: label.target },
    };
  };
  function exportConnection() {
    const connection = connections();
    const features = connection?.target.info.features;
    const permissions = connection?.target.info.permissions;
    const publish =
      features?.publishAllowed !== false &&
      (permissions?.includes("publish.manage") === true ||
        (features?.appActionPolicy !== true && permissions?.includes("daemon.manage") === true));
    return connection &&
      latest().target.platform === "ios" &&
      features?.nativeArtifactExport === true &&
      features.fileDownloadTransport === true &&
      publish
      ? { identity: connection.identity, client: connection.target.client.nativeArtifactExport }
      : null;
  }
  async function verify(
    expected: NativeConnectedBuildToolsInput,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const connection = connections();
    const stamp = inputStamp(expected);
    const started = revision;
    if (
      !connection ||
      !visible ||
      !expected.active ||
      signal?.aborted ||
      stamp !== inputStamp(latest())
    )
      return false;
    const result = await expected.verifySource();
    return (
      result &&
      !closed &&
      visible &&
      !signal?.aborted &&
      started === revision &&
      stamp === inputStamp(latest()) &&
      connections()?.identity === connection.identity
    );
  }
  const readiness = createNativeBuildReadinessModel({
    binding: readinessBinding(input),
    sourceReceipt: input.receipt,
    connection() {
      const value = connections();
      return value?.target.info.features?.nativeBuildReadiness === true
        ? { identity: value.identity, client: value.target.client.nativeBuildReadiness }
        : null;
    },
    verifySource: async (_binding, signal) => verify(latest(), signal),
  });
  const artifactExport = createRuntimeNativeArtifactExportModel({
    input: exportInput(),
    connection: exportConnection,
    desktopSave: options.desktopSave,
    async beforeEffect(effect) {
      const current = latest();
      const expected = exportInput();
      if (
        !exportConnection() ||
        JSON.stringify(effect.input.scope) !== JSON.stringify(expected.scope) ||
        effect.input.sourceReceipt.digest !== expected.sourceReceipt.digest ||
        effect.input.sourceReceipt.transferId !== expected.sourceReceipt.transferId
      )
        return false;
      return verify(current);
    },
  });
  let state = {
    exportOpen: false,
    exportAvailable: Boolean(exportConnection()),
    connected: Boolean(connections()),
    labels: labels(),
    active: input.active,
    visible,
  };
  const listeners = new Set<() => void>();
  let unlistenSource: (() => void) | undefined;
  let unlistenTarget: (() => void) | undefined;
  const stopListening = () => {
    unlistenSource?.();
    unlistenTarget?.();
    unlistenSource = undefined;
    unlistenTarget = undefined;
  };
  const publish = () => {
    if (closed) return;
    state = {
      exportOpen,
      exportAvailable: Boolean(exportConnection()),
      connected: Boolean(connections()),
      labels: labels(),
      active: latest().active,
      visible,
    };
    for (const listener of listeners) listener();
  };
  function refresh() {
    if (closed) return;
    const next = connections()?.identity ?? null;
    if (identity !== next) {
      identity = next;
      revision++;
      readiness.connectionChanged();
    }
    readiness.setActive(visible && latest().active);
    if (!exportConnection()) artifactExport.setActive(false);
    publish();
  }
  identity = connections()?.identity ?? null;
  readiness.setActive(input.active);
  return {
    readiness,
    artifactExport,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) {
        unlistenSource = options.runtime.subscribe(input.source.serverId, refresh);
        if (input.source.serverId !== input.destination.serverId)
          unlistenTarget = options.runtime.subscribe(input.destination.serverId, refresh);
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) stopListening();
      };
    },
    setInput(next: NativeConnectedBuildToolsInput) {
      if (closed || nativeConnectedBuildToolsScope(next) !== scope) return;
      if (inputStamp(next) !== inputStamp(input)) revision++;
      input = next;
      readiness.setBinding(readinessBinding(next), next.receipt);
      artifactExport.setInput(exportInput());
      refresh();
    },
    setVisible(value: boolean) {
      if (closed || visible === value) return;
      visible = value;
      revision++;
      readiness.setActive(value && latest().active);
      artifactExport.setActive(value && exportOpen && Boolean(exportConnection()));
      publish();
    },
    refresh,
    openExport() {
      if (closed || !visible || !exportConnection()) return;
      exportOpen = true;
      artifactExport.setActive(true);
      publish();
    },
    closeExport() {
      exportOpen = false;
      artifactExport.setActive(false);
      publish();
    },
    close() {
      if (closed) return;
      closed = true;
      revision++;
      stopListening();
      readiness.close();
      artifactExport.close();
      listeners.clear();
    },
  };
}
export type NativeConnectedBuildTools = ReturnType<typeof createNativeConnectedBuildTools>;

export function NativeConnectedBuildTools(props: NativeConnectedBuildToolsInput) {
  return <NativeConnectedBuildToolsOwner key={nativeConnectedBuildToolsScope(props)} {...props} />;
}
function NativeConnectedBuildToolsOwner(props: NativeConnectedBuildToolsInput) {
  const current = useRef(props);
  current.current = props;
  const parentVisible = useRetainedPanelActive();
  const compact = useIsCompactFormFactor();
  const readinessFeature = useHostFeature(props.destination.serverId, "nativeBuildReadiness");
  const exportFeature = useHostFeature(props.destination.serverId, "nativeArtifactExport");
  const downloadFeature = useHostFeature(props.destination.serverId, "fileDownloadTransport");
  const [owner] = useState(() =>
    createNativeConnectedBuildTools({
      input: props,
      runtime: getHostRuntimeStore(),
      currentInput: () => current.current,
      ...(getElectronHost()?.fileDownloads
        ? {
            desktopSave: async (request: unknown) => {
              const host = getElectronHost();
              if (!host?.fileDownloads) throw new Error("DOWNLOAD_CLIENT_UPDATE_REQUIRED");
              return host.fileDownloads(request);
            },
          }
        : {}),
    }),
  );
  useEffect(() => {
    owner.setInput(props);
    owner.setVisible(parentVisible);
  }, [owner, props, parentVisible]);
  useEffect(() => {
    owner.refresh();
  }, [owner, readinessFeature, exportFeature, downloadFeature]);
  useEffect(() => () => owner.close(), [owner]);
  const state = useSyncExternalStore(owner.subscribe, owner.getState, owner.getState);
  return (
    <View style={styles.root} testID="native-connected-build-tools">
      <NativeBuildReadinessPanel
        model={owner.readiness}
        active={parentVisible && props.active}
        labels={state.labels}
      />
      {props.target.platform === "ios" ? (
        <View style={styles.actions}>
          <Button
            size={compact ? "md" : "sm"}
            variant="outline"
            disabled={!parentVisible || !state.exportAvailable}
            onPress={owner.openExport}
          >
            Export signed IPA
          </Button>
          {!state.exportAvailable ? (
            <Text style={styles.note}>
              Export requires a connected Mac with export, download and Publish access.
            </Text>
          ) : null}
          {!props.active ? (
            <Text style={styles.note}>
              New export actions wait for the current source sync. Existing export results stay
              available.
            </Text>
          ) : null}
        </View>
      ) : null}
      <NativeArtifactExportSheet
        model={owner.artifactExport}
        visible={parentVisible && state.exportAvailable && state.exportOpen}
        onClose={owner.closeExport}
      />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3], minWidth: 0 },
  actions: { gap: theme.spacing[2], alignItems: "flex-start", minWidth: 0 },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
