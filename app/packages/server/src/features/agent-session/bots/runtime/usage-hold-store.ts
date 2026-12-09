import path from "node:path";
import { z } from "zod";
import {
  copyAside,
  readJsonFileTolerant,
  writeJsonFileAtomic,
} from "../../../routing/amble-routing/index.js";
import type { BotsUsageHoldStore, PersistedBotsUsageHold } from "./usage-hold.js";

const CURRENT_SCHEMA = 1;

const Hold = z.object({
  agentId: z.string().min(1),
  kind: z.enum(["usage", "rate"]),
  provider: z.string().min(1),
  model: z.string().nullable(),
  failures: z.number().int().positive(),
  resumesAt: z.number().finite(),
  resetKnown: z.boolean(),
});
const State = z.object({ schemaVersion: z.literal(CURRENT_SCHEMA), holds: z.array(Hold) });
const VersionOnly = z.object({ schemaVersion: z.number() });

/**
 * `bots-usage-holds.json` in the Amble home: which Bots have background wakes paused for a usage
 * or rate limit, and until when. Only provider ids, model names and times; no provider text or
 * credential. A damaged file is copied aside, and a newer version's file is never overwritten.
 */
export class FileBotsUsageHoldStore implements BotsUsageHoldStore {
  private readonly file: string;
  private persistDisabled = false;

  constructor(
    home: string,
    private readonly now: () => number = Date.now,
  ) {
    this.file = path.join(home, "bots-usage-holds.json");
  }

  load(): PersistedBotsUsageHold[] {
    const read = readJsonFileTolerant(this.file);
    if (read.kind === "missing") return [];
    if (read.kind === "ok") {
      const version = VersionOnly.safeParse(read.value);
      if (version.success && version.data.schemaVersion > CURRENT_SCHEMA) {
        this.persistDisabled = true;
        return [];
      }
      const parsed = State.safeParse(read.value);
      if (parsed.success) return parsed.data.holds;
    }
    if (copyAside(this.file, this.now()) === null) this.persistDisabled = true;
    return [];
  }

  save(holds: readonly PersistedBotsUsageHold[]): void {
    if (this.persistDisabled) return;
    writeJsonFileAtomic(this.file, { schemaVersion: CURRENT_SCHEMA, holds });
  }
}
