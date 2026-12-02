import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { LaunchWebSetup } from "./web-connection.js";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import { resolveWebToolLaunch } from "./web-tool-launch.js";

/** Compose the existing terminal owner, retaining its input and subscription gates. */
export function createWebSetupLauncher(
  terminals: Pick<TerminalManager, "createTerminal" | "killTerminal">,
  workspaceForCwd: (cwd: string) => Promise<string | null>,
  toolEnv: Record<string, string | undefined>,
  allowed: () => boolean,
): LaunchWebSetup {
  return async (input) => {
    const workspaceId = await workspaceForCwd(input.projectCwd);
    if (!allowed())
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.webSetupDenied,
        "Provider setup access changed.",
      );
    if (!workspaceId)
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.notReady,
        "Open this project in a workspace before connecting a hosting provider.",
      );
    const env = Object.fromEntries(
      Object.entries({
        PATH: toolEnv.PATH,
        Path: toolEnv.Path ?? toolEnv.PATH,
        ...input.env,
      }).map(([key, value]) => [key, value ?? ""]),
    );
    const launch = resolveWebToolLaunch(input.command, { ...toolEnv, ...env });
    const terminal = await terminals.createTerminal({
      cwd: input.cwd,
      workspaceId,
      name: input.name,
      command: launch.command,
      args: [...launch.args, ...input.args],
      env: { ...env, PATH: launch.env.PATH, Path: launch.env.Path },
    });
    return {
      terminalId: terminal.id,
      cancel: () => terminals.killTerminal(terminal.id),
      onExit: (listener) => {
        const existing = terminal.getExitInfo();
        if (existing) {
          listener(existing.exitCode);
          return () => {};
        }
        return terminal.onExit((info) => listener(info.exitCode));
      },
    };
  };
}
