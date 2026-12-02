import { open } from "node:fs/promises";
import { join } from "node:path";
import { writeJsonFileAtomic } from "../../../../server/atomic-file.js";
import { HarnessExperimentService } from "./service.js";

export function createHarnessExperimentService(
  home: string,
  getProject: ConstructorParameters<typeof HarnessExperimentService>[0]["getProject"],
): HarnessExperimentService {
  const file = join(home, "harness-experiments.json");
  return new HarnessExperimentService({
    getProject,
    read: async () => {
      try {
        const handle = await open(file, "r");
        try {
          if ((await handle.stat()).size > 1_048_576) return null;
          return JSON.parse(await handle.readFile("utf8")) as unknown;
        } finally {
          await handle.close();
        }
      } catch (error) {
        if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT")
          return null;
        throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE", { cause: error });
      }
    },
    write: (state) => {
      if (Buffer.byteLength(JSON.stringify(state, null, 2), "utf8") > 1_048_576)
        throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
      return writeJsonFileAtomic(file, state);
    },
  });
}
