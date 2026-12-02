import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { EnvironmentScope } from "@getpaseo/protocol/workspace-environments";
import { WorkspaceEnvironmentsHostModels } from "./host-models";

const ModelsContext = createContext<WorkspaceEnvironmentsHostModels | null>(null);

/** Wrap once around the persistent host stack. Owns cache lifetime and authority subscriptions. */
export function WorkspaceEnvironmentsHostModelsProvider({ children }: { children: ReactNode }) {
  const [models] = useState(
    () =>
      new WorkspaceEnvironmentsHostModels({
        hostIds: () =>
          new Set(
            getHostRuntimeStore()
              .getHosts()
              .map((host) => host.serverId),
          ),
        authorized: (serverId: string, scope: EnvironmentScope) => {
          const session = useSessionStore.getState().sessions[serverId];
          const workspace = session?.workspaces.get(scope.workspaceId);
          const permissions = session?.serverInfo?.permissions;
          return (
            session?.serverInfo?.features?.workspaceEnvironments === true &&
            permissions?.includes("daemon.manage") === true &&
            permissions.includes("workspace.write") &&
            workspace?.projectId === scope.projectId &&
            !workspace.archivingAt
          );
        },
      }),
  );
  const disposalLease = useRef({ generation: 0 });
  useEffect(() => {
    const lease = disposalLease.current;
    const generation = ++lease.generation;
    const runtime = getHostRuntimeStore();
    const synchronize = () => models.synchronize();
    synchronize();
    const stopHosts = runtime.subscribeHostList(synchronize);
    const stopSession = useSessionStore.subscribe((state, previous) => {
      const ids = new Set([...Object.keys(state.sessions), ...Object.keys(previous.sessions)]);
      for (const id of ids) {
        const current = state.sessions[id];
        const before = previous.sessions[id];
        if (
          current?.workspaces !== before?.workspaces ||
          current?.serverInfo?.permissions !== before?.serverInfo?.permissions ||
          current?.serverInfo?.features?.workspaceEnvironments !==
            before?.serverInfo?.features?.workspaceEnvironments
        ) {
          synchronize();
          break;
        }
      }
    });
    return () => {
      stopHosts();
      stopSession();
      // Effect replay reuses this owner. Only its final cleanup retires drafts;
      // panel cleanup and authority subscriptions still fence access immediately.
      queueMicrotask(() => {
        if (lease.generation === generation) models.dispose();
      });
    };
  }, [models]);
  return <ModelsContext.Provider value={models}>{children}</ModelsContext.Provider>;
}

export function useWorkspaceEnvironmentsHostModels(): {
  models: WorkspaceEnvironmentsHostModels;
  revision: number;
} {
  const models = useContext(ModelsContext);
  if (!models) throw new Error("WorkspaceEnvironmentsHostModelsProvider is required.");
  const revision = useSyncExternalStore(models.subscribe, models.getRevision, models.getRevision);
  return { models, revision };
}
