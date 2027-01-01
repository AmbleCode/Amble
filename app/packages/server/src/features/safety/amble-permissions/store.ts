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

/** A provider hook that does nothing while Amble permissions are off for its agent. */
export function unlessAmbleOff<A extends unknown[], R>(
  agentId: () => string | null | undefined,
  hook: (...args: A) => Promise<R>,
): (...args: A) => Promise<R | Record<string, never>> {
  return async (...args) => ((await ambleGatesOff(agentId())) ? {} : hook(...args));
}
