import { Command } from "commander";
import { addDaemonHostOption, withGlobalOptions } from "../utils/command-options.js";
import type { InteractiveDependencies, InteractiveOptions } from "./contracts.js";
import { runInteractive } from "./session.js";

export type { InteractiveDependencies, InteractiveOptions } from "./contracts.js";
export { Terminal } from "./terminal.js";
export { runInteractive } from "./session.js";

export function createChatCommand(dependencies: InteractiveDependencies): Command {
  return addDaemonHostOption(new Command("chat"))
    .description("Open interactive chat with projects, sessions, and slash commands")
    .argument("[prompt]", "First task (optional)")
    .option("--resume <id>", "Resume an existing conversation")
    .option("-c, --continue", "Continue the most recent conversation in this project")
    .option("--all", "Include other projects in the session picker")
    .option("--cwd <path>", "Project directory on the selected computer")
    .option("--workspace <id>", "Start in an existing workspace")
    .option("--provider <provider>", "Provider or provider/model for a new conversation")
    .option("--model <model>", "Model for a new conversation")
    .option("--thinking <id>", "Thinking option for a new conversation")
    .option("--mode <mode>", "Provider mode for a new conversation")
    .action(
      withGlobalOptions((prompt: string | undefined, options: InteractiveOptions) =>
        runInteractive(prompt, options, dependencies),
      ),
    );
}

export function createResumeCommand(dependencies: InteractiveDependencies): Command {
  return addDaemonHostOption(new Command("resume"))
    .description("Search and resume a conversation in the terminal")
    .argument("[id]", "Agent ID or prefix; omit to open the picker")
    .option("--all", "Include conversations from other projects")
    .option("--cwd <path>", "Project directory to search")
    .action(
      withGlobalOptions(async (id: string | undefined, options: InteractiveOptions) => {
        await runInteractive(undefined, { ...options, resume: id, pickSession: !id }, dependencies);
      }),
    );
}
