// Work on this computer (#16): Amble tools for an agent whose host has one or more paired
// desktop apps offering to work on their computers. The host broker routes each typed request.
import { z } from "zod";
import {
  CrossHostComputerOperationSchema,
  type CrossHostComputerOperation,
  type CrossHostComputerResult,
} from "@getpaseo/protocol/cross-host-computer";
import type {
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../server/agent/tools/types.js";
import { CrossHostComputerError, type CrossHostComputerBroker } from "./broker.js";

type Register = (
  name: string,
  config: {
    title: string;
    description: string;
    inputSchema: z.ZodType | z.ZodRawShape;
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tool inputs are validated by the catalog before execution.
  handler: (input: any, context: AmbleToolExecutionContext | undefined) => Promise<AmbleToolResult>,
) => void;

const computerField = z
  .string()
  .min(1)
  .max(128)
  .describe("The computer id from list_work_computers");
const pathField = z.string().min(1).max(4096).describe("Absolute path or ~/ path on that computer");

export function registerWorkOnThisComputerTools(
  register: Register,
  port: {
    broker: CrossHostComputerBroker;
    callerAgentId?: string;
    /** Asked on every call; false makes that computer ask whatever it has saved. */
    ownerAgent?: () => boolean | Promise<boolean>;
  },
): void {
  const { broker, callerAgentId } = port;
  const run = async (
    operation: CrossHostComputerOperation,
    computer: string,
    context: AmbleToolExecutionContext | undefined,
  ): Promise<AmbleToolResult> => {
    try {
      const { result, label } = await broker.execute(computer, operation, {
        ...(callerAgentId ? { agentId: callerAgentId } : {}),
        ownerAgent: (await port.ownerAgent?.()) ?? true,
        ...(context?.signal ? { signal: context.signal } : {}),
      });
      const text = describeResult(label, operation, result);
      return {
        content: [{ type: "text", text }],
        structuredContent: {
          status: result.status,
          onComputer: label,
          ...(result.output !== undefined ? { output: result.output } : {}),
          ...(result.message ? { message: result.message } : {}),
        },
        ...(result.status === "ok" ? {} : { isError: true }),
      };
    } catch (error) {
      const message =
        error instanceof CrossHostComputerError ? error.message : "The computer request failed.";
      return {
        content: [{ type: "text", text: message }],
        structuredContent: { status: "failed", message },
        isError: true,
      };
    }
  };

  register(
    "list_work_computers",
    {
      title: "List computers available to work on",
      description:
        "List the laptops/desktop computers that their owner has switched on to let agents on this computer work on them. Each result has a computerId to pass to the work_computer_* tools and its label. If none are listed, no computer is offering to work; tell the person and continue on this computer.",
      inputSchema: z.strictObject({}),
    },
    async () => {
      const computers = broker.listComputers();
      const text =
        computers.length > 0
          ? computers.map((entry) => `${entry.label} (${entry.computerId})`).join("\n")
          : "No computer is offering to work on right now.";
      return { content: [{ type: "text", text }], structuredContent: { computers } };
    },
  );

  register(
    "work_computer_read_file",
    {
      title: "Read a file on another computer",
      description:
        "Read a text file on a computer offering to work (from list_work_computers). The owner of that computer is asked before read files is allowed there unless they already allowed it for this chat/computer. Paths are absolute or ~/ on that computer. Large files are truncated and say so.",
      inputSchema: z.strictObject({ computer: computerField, path: pathField }),
    },
    async ({ computer, path }, context) => run({ kind: "read_file", path }, computer, context),
  );

  register(
    "work_computer_write_file",
    {
      title: "Write a file on another computer",
      description:
        "Create or overwrite a UTF-8 file on a computer offering to work (from list_work_computers). Parent folders are created. The owner of that computer is asked before change files is allowed there unless they already allowed it for this chat/computer.",
      inputSchema: z.strictObject({
        computer: computerField,
        path: pathField,
        content: z.string().max(1_000_000),
      }),
    },
    async ({ computer, path, content }, context) =>
      run({ kind: "write_file", path, content }, computer, context),
  );

  register(
    "work_computer_edit_file",
    {
      title: "Edit a file on another computer",
      description:
        "Replace one exact piece of text in a file on a computer offering to work (from list_work_computers). oldText must occur exactly once. The owner of that computer is asked before change files is allowed there unless they already allowed it for this chat/computer.",
      inputSchema: z.strictObject({
        computer: computerField,
        path: pathField,
        oldText: z.string().min(1).max(500_000),
        newText: z.string().max(1_000_000),
      }),
    },
    async ({ computer, path, oldText, newText }, context) =>
      run({ kind: "edit_file", path, oldText, newText }, computer, context),
  );

  register(
    "work_computer_list_files",
    {
      title: "List a folder on another computer",
      description:
        "List entries in a folder on a computer offering to work (from list_work_computers). The owner of that computer is asked before read files is allowed there unless they already allowed it for this chat/computer.",
      inputSchema: z.strictObject({ computer: computerField, path: pathField }),
    },
    async ({ computer, path }, context) => run({ kind: "list_files", path }, computer, context),
  );

  register(
    "work_computer_search_files",
    {
      title: "Search files on another computer",
      description:
        "Search text files under a folder on a computer offering to work (from list_work_computers) for a literal text query. The owner of that computer is asked before read files is allowed there unless they already allowed it for this chat/computer.",
      inputSchema: z.strictObject({
        computer: computerField,
        path: pathField,
        query: z.string().min(1).max(500),
        caseSensitive: z.boolean().optional(),
      }),
    },
    async ({ computer, path, query, caseSensitive }, context) =>
      run(
        { kind: "search_files", path, query, ...(caseSensitive ? { caseSensitive } : {}) },
        computer,
        context,
      ),
  );

  register(
    "work_computer_run_command",
    {
      title: "Run a command on another computer",
      description:
        "Run a shell command on a computer offering to work (from list_work_computers) with that computer's normal shell (cmd/PowerShell on Windows, sh on macOS/Linux). The owner of that computer is asked before run commands is allowed there unless they already allowed it for this chat/computer. Allowing run commands allows reading and changing files in practice. Output is cut to the tail and says so when truncated. Nothing is retried automatically: an outcome unknown message means it may have run.",
      inputSchema: z.strictObject({
        computer: computerField,
        command: z.string().min(1).max(100_000),
        cwd: pathField.optional(),
        timeoutMs: z.number().int().min(1).max(600_000).optional(),
      }),
    },
    async ({ computer, command, cwd, timeoutMs }, context) =>
      run(
        {
          kind: "run_command",
          command,
          ...(cwd ? { cwd } : {}),
          ...(timeoutMs ? { timeoutMs } : {}),
        },
        computer,
        context,
      ),
  );
}

function describeListFiles(
  prefix: string,
  pathValue: string,
  output: Record<string, unknown>,
): string {
  const entries = Array.isArray(output.entries) ? output.entries : [];
  const lines = entries.map((entry) => {
    const item = entry as { name?: string; kind?: string; size?: number };
    const size = typeof item.size === "number" ? ` (${item.size} bytes)` : "";
    return `${item.kind === "directory" ? "[dir]" : "     "} ${item.name ?? ""}${size}`;
  });
  return `${prefix}listed ${pathValue}\n${lines.join("\n")}`;
}

function describeSearchFiles(
  prefix: string,
  pathValue: string,
  query: string,
  output: Record<string, unknown>,
): string {
  const matches = Array.isArray(output.matches) ? output.matches : [];
  const lines = matches.map((match) => {
    const item = match as { path?: string; line?: number; text?: string };
    return `${item.path ?? ""}:${item.line ?? 0}: ${item.text ?? ""}`;
  });
  const suffix = output.truncated ? " (truncated)" : "";
  return `${prefix}searched ${pathValue} for "${query}"${suffix}\n${lines.join("\n")}`;
}

function describeRunCommand(
  prefix: string,
  command: string,
  output: Record<string, unknown>,
): string {
  const stdout = typeof output.stdout === "string" ? output.stdout : "";
  const stderr = typeof output.stderr === "string" ? output.stderr : "";
  const parts = [`${prefix}ran \`${command}\` (exit ${String(output.exitCode ?? "?")})`];
  if (output.timedOut) parts.push("timed out and was stopped");
  if (output.truncated) parts.push("output was cut to the tail");
  if (stdout) parts.push(stdout);
  if (stderr) parts.push(`stderr:\n${stderr}`);
  return parts.join("\n");
}

export function describeResult(
  label: string,
  operation: CrossHostComputerOperation,
  result: CrossHostComputerResult,
): string {
  const prefix = `On ${label}: `;
  if (result.status !== "ok") {
    return `${prefix}${result.status === "outcome_unknown" ? "outcome unknown — " : ""}${
      result.message ?? (result.status === "denied" ? "not allowed." : "could not run.")
    }`;
  }
  const output = (result.output ?? {}) as Record<string, unknown>;
  switch (operation.kind) {
    case "read_file": {
      const content = typeof output.content === "string" ? output.content : "";
      return `${prefix}read ${operation.path}${output.truncated ? " (truncated)" : ""}\n${content}`;
    }
    case "write_file":
      return `${prefix}wrote ${operation.path} (${String(output.bytesWritten ?? 0)} bytes)`;
    case "edit_file":
      return `${prefix}edited ${operation.path}`;
    case "list_files":
      return describeListFiles(prefix, operation.path, output);
    case "search_files":
      return describeSearchFiles(prefix, operation.path, operation.query, output);
    case "run_command":
      return describeRunCommand(prefix, operation.command, output);
  }
}

export { CrossHostComputerOperationSchema };
