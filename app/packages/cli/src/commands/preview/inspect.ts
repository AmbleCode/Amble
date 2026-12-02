import { inspectPreview, type PreviewInspection } from "@getpaseo/server/app-preview";
import type { Command } from "commander";
import type { CommandOptions, SingleResult } from "../../output/index.js";

export async function runInspect(
  directory: string,
  options: CommandOptions,
  _command: Command,
): Promise<SingleResult<PreviewInspection>> {
  if (options.host) throw new Error("Preview inspection is local-only; --host is not supported");
  return {
    type: "single",
    data: await inspectPreview(directory),
    schema: {
      idField: "rootPath",
      columns: [
        { header: "PROJECT", field: "rootPath" },
        { header: "FRAMEWORK", field: "framework" },
        { header: "PREVIEW", field: "kind" },
        {
          header: "NATIVE TARGETS",
          field: (value) =>
            value.nativeProject.targets.length > 0
              ? value.nativeProject.targets.map((target) => target.platform).join(",")
              : "-",
        },
        { header: "PACKAGE MANAGER", field: "packageManager" },
        { header: "SCRIPT", field: (value) => value.script ?? "-" },
        {
          header: "PROJECT CONFIG",
          field: (value) => (value.hasPaseoConfig ? "existing" : "absent"),
        },
      ],
    },
  };
}
