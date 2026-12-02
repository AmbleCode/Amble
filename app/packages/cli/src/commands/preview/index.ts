import { Command } from "commander";
import { withOutput } from "../../output/index.js";
import { addJsonOption } from "../../utils/command-options.js";
import { runInspect } from "./inspect.js";
import { runNativeStatus } from "./native-status.js";
import { runConfigure, runPlan } from "./plan.js";
import { runServe } from "./serve.js";

export function createPreviewCommand(): Command {
  const preview = new Command("preview").description(
    "Inspect, configure and serve Amble app previews",
  );
  addJsonOption(
    preview.command("inspect").argument("[path]", "Local project directory", "."),
  ).action(withOutput(runInspect));
  addJsonOption(
    preview
      .command("native-status")
      .description("Inspect native project targets and local simulator toolchains without building")
      .argument("[path]", "Local project directory", "."),
  ).action(withOutput(runNativeStatus));
  addJsonOption(
    preview
      .command("plan")
      .description(
        "Propose a preview service configuration without writing or launching it (use --json)",
      )
      .argument("[path]", "Local project directory", ".")
      .requiredOption("--port <port>", "Explicit application and service proxy port"),
  ).action(withOutput(runPlan));
  addJsonOption(
    preview
      .command("configure")
      .description(
        "Create a new amble.json or paseo.json preview service; never overwrite or launch",
      )
      .argument("[path]", "Local project directory", ".")
      .requiredOption("--port <port>", "Explicit application and service proxy port"),
  ).action(withOutput(runConfigure));
  preview
    .command("serve")
    .description("Serve static app assets on loopback using the workspace service lifecycle")
    .argument("[path]", "Static app directory", ".")
    .requiredOption("--port <port>", "Local application port")
    .action(runServe);
  return preview;
}
