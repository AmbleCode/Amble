import type { Command } from "commander";

/** The command name Amble installs. `amble-foundation` and `paseo` remain accepted aliases of the bundled shim. */
export const CLI_NAME = "amble";

const PRODUCT_NAME = "Amble";
const UPSTREAM_NAME = /\bPaseo\b/g;

/** Show the product name in help text without editing each command's description. */
export function brandHelpText(command: Command): void {
  const description = command.description();
  if (description) command.description(description.replace(UPSTREAM_NAME, PRODUCT_NAME));
  for (const option of command.options) {
    if (option.description)
      option.description = option.description.replace(UPSTREAM_NAME, PRODUCT_NAME);
  }
  for (const argument of command.registeredArguments) {
    if (argument.description) {
      argument.description = argument.description.replace(UPSTREAM_NAME, PRODUCT_NAME);
    }
  }
  command.commands.forEach(brandHelpText);
}
