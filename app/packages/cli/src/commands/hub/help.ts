// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Command } from "commander";

const resolutionHelp =
  "\nHub origin precedence: command origin/--hub, AMBLE_HUB_URL (or PASEO_HUB_URL), then the active stored login. With none of these no Hub is contacted.\nCredential precedence: --api-key, PASEO_HUB_API_KEY, then a stored login for the exact resolved origin.\n";

export function addHubResolutionHelp(command: Command): Command {
  return command.addHelpText("after", resolutionHelp);
}
