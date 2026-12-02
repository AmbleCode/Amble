import { configurePreview, inspectPreviewLaunch } from "@getpaseo/server/app-preview";
import type { Command } from "commander";
import type { CommandOptions, SingleResult } from "../../output/index.js";

interface PlanOptions extends CommandOptions {
  port?: string;
}

interface PlanOutput {
  directory: string;
  plan: Awaited<ReturnType<typeof inspectPreviewLaunch>>;
}

export async function runConfigure(
  directory: string,
  options: PlanOptions,
  _command: Command,
): Promise<SingleResult<Awaited<ReturnType<typeof configurePreview>>>> {
  if (options.host) throw new Error("Preview configuration is local-only; --host is not supported");
  return {
    type: "single",
    data: await configurePreview(directory, Number(options.port)),
    schema: { idField: "configPath", columns: [{ header: "CREATED", field: "configPath" }] },
  };
}

export async function runPlan(
  directory: string,
  options: PlanOptions,
  _command: Command,
): Promise<SingleResult<PlanOutput>> {
  if (options.host) throw new Error("Preview planning is local-only; --host is not supported");
  const plan = await inspectPreviewLaunch(directory, Number(options.port));
  return {
    type: "single",
    data: { directory, plan },
    schema: {
      idField: "directory",
      columns: [
        { header: "PLAN", field: (value) => value.plan.status },
        {
          header: "DETAIL",
          field: (value) =>
            value.plan.status === "ready" ? value.plan.scripts.preview.command : value.plan.reason,
        },
      ],
    },
  };
}
