import { checkPluginDirectory, type PluginAuthorCheck } from "@getpaseo/server/plugin-authoring";
import { resolveCliVersion } from "../../version.js";
import type { SingleResult, CommandOptions } from "../../output/index.js";
import type { Command } from "commander";

export async function runPluginCheckCommand(
  directory: string,
  options?: CommandOptions & { ambleVersion?: string },
  _command?: Command,
): Promise<SingleResult<PluginAuthorCheck>> {
  return {
    type: "single",
    data: await checkPluginDirectory(directory, resolveCliVersion(), {
      productVersion: options?.ambleVersion,
      capabilities: ["teams-storage-v1", "context-links-v1", "chords-v1"],
    }),
    schema: {
      idField: "id",
      columns: [
        { header: "PLUGIN", field: "id", width: 24 },
        { header: "RESULT", field: "status", width: 24 },
        { header: "PREPARATION", field: "preparation", width: 20 },
        { header: "LIMITS", field: (item) => item.limitations.join("; "), width: 100 },
      ],
    },
  };
}
