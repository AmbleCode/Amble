import { randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";

const Store = z
  .object({ version: z.literal(1), teamIds: z.array(z.string().min(1).max(128)).max(32) })
  .strict();

/** Kept apart from the strict legacy TeamFile so rollback keeps ordinary teams usable. */
export class TeamBuildDownloads {
  private readonly file: string;
  private ids = new Set<string>();
  constructor(home: string) {
    this.file = path.join(home, "client-preview-team-downloads.json");
    if (existsSync(this.file)) {
      try {
        if (statSync(this.file).size > 8192) throw new Error("TEAM_STORAGE_DENIED");
        this.ids = new Set(Store.parse(JSON.parse(readFileSync(this.file, "utf8"))).teamIds);
      } catch {
        throw new Error("TEAM_STORAGE_DENIED");
      }
    }
  }
  allows(teamId: string): boolean {
    return this.ids.has(teamId);
  }
  set(teamId: string, enabled: boolean): void {
    const next = new Set(this.ids);
    if (enabled) next.add(teamId);
    else next.delete(teamId);
    const encoded = JSON.stringify(Store.parse({ version: 1, teamIds: [...next] }));
    mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, encoded, { mode: 0o600 });
      chmodSync(temporary, 0o600);
      renameSync(temporary, this.file);
      this.ids = next;
    } finally {
      rmSync(temporary, { force: true });
    }
  }
}
