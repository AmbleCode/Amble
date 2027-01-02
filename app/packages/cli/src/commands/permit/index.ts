// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Command } from "commander";
import { runLsCommand } from "./ls.js";
import { runAllowCommand } from "./allow.js";
import { runDenyCommand } from "./deny.js";
import { runPreapprovedCommand } from "./preapproved.js";
import { permitRules } from "./rules.js";
import { withOutput } from "../../output/index.js";
import { addJsonAndDaemonHostOptions } from "../../utils/command-options.js";

export function createPermitCommand(): Command {
  const permit = new Command("permit").description("Manage permission requests");

  addJsonAndDaemonHostOptions(
    permit.command("ls").description("List all pending permissions"),
  ).action(withOutput(runLsCommand));

  addJsonAndDaemonHostOptions(
    permit
      .command("allow")
      .description("Allow a permission request")
      .argument("<agent>", "Agent ID (or prefix)")
      .argument("[req_id]", "Permission request ID or unique prefix (optional if --all)")
      .option("--all", "Allow all pending permissions for this agent")
      .option("--input <json>", "Modified input parameters (JSON)"),
  ).action(withOutput(runAllowCommand));

  addJsonAndDaemonHostOptions(
    permit
      .command("deny")
      .description("Deny a permission request")
      .argument("<agent>", "Agent ID (or prefix)")
      .argument("[req_id]", "Permission request ID or unique prefix (optional if --all)")
      .option("--all", "Deny all pending permissions for this agent")
      .option("--message <msg>", "Denial reason message")
      .option("--interrupt", "Stop agent after denial"),
  ).action(withOutput(runDenyCommand));

  addJsonAndDaemonHostOptions(
    permit
      .command("preapproved")
      .description("Run a chat on pre-approved actions only: anything else is skipped and listed")
      .argument("<agent>", "Agent ID")
      .argument("[action]", "on, off or status (default status)"),
  ).action(withOutput(runPreapprovedCommand));
  const rules = permit.command("rules").description("Per-tool approval rules (allow, ask, deny)");
  addJsonAndDaemonHostOptions(
    rules
      .command("ls", { isDefault: true })
      .description("List the rules and prompts that can be saved"),
  ).action(withOutput(permitRules.list));
  addJsonAndDaemonHostOptions(
    rules
      .command("set")
      .description("Add or change a rule, e.g. permit rules set 'send_email(to=*@x.example)' deny")
      .argument("<rule>", "Tool name or glob, optionally tool(argument=glob)")
      .argument("<verb>", "allow, ask or deny"),
  ).action(withOutput(permitRules.set));
  addJsonAndDaemonHostOptions(
    rules.command("rm").description("Remove a rule").argument("<rule>", "The rule as written"),
  ).action(withOutput(permitRules.remove));

  addJsonAndDaemonHostOptions(
    permit
      .command("test")
      .description("Preview what the rules would do for one call. Runs and saves nothing")
      .argument("<tool>", "Tool name as the agent calls it")
      .option("--args <json>", "The call's arguments as a JSON object"),
  ).action(withOutput(permitRules.test));

  addJsonAndDaemonHostOptions(
    permit
      .command("save-rule")
      .description("Save an allow rule from a prompt that already ended, for next time")
      .argument("<agent>", "Agent ID")
      .argument("<req_id>", "The ended permission request ID"),
  ).action(withOutput(permitRules.saveExpired));

  return permit;
}
