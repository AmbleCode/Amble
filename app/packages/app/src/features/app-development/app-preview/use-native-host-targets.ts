import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as hostRuntime from "@/runtime/host-runtime";
import { useWorkspace } from "@/stores/session-store-hooks";
import {
  discoverConnectedNativeHosts,
  EMPTY_CONNECTED_NATIVE_DISCOVERY,
  type ConnectedNativeDiscovery,
  type ConnectedNativeRuntime,
} from "./native-host-targets";

type RuntimeStore = ReturnType<typeof hostRuntime.getHostRuntimeStore>;

export function currentHostRuntime(): RuntimeStore | undefined {
  const get = (hostRuntime as { getHostRuntimeStore?: typeof hostRuntime.getHostRuntimeStore })
    .getHostRuntimeStore;
  return typeof get === "function" ? get() : undefined;
}

function runtimeHostKey(runtime: RuntimeStore | undefined) {
  if (!runtime || typeof runtime.getHosts !== "function") return "";
  return runtime
    .getHosts()
    .map((host) => {
      const client = runtime.getClient(host.serverId);
      const info = client?.getLastServerInfoMessage?.();
      return [
        host.serverId,
        host.label,
        client?.getConnectionState?.().status ?? "",
        info?.platform ?? "",
        info?.features?.nativePreviewTabs === true ? "preview" : "",
        info?.features?.connectedBuild === true ? "sync" : "",
      ].join(":");
    })
    .join("|");
}

export function useConnectedNativeHosts(input: {
  serverId: string;
  workspaceId: string;
  projectId: string;
}): { discovery: ConnectedNativeDiscovery; loading: boolean; refresh(): void } {
  const workspace = useWorkspace(input.serverId, input.workspaceId);
  const projectKey = workspace?.project?.projectKey ?? null;
  const branch = workspace?.gitRuntime?.currentBranch ?? null;
  const runtime = currentHostRuntime() as ConnectedNativeRuntime | undefined;
  const [signal, setSignal] = useState(0);
  const keyRef = useRef("");
  useEffect(() => {
    const store = runtime as RuntimeStore | undefined;
    if (!store || typeof store.getHosts !== "function") return;
    keyRef.current = runtimeHostKey(store);
    const bump = () => {
      const next = runtimeHostKey(store);
      if (next === keyRef.current) return;
      keyRef.current = next;
      setSignal((value) => value + 1);
    };
    const stops = [
      store.subscribeHostList?.(bump),
      store.subscribe?.(input.serverId, bump),
      ...store.getHosts().map((host) => store.subscribe?.(host.serverId, bump)),
    ].filter((stop): stop is () => void => typeof stop === "function");
    return () => {
      for (const stop of stops) stop();
    };
  }, [input.serverId, runtime, signal]);
  const source = useMemo(
    () => ({
      serverId: input.serverId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      projectKey,
      branch,
    }),
    [input.serverId, input.workspaceId, input.projectId, projectKey, branch],
  );
  const [discovery, setDiscovery] = useState<ConnectedNativeDiscovery>(
    EMPTY_CONNECTED_NATIVE_DISCOVERY,
  );
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    void discoverConnectedNativeHosts({ runtime, source, signal: abort.signal })
      .then((result) => {
        if (abort.signal.aborted) return undefined;
        setDiscovery(result);
        setLoading(false);
        return undefined;
      })
      .catch(() => {
        if (abort.signal.aborted) return;
        setDiscovery(EMPTY_CONNECTED_NATIVE_DISCOVERY);
        setLoading(false);
      });
    return () => abort.abort();
  }, [runtime, signal, source]);
  const refresh = useCallback(() => setSignal((value) => value + 1), []);
  return { discovery, loading, refresh };
}
