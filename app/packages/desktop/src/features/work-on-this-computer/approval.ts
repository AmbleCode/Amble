// What the laptop shows in its own native approval dialog. Built from the exact typed request
// that will run, never from text another computer sent for display.
import type {
  CrossHostComputerClass,
  CrossHostComputerOperation,
} from "@getpaseo/protocol/cross-host-computer";

export const WORK_APPROVAL_BUTTONS = [
  "Allow once",
  "Allow for this chat",
  "Don't ask again for this computer",
  "Deny",
] as const;

export const WORK_APPROVAL_DENY_INDEX = 3;

/** For an agent that is not the owner's own: nothing can be remembered. */
export const WORK_APPROVAL_ONCE_BUTTONS = ["Allow once", "Deny"] as const;

export interface WorkApprovalPrompt {
  title: string;
  message: string;
  detail: string;
  buttons: string[];
  defaultId: number;
  cancelId: number;
  noLink: true;
}

export function workClassLabel(klass: CrossHostComputerClass): string {
  switch (klass) {
    case "read":
      return "read files";
    case "change":
      return "change files";
    case "command":
      return "run commands";
  }
}

function clipPreview(text: string, max = 2000): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… (${text.length - max} more characters)`;
}

export function describeWorkOperation(operation: CrossHostComputerOperation): string {
  switch (operation.kind) {
    case "read_file":
      return `Read file: ${operation.path}`;
    case "write_file":
      return `Write file: ${operation.path}\n\nContent:\n${clipPreview(operation.content)}`;
    case "edit_file":
      return `Edit file: ${operation.path}\n\nReplace:\n${clipPreview(
        operation.oldText,
        1000,
      )}\n\nWith:\n${clipPreview(operation.newText, 1000)}`;
    case "list_files":
      return `List folder: ${operation.path}`;
    case "search_files":
      return `Search folder: ${operation.path}\nQuery: ${operation.query}`;
    case "run_command":
      return `Run command:\n${operation.command}${
        operation.cwd ? `\n\nWorking folder: ${operation.cwd}` : ""
      }${operation.timeoutMs ? `\nTimeout: ${Math.round(operation.timeoutMs / 1000)}s` : ""}`;
  }
}

export function workApprovalPrompt(input: {
  computerLabel: string;
  agentId?: string;
  agentLabel?: string;
  firstUse?: boolean;
  askEveryTime?: boolean;
  operation: CrossHostComputerOperation;
  class: CrossHostComputerClass;
}): WorkApprovalPrompt {
  const computer = input.computerLabel.trim() || "That computer";
  const agent = input.agentLabel?.trim() || input.agentId?.trim() || "An agent";
  const action = describeWorkOperation(input.operation);
  return {
    title:
      input.firstUse && !input.askEveryTime
        ? "First use: allow this agent on this computer?"
        : "Amble",
    message:
      input.firstUse && !input.askEveryTime
        ? `Allow ${agent} on ${computer} to work on this computer?`
        : `Allow ${computer} to work on this computer?`,
    detail: [
      ...(input.firstUse && !input.askEveryTime
        ? [
            `First use by ${agent} (${input.agentId ?? "unknown agent"}) on ${computer}.`,
            "Choose once, for this chat, or remember the permission for this computer. You can change each agent in Settings later.",
            "",
          ]
        : []),
      ...(input.askEveryTime
        ? [
            "This may not be your own agent: a shared-chat guest or a limited device may be driving it, or that computer runs an older Amble that cannot say. Your saved permissions do not apply.",
            "",
          ]
        : []),
      `Asked by: ${computer}`,
      `Agent: ${agent}${input.agentLabel && input.agentId ? ` (${input.agentId})` : ""}`,
      `Permission: allow this agent to ${workClassLabel(input.class)} on this computer`,
      input.class === "command"
        ? "Running commands can also read and change files on this computer."
        : "It can do anything you can do in a terminal here.",
      "",
      action,
      "",
      "Allow once runs only this exact request. Any other request asks again. Deny leaves the chat running.",
    ].join("\n"),
    ...(input.askEveryTime
      ? { buttons: [...WORK_APPROVAL_ONCE_BUTTONS], defaultId: 1, cancelId: 1 }
      : {
          buttons: [...WORK_APPROVAL_BUTTONS],
          defaultId: WORK_APPROVAL_DENY_INDEX,
          cancelId: WORK_APPROVAL_DENY_INDEX,
        }),
    noLink: true,
  };
}
