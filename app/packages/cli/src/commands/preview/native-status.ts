import {
  createSystemNativeHostOperations,
  inspectNativeProjectStructure,
  inspectNativeToolchains,
  type NativeAppPreviewStatus,
  type NativeHostOperations,
} from "@getpaseo/server/native-app-preview";
import type { Command } from "commander";
import type { CommandOptions, SingleResult } from "../../output/index.js";

export async function collectNativeStatus(
  directory: string,
  operations: NativeHostOperations,
): Promise<NativeAppPreviewStatus> {
  const project = await inspectNativeProjectStructure(directory, {
    detectApplePlatforms: true,
  });
  return {
    ...project,
    toolchains: await inspectNativeToolchains(project, operations),
  };
}

export async function runNativeStatus(
  directory: string,
  options: CommandOptions,
  _command: Command,
): Promise<SingleResult<NativeAppPreviewStatus>> {
  if (options.host)
    throw new Error("Native preview inspection is local-only; --host is not supported");
  return {
    type: "single",
    data: await collectNativeStatus(directory, createSystemNativeHostOperations()),
    schema: {
      idField: "rootPath",
      columns: [
        { header: "PROJECT", field: "rootPath" },
        {
          header: "NATIVE TARGETS",
          field: (value) =>
            value.targets.length > 0
              ? value.targets
                  .map((target) => `${target.platform}: ${target.displayName}`)
                  .join(", ")
              : "none",
        },
        {
          header: "TOOLCHAINS",
          field: (value) =>
            value.toolchains.length > 0
              ? value.toolchains
                  .map((toolchain) => `${toolchain.platform}: ${toolchain.status}`)
                  .join(", ")
              : "not required",
        },
        {
          header: "NEXT ACTION",
          field: (value) => value.toolchains.flatMap((entry) => entry.actions)[0]?.label ?? "Ready",
        },
      ],
    },
  };
}
