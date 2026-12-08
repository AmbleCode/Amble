import type {
  WorkspaceBoardRequest,
  WorkspaceBoardResult,
} from "@getpaseo/protocol/workspace-board";
import {
  createWorkspaceBoardModel,
  type WorkspaceBoardModel,
  type WorkspaceBoardPorts,
} from "./model";

/** Root adds this method to the shared client. The feature only requires the narrow shape. */
export interface WorkspaceBoardClient {
  workspaceBoard(request: WorkspaceBoardRequest): Promise<WorkspaceBoardResult>;
}
export interface WorkspaceBoardHostSnapshot {
  client: WorkspaceBoardClient | null;
  /** Changes on reconnect; a response from another generation is never applied. */
  generation: string;
  online: boolean;
  canDevelop: boolean;
  supported: boolean;
  localTasksSupported?: boolean;
  cardActivitySupported?: boolean;
  authorityKey?: string;
}
export function isWorkspaceBoardClient(client: unknown): client is WorkspaceBoardClient {
  return (
    !!client &&
    typeof client === "object" &&
    "workspaceBoard" in client &&
    typeof (client as WorkspaceBoardClient).workspaceBoard === "function"
  );
}

export function createHostWorkspaceBoardPorts(
  serverId: string,
  owners: {
    read(serverId: string): WorkspaceBoardHostSnapshot;
    review: NonNullable<WorkspaceBoardPorts["review"]>;
    newRequestId(): string;
  },
): WorkspaceBoardPorts {
  return {
    supports: () => owners.read(serverId).supported,
    authorized: () => owners.read(serverId).canDevelop,
    authorityKey: () => owners.read(serverId).authorityKey ?? "",
    supportsLocalTasks: () => owners.read(serverId).localTasksSupported === true,
    supportsCardActivity: () => owners.read(serverId).cardActivitySupported === true,
    review: owners.review,
    newRequestId: owners.newRequestId,
    async request(request) {
      const before = { ...owners.read(serverId) };
      if (!before.canDevelop) {
        return {
          kind: "error",
          code: "WORKSPACE_BOARD_DENIED",
          message: "Full Access is required for workspace boards.",
        };
      }
      if (!before.supported || !before.client || !before.online) {
        return {
          kind: "error",
          code: "WORKSPACE_BOARD_UNAVAILABLE",
          message:
            "Connect to this computer with workspace-board support, then retry. Your drafts are retained.",
        };
      }
      if (
        ["createLocalTask", "updateLocalTask", "deleteLocalTask"].includes(request.action.op) &&
        before.localTasksSupported !== true
      ) {
        return {
          kind: "error",
          code: "WORKSPACE_BOARD_UNAVAILABLE",
          message:
            "Local tasks require a newer Amble host. Refresh the board before making changes; your draft is retained.",
        };
      }
      let result: WorkspaceBoardResult;
      try {
        result = await before.client.workspaceBoard(request);
      } catch {
        return {
          kind: "error",
          code: "WORKSPACE_BOARD_UNAVAILABLE",
          message:
            "The connection ended before the board replied. Refresh before making another change; your drafts are retained.",
        };
      }
      const after = owners.read(serverId);
      if (!after.canDevelop) {
        return {
          kind: "error",
          code: "WORKSPACE_BOARD_DENIED",
          message: "Board access ended.",
        };
      }
      if (
        before.client !== after.client ||
        before.authorityKey !== after.authorityKey ||
        before.generation !== after.generation ||
        !after.online ||
        !after.supported
      ) {
        return {
          kind: "error",
          code: "WORKSPACE_BOARD_UNAVAILABLE",
          message:
            "The connection changed before the result arrived. Refresh the board before making another change.",
        };
      }
      return result;
    },
  };
}

/** Device-memory lifetime owned by a retained host surface or the optional provider. */
export class WorkspaceBoardHostModels {
  private models = new Map<string, WorkspaceBoardModel>();
  private authorityKeys = new Map<string, string>();
  private hostIds = new Map<string, string>();
  private listeners = new Set<() => void>();
  private version = 0;
  constructor(private createPorts: (serverId: string) => WorkspaceBoardPorts) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getVersion = () => this.version;
  observeAuthorities() {
    for (const [key, model] of this.models) {
      const serverId = this.hostIds.get(key)!;
      const ports = this.createPorts(serverId);
      if (
        ports.authorized?.() === false ||
        (ports.authorityKey && this.authorityKeys.get(key) !== ports.authorityKey())
      ) {
        model.close();
        this.models.delete(key);
        this.authorityKeys.delete(key);
        this.hostIds.delete(key);
        this.publish();
      }
    }
  }
  private publish() {
    this.version++;
    for (const listener of this.listeners) listener();
  }
  get(serverId: string, projectId: string): WorkspaceBoardModel {
    const key = JSON.stringify([serverId, projectId]);
    let model = this.models.get(key);
    if (!model) {
      const ports = this.createPorts(serverId);
      model = createWorkspaceBoardModel(ports);
      this.models.set(key, model);
      this.hostIds.set(key, serverId);
      this.authorityKeys.set(key, ports.authorityKey?.() ?? "");
    }
    return model;
  }
  forget(serverId: string) {
    let changed = false;
    for (const [key, model] of this.models) {
      if (this.hostIds.get(key) === serverId) {
        model.close();
        this.models.delete(key);
        this.authorityKeys.delete(key);
        this.hostIds.delete(key);
        changed = true;
      }
    }
    if (changed) this.publish();
  }
  retainHosts(serverIds: readonly string[]) {
    for (const [key, model] of this.models) {
      const serverId = this.hostIds.get(key)!;
      if (serverIds.includes(serverId)) continue;
      model.close();
      this.models.delete(key);
      this.authorityKeys.delete(key);
      this.hostIds.delete(key);
      this.publish();
    }
  }
  close() {
    for (const model of this.models.values()) model.close();
    this.models.clear();
    this.authorityKeys.clear();
    this.hostIds.clear();
    this.listeners.clear();
  }
}
