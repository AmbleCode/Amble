import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

/**
 * Whether Amble adds its own approval cards and checks to the owner's agents on a computer where
 * nobody has chosen. Off matches upstream Paseo (owner, 2026-12-31, ADR-0487).
 */
export const AMBLE_PERMISSIONS_DEFAULT_ON = false;

const RecordSchema = z.object({ on: z.boolean() });

export class AmblePermissionsStore {
  private value = AMBLE_PERMISSIONS_DEFAULT_ON;

  constructor(private readonly directory: string) {}

  private get file(): string {
    return path.join(this.directory, "amble-permissions.json");
  }

  async load(): Promise<void> {
    try {
      this.value = RecordSchema.parse(JSON.parse(await readFile(this.file, "utf8"))).on;
    } catch (error) {
      // A file that is there but cannot be read keeps the protections.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.value = true;
    }
  }

  get on(): boolean {
    return this.value;
  }

  async set(on: boolean): Promise<void> {
    // Held in memory first, so it takes effect at the very next action.
    this.value = on;
    await mkdir(this.directory, { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify({ on }), { mode: 0o600 });
    await rename(temporary, this.file);
  }
}

type GatesOff = (agentId: string) => Promise<boolean>;
let gatesOff: GatesOff | null = null;

/** Set once by the daemon: true only for an owner's own agent while Amble permissions are off. */
export function setAmbleGatesOff(resolver: GatesOff | null): void {
  gatesOff = resolver;
}

/** Whether to leave out Amble's own checks for this agent. Anything unknown keeps them. */
export async function ambleGatesOff(agentId: string | null | undefined): Promise<boolean> {
  if (!gatesOff || !agentId) return false;
  try {
    return await gatesOff(agentId);
  } catch {
    return false;
  }
}

let launchOff: (agentId: string) => boolean = () => false;

/** Set once by the daemon: the switch, for a session being launched before its agent is live. */
export function setAmbleOffAtLaunch(resolver: (agentId: string) => boolean): void {
  launchOff = resolver;
}

export function ambleOffAtLaunch(agentId: string | null | undefined): boolean {
  return !!agentId && launchOff(agentId);
}

let switchOff: () => boolean = () => false;

/** Set once by the daemon: the switch alone, for choices made before a chat exists. */
export function setAmbleSwitchOff(resolver: () => boolean): void {
  switchOff = resolver;
}

export function ambleSwitchOff(): boolean {
  return switchOff();
}

let ownAgent: GatesOff | null = null;

/** Set once by the daemon: whether an agent is the owner's own, whatever the switch says. */
export function setAmbleOwnAgent(resolver: GatesOff | null): void {
  ownAgent = resolver;
}

/** Whether only the owner has steered this agent. Anything unknown is not the owner's. */
export async function isAmbleOwnAgent(agentId: string): Promise<boolean> {
  try {
    return (await ownAgent?.(agentId)) === true;
  } catch {
    return false;
  }
}

/**
 * Whether an agent caller may act above the mode ceiling Amble adds for helpers and other agents.
 * An agent's ceiling on itself is Paseo's and is never lifted.
 */
export async function ambleCeilingLifted(
  actor: { kind: string; callerAgentId?: string } | undefined,
  targetAgentId?: string,
): Promise<boolean> {
  // A missing actor is left for the guard itself to refuse.
  if (actor?.kind !== "agent" || targetAgentId === actor.callerAgentId) return false;
  if (!(await ambleGatesOff(actor.callerAgentId))) return false;
  return targetAgentId === undefined || (await ambleGatesOff(targetAgentId));
}

/** A provider hook that does nothing while Amble permissions are off for its agent. */
export function unlessAmbleOff<A extends unknown[], R>(
  agentId: () => string | null | undefined,
  hook: (...args: A) => Promise<R>,
): (...args: A) => Promise<R | Record<string, never>> {
  return async (...args) => ((await ambleGatesOff(agentId())) ? {} : hook(...args));
}
