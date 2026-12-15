import { posix } from "node:path";
import { resolveDefaultTerminalShell } from "../../../terminal/default-terminal-shell.js";

interface WorkspaceScriptInput {
  command: string;
  service: boolean;
  platform?: NodeJS.Platform;
  shell?: string;
}

export function workspaceScriptInput({
  command,
  service,
  platform = process.platform,
  shell = resolveDefaultTerminalShell({ platform }),
}: WorkspaceScriptInput): string {
  // Everything stays on one line: queued terminal input can be consumed by the command.
  if (platform === "win32") {
    // cmd's exit without an argument preserves the preceding command's exit code.
    return service ? `${command} & exit\r` : `${command}\r`;
  }
  const trimmed = command.replace(/[\s;]+$/, "");
  // A command left in the background has no end to wait for.
  if (!trimmed || /(^|[^&])&$/.test(trimmed)) return `${command}\r`;
  // A service owns its shell, so the shell ends with it and keeps its exit code.
  if (service) return `${trimmed}; exit\r`;
  // A script's shell is reused. zsh already reports each command through our shell
  // integration; other shells report the finish in the same OSC 633 form.
  const name = posix.basename(shell);
  if (name === "zsh") return `${command}\r`;
  const status = name === "fish" ? "$status" : '"$?"';
  return `${trimmed}; printf '\\033]633;D;%s\\007' ${status}\r`;
}
