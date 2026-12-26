import path from "node:path";
import type {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../server/workspace-registry.js";
import {
  createCloudCheckpointHostPort,
  type CloudCheckpointHostOptions,
  type CloudCheckpointHostPort,
} from "./host-port.js";
import { createConfiguredCloudCheckpointBindingResolver } from "./configured-transport.js";
import { CloudProjectSync, createRegistryRestoreAuthority } from "./project-sync.js";
import { createFileSyncConsentStore } from "./sync-consent.js";
import { createControlSyncGrantPort, createFileSyncGrantCredentialStore } from "./sync-grants.js";
import { createFileCheckpointStore } from "./store.js";
import type { CheckpointStore } from "./types.js";

export interface CloudCheckpointCompositionOptions {
  controlUrl: string | undefined;
  serverId: string;
  home: string;
  resolveWorkspace: (
    id: string,
  ) => Promise<{ projectId: string; root: string; revision: string } | null>;
  webAccessEnabled(): boolean;
  signedInAccountId(): string | null | undefined;
  projects: FileBackedProjectRegistry;
  workspaces: FileBackedWorkspaceRegistry | null | undefined;
  watch(root: string, onChange: () => void): Promise<() => Promise<void> | void>;
}

interface AutomaticSyncOptions extends Omit<
  CloudCheckpointCompositionOptions,
  "controlUrl" | "workspaces"
> {
  controlUrl: string;
  store: CheckpointStore;
  resolveBinding: CloudCheckpointHostOptions["resolveBinding"];
  workspaces: FileBackedWorkspaceRegistry;
}

/** Consent and grant storage stay host-private; the owner's app still drives enable/disable. */
function createAutomaticCloudProjectSync(options: AutomaticSyncOptions): CloudProjectSync {
  const { projects, workspaces } = options;
  return new CloudProjectSync({
    hostId: options.serverId,
    consents: createFileSyncConsentStore({ directory: path.join(options.home, "cloud-sync") }),
    grants: createControlSyncGrantPort({
      endpoint: options.controlUrl,
      credentials: createFileSyncGrantCredentialStore(
        path.join(options.home, "cloud-sync", "grants"),
      ),
      resolveBinding: options.resolveBinding,
    }),
    store: options.store,
    webAccessEnabled: options.webAccessEnabled,
    signedInAccountId: options.signedInAccountId,
    resolveWorkspace: options.resolveWorkspace,
    listWorkspaces: async () => {
      const activeProjects = new Set(
        (await projects.listAll())
          .filter((project) => !project.archivedAt)
          .map((project) => project.projectId),
      );
      // Sync consent is per project, so a workspace without one is never a candidate.
      return (await workspaces.listAll()).flatMap((workspace) => {
        const { projectId } = workspace;
        if (workspace.archivedAt || workspace.background) return [];
        if (!projectId || !activeProjects.has(projectId)) return [];
        return [
          {
            workspaceId: workspace.workspaceId,
            projectId,
            name: workspace.title ?? workspace.displayName,
            lastOpenedAt: Date.parse(workspace.updatedAt),
          },
        ];
      });
    },
    watch: options.watch,
    acquireRestoreAuthority: async (consent) =>
      createRegistryRestoreAuthority({
        projects,
        workspaces,
        projectId: consent.projectId,
        workspaceId: consent.workspaceId,
        current: options.webAccessEnabled,
      }),
  });
}

/**
 * One composition point for the checkpoint host port and the automatic sync engine.
 * Both are absent without a fixed control origin, so an unconfigured host keeps its
 * previous behavior and never advertises either capability.
 */
export function createCloudCheckpointComposition(options: CloudCheckpointCompositionOptions): {
  hostPort?: CloudCheckpointHostPort;
  projectSync?: CloudProjectSync;
} {
  const controlUrl = options.controlUrl;
  if (!controlUrl) return {};
  const store = createFileCheckpointStore({
    directory: path.join(options.home, "cloud-checkpoints"),
  });
  const binding = createConfiguredCloudCheckpointBindingResolver({
    endpoint: controlUrl,
    hostId: options.serverId,
  });
  const projectSync = options.workspaces
    ? createAutomaticCloudProjectSync({
        ...options,
        controlUrl,
        store,
        resolveBinding: binding,
        workspaces: options.workspaces,
      })
    : undefined;
  const hostPort = createCloudCheckpointHostPort({
    hostId: options.serverId,
    webAccessEnabled: options.webAccessEnabled,
    store,
    resolveBinding: binding,
    resolveWorkspace: options.resolveWorkspace,
    projectSync,
  });
  return { hostPort, projectSync };
}
