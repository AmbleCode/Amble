// Persisted switch and saved "don't ask again for this computer" class grants, one record per
// paired computer on the laptop. The switch off clears every saved class for that computer.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  CROSS_HOST_COMPUTER_CLASSES,
  type CrossHostComputerClass,
} from "@getpaseo/protocol/cross-host-computer";

export interface WorkComputerClassGrants {
  read: boolean;
  change: boolean;
  command: boolean;
}

export interface WorkComputerAgentRecord {
  agentId: string;
  label?: string;
  /** `inherit` asks through the computer's saved class grants; `allow` trusts this agent; `deny` blocks it. */
  mode: "inherit" | "allow" | "deny";
  updatedAt: number;
}

export interface WorkComputerHostRecord {
  serverId: string;
  label?: string;
  enabled: boolean;
  classes: WorkComputerClassGrants;
  /** Per-agent overrides under this computer's switch, keyed by the agent id on the other computer. */
  agents: Record<string, WorkComputerAgentRecord>;
  updatedAt: number;
}

export interface WorkComputerStoreState {
  version: 1;
  computerId: string;
  hosts: Record<string, WorkComputerHostRecord>;
}

const emptyClasses = (): WorkComputerClassGrants => ({
  read: false,
  change: false,
  command: false,
});

const validAgentMode = (value: unknown): WorkComputerAgentRecord["mode"] =>
  value === "allow" || value === "deny" ? value : "inherit";

const validClasses = (classes: unknown): WorkComputerClassGrants => {
  const record = (classes && typeof classes === "object" ? classes : {}) as Record<string, unknown>;
  return {
    read: record.read === true,
    change: record.change === true,
    command: record.command === true,
  };
};

const cloneAgents = (
  agents: Record<string, WorkComputerAgentRecord>,
): Record<string, WorkComputerAgentRecord> =>
  Object.fromEntries(Object.entries(agents).map(([agentId, record]) => [agentId, { ...record }]));

const validAgents = (value: unknown): Record<string, WorkComputerAgentRecord> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const records: Record<string, WorkComputerAgentRecord> = {};
  for (const [agentId, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!agentId || agentId.length > 500 || !entry || typeof entry !== "object") continue;
    const record = entry as Partial<WorkComputerAgentRecord>;
    records[agentId] = {
      agentId,
      ...(typeof record.label === "string" && record.label.trim()
        ? { label: record.label.trim().slice(0, 120) }
        : {}),
      mode: validAgentMode(record.mode),
      updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
    };
  }
  return records;
};

export class WorkOnThisComputerStore {
  private state: WorkComputerStoreState;
  private loaded = false;

  constructor(private readonly filePath: string) {
    this.state = { version: 1, computerId: randomUUID(), hosts: {} };
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = JSON.parse(
        fs.readFileSync(this.filePath, "utf8"),
      ) as Partial<WorkComputerStoreState>;
      const hosts: Record<string, WorkComputerHostRecord> = {};
      if (raw && typeof raw === "object" && raw.hosts && typeof raw.hosts === "object") {
        for (const [serverId, value] of Object.entries(raw.hosts)) {
          if (!value || typeof value !== "object") continue;
          const record = value as Partial<WorkComputerHostRecord>;
          const enabled = record.enabled === true;
          hosts[serverId] = {
            serverId,
            ...(typeof record.label === "string" && record.label.trim()
              ? { label: record.label.trim() }
              : {}),
            enabled,
            classes: enabled ? validClasses(record.classes) : emptyClasses(),
            agents: validAgents(record.agents),
            updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
          };
        }
      }
      this.state = {
        version: 1,
        computerId:
          typeof raw?.computerId === "string" && raw.computerId.trim()
            ? raw.computerId
            : randomUUID(),
        hosts,
      };
    } catch {
      // Missing or unreadable file starts off, with a fresh computer id.
      this.state = { version: 1, computerId: randomUUID(), hosts: {} };
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(this.state, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temp, this.filePath);
  }

  get computerId(): string {
    this.load();
    return this.state.computerId;
  }

  get(serverId: string): WorkComputerHostRecord {
    this.load();
    const existing = this.state.hosts[serverId];
    if (existing)
      return {
        ...existing,
        classes: { ...existing.classes },
        agents: cloneAgents(existing.agents),
      };
    return {
      serverId,
      enabled: false,
      classes: emptyClasses(),
      agents: {},
      updatedAt: 0,
    };
  }

  setEnabled(
    serverId: string,
    label: string | undefined,
    enabled: boolean,
  ): WorkComputerHostRecord {
    this.load();
    const current = this.get(serverId);
    const resetAgents = enabled
      ? current.agents
      : Object.fromEntries(
          Object.entries(current.agents).map(([agentId, record]) => [
            agentId,
            { ...record, mode: "inherit" as const },
          ]),
        );
    const next: WorkComputerHostRecord = {
      serverId,
      ...(label?.trim()
        ? { label: label.trim().slice(0, 120) }
        : current.label
          ? { label: current.label }
          : {}),
      enabled,
      classes: enabled ? { ...current.classes } : emptyClasses(),
      agents: resetAgents,
      updatedAt: Date.now(),
    };
    this.state.hosts[serverId] = next;
    this.save();
    return {
      ...next,
      classes: { ...next.classes },
      agents: cloneAgents(next.agents),
    };
  }

  setClass(
    serverId: string,
    klass: CrossHostComputerClass,
    enabled: boolean,
  ): WorkComputerHostRecord {
    this.load();
    if (!(CROSS_HOST_COMPUTER_CLASSES as readonly string[]).includes(klass)) {
      throw new Error("Invalid class");
    }
    const current = this.get(serverId);
    if (!current.enabled) return current;
    const next: WorkComputerHostRecord = {
      ...current,
      classes: { ...current.classes, [klass]: enabled },
      updatedAt: Date.now(),
    };
    this.state.hosts[serverId] = next;
    this.save();
    return {
      ...next,
      classes: { ...next.classes },
      agents: cloneAgents(next.agents),
    };
  }

  /** Remember an agent that reached for this computer, without changing consent. */
  touchAgent(serverId: string, agentId: string, label?: string): WorkComputerAgentRecord {
    this.load();
    const current = this.get(serverId);
    const existing = current.agents[agentId];
    const trimmed = label?.trim().slice(0, 120);
    const record: WorkComputerAgentRecord = {
      agentId,
      ...(trimmed ? { label: trimmed } : existing?.label ? { label: existing.label } : {}),
      mode: existing?.mode ?? "inherit",
      updatedAt: existing?.updatedAt ?? Date.now(),
    };
    const next: WorkComputerHostRecord = {
      ...current,
      agents: { ...current.agents, [agentId]: record },
    };
    this.state.hosts[serverId] = next;
    this.save();
    return { ...record };
  }

  setAgentMode(
    serverId: string,
    agentId: string,
    mode: WorkComputerAgentRecord["mode"],
    label?: string,
  ): WorkComputerHostRecord {
    this.load();
    if (!agentId || agentId.length > 500) throw new Error("Invalid agent id");
    if (mode !== "inherit" && mode !== "allow" && mode !== "deny") {
      throw new Error("Invalid agent mode");
    }
    const current = this.get(serverId);
    if (!current.enabled) return current;
    const existing = current.agents[agentId];
    const trimmed = label?.trim().slice(0, 120);
    const record: WorkComputerAgentRecord = {
      agentId,
      ...(trimmed ? { label: trimmed } : existing?.label ? { label: existing.label } : {}),
      mode,
      updatedAt: Date.now(),
    };
    const next: WorkComputerHostRecord = {
      ...current,
      agents: { ...current.agents, [agentId]: record },
    };
    this.state.hosts[serverId] = next;
    this.save();
    return {
      ...next,
      classes: { ...next.classes },
      agents: cloneAgents(next.agents),
    };
  }

  forget(serverId: string): boolean {
    this.load();
    if (!(serverId in this.state.hosts)) return false;
    delete this.state.hosts[serverId];
    this.save();
    return true;
  }
}
