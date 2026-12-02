import { Command } from "commander";
import { withOutput } from "../../output/index.js";
import { addJsonOption, addLocalDaemonOptions } from "../../utils/command-options.js";
import { addMigrateHomeOptions, runMigrateHomeCommand } from "./home.js";

export function createMigrateCommand(): Command {
  const migrate = new Command("migrate").description(
    "Import data from a previous coding-agent app",
  );

  const home = addJsonOption(addLocalDaemonOptions(migrate.command("home")));
  addMigrateHomeOptions(home).action(withOutput(runMigrateHomeCommand));

  return migrate;
}
