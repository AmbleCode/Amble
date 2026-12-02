import { useMemo, useRef } from "react";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { ImportProject, SetupImportPort } from "./model";

/**
 * The selected computer's reviewed-setup-import port and project list.
 *
 * Availability is the same conjunction the import form enforces: a connected
 * host that advertises setup import, daemon management and a live client. Both
 * the reviewed-import drawer and the skill marketplace use this one owner.
 */
export function useSetupImportHost(serverId: string) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "setupImport");
  const targetsSupported = useHostFeature(serverId, "setupImportTargets");
  const session = useSessionStore((state) => state.sessions[serverId]);
  const canManage = session?.serverInfo?.permissions?.includes("daemon.manage") === true;
  const available = connected && supported && canManage && client !== null;
  const current = useRef({ client, available });
  current.current = { client, available };
  const port = useMemo<SetupImportPort>(
    () => ({
      preview: (request) => {
        const { client: activeClient, available: allowed } = current.current;
        if (!activeClient || !allowed) return Promise.reject(new Error("SETUP_IMPORT_DENIED"));
        return activeClient.previewSetupImport(request);
      },
      apply: (request, revision, acknowledgeScan) => {
        const { client: activeClient, available: allowed } = current.current;
        if (!activeClient || !allowed) return Promise.reject(new Error("SETUP_IMPORT_DENIED"));
        return activeClient.applySetupImport(request, revision, acknowledgeScan);
      },
    }),
    [],
  );
  const projects = useMemo<ImportProject[]>(
    () =>
      Array.from(session?.projects?.values() ?? []).map((project) => ({
        id: project.projectId,
        name: project.projectCustomName ?? project.projectDisplayName,
      })),
    [session?.projects],
  );
  return { available, port, projects, client, targetsSupported };
}
