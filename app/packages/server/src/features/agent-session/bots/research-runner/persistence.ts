import { createHash } from "node:crypto";
import { lstat, mkdir, open, readdir } from "node:fs/promises";
import path from "node:path";
import { BotsResearchRunnerError } from "./contracts.js";

/** Bounded admission tombstones contain no prompts, sources, credentials or model output. */
export class FileBotsResearchAdmissions {
  constructor(private readonly directory: string) {}
  async reserve(ownerId: string, runId: string): Promise<void> {
    if (!ownerId || ownerId.length > 512 || !/^[a-f0-9-]{36}$/i.test(runId))
      throw new BotsResearchRunnerError("SONG_RESEARCH_DENIED");
    const owner = path.join(this.directory, createHash("sha256").update(ownerId).digest("hex"));
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const rootStat = await lstat(this.directory);
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error();
      await mkdir(owner, { recursive: true, mode: 0o700 });
      const stat = await lstat(owner);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error();
      if ((await readdir(owner)).length >= 512)
        throw new BotsResearchRunnerError("SONG_RESEARCH_LIMIT");
      const file = path.join(owner, `${createHash("sha256").update(runId).digest("hex")}.run`);
      const handle = await open(file, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "EEXIST")
          throw new BotsResearchRunnerError("SONG_RESEARCH_RUN_ALREADY_USED");
        throw error;
      });
      try {
        await handle.writeFile("1\n");
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (error instanceof BotsResearchRunnerError) throw error;
      throw new BotsResearchRunnerError("SONG_RESEARCH_UNAVAILABLE");
    }
  }
}
