import type { EnvironmentScope } from "@getpaseo/protocol/workspace-environments";
import { WorkspaceEnvironmentsModel } from "./model";

interface Entry {
  serverId: string;
  scope: EnvironmentScope;
  model: WorkspaceEnvironmentsModel;
  allowed: boolean;
}
const createDetachedModel = (scope: EnvironmentScope) =>
  new WorkspaceEnvironmentsModel({
    scope,
    client: {
      request: async () => {
        throw { code: "ENVIRONMENT_DISPOSED" };
      },
    },
    openConnection: () => {
      throw { code: "ENVIRONMENT_DISPOSED" };
    },
  });

/** Provider-owned draft cache. No runtime/client/component port is retained after detach or revocation. */
export class WorkspaceEnvironmentsHostModels {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private revision = 0;
  private hostsSignature = "";
  constructor(
    private readonly ports: {
      hostIds(): ReadonlySet<string>;
      authorized(serverId: string, scope: EnvironmentScope): boolean;
    },
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getRevision = () => this.revision;
  private changed() {
    ++this.revision;
    for (const listener of this.listeners) listener();
  }

  get(serverId: string, scope: EnvironmentScope): WorkspaceEnvironmentsModel {
    const key = JSON.stringify([serverId, scope.projectId, scope.workspaceId]);
    const found = this.entries.get(key);
    if (found) return found.model;
    const model = createDetachedModel(scope);
    const allowed = this.ports.authorized(serverId, scope);
    if (!allowed) model.revokeAccess();
    // Removed/unknown computers never repopulate the retained cache during a stale render.
    if (this.ports.hostIds().has(serverId))
      this.entries.set(key, { serverId, scope: { ...scope }, model, allowed });
    return model;
  }

  synchronize(): void {
    const hosts = this.ports.hostIds();
    const signature = JSON.stringify([...hosts].sort());
    let changed = signature !== this.hostsSignature;
    this.hostsSignature = signature;
    for (const [key, entry] of this.entries) {
      if (!hosts.has(entry.serverId)) {
        entry.model.revokeAccess();
        entry.model.dispose();
        this.entries.delete(key);
        changed = true;
      } else {
        const allowed = this.ports.authorized(entry.serverId, entry.scope);
        if (allowed !== entry.allowed) {
          entry.allowed = allowed;
          if (!allowed) entry.model.revokeAccess();
          changed = true;
        }
      }
    }
    if (changed) this.changed();
  }

  dispose(): void {
    for (const entry of this.entries.values()) {
      entry.model.revokeAccess();
      entry.model.dispose();
    }
    this.entries.clear();
    this.changed();
  }
}
