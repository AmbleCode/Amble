// A tool call as blocks of text for a guest: everything the computer sent about it.
// The fields follow bendavid/paseo-collab bc58ca1bdd (guest/convert.ts; MIT License,
// Copyright (c) 2026 Josh Bendavid), modified for Amble's native text blocks.
import type {
  GuestLines,
  GuestTool,
  GuestToolDetail,
} from "@getpaseo/protocol/workspace-share-guest";

export interface ToolBlock {
  id: string;
  lines: string[];
  /** The computer cut this block to fit its messages. */
  truncated: boolean;
}

function text(id: string, ...values: (string | undefined)[]): ToolBlock[] {
  const lines = values.flatMap((value) => (value ? value.split("\n") : []));
  return lines.length > 0 ? [{ id, lines, truncated: false }] : [];
}

function given(id: string, value: GuestLines | undefined): ToolBlock[] {
  if (!value || (value.lines.length === 0 && !value.truncated)) return [];
  return [{ id, lines: value.lines, truncated: value.truncated }];
}

// oxlint-disable-next-line complexity -- one case per tool kind.
function detailBlocks(detail: GuestToolDetail): ToolBlock[] {
  switch (detail.kind) {
    case "shell":
      return [
        ...text("command", `$ ${detail.command}`, detail.cwd),
        ...given("output", detail.output),
        ...(typeof detail.exitCode === "number" ? text("exit", `exit ${detail.exitCode}`) : []),
      ];
    case "read":
      return [...text("path", detail.path), ...given("content", detail.content)];
    case "edit":
    case "write":
      return [...text("path", detail.path), ...given("diff", detail.diff)];
    case "search":
      return [
        ...text("query", detail.query),
        ...text("files", ...(detail.files ?? [])),
        ...text("web", ...(detail.web ?? []).map(({ title, url }) => `${title} ${url}`)),
        ...given("content", detail.content),
      ];
    case "fetch":
      return [
        ...text("url", detail.url, detail.prompt),
        ...text("status", [detail.status, detail.statusText].filter(Boolean).join(" ")),
        ...given("result", detail.result),
      ];
    case "task":
      return text("task", detail.agentType, detail.description);
    case "text":
      return text("text", detail.label, detail.text);
    case "plan":
      return text("plan", detail.text);
    case "worktree":
      return text(
        "worktree",
        detail.branch,
        ...detail.commands.map(
          ({ command, status, exitCode }) =>
            `$ ${command} (${status}${exitCode === null ? "" : `, exit ${exitCode}`})`,
        ),
      );
    case "other":
      return [...given("input", detail.input), ...given("output", detail.output)];
    default:
      // A kind from a newer computer.
      return [];
  }
}

export function toolBlocks(tool: GuestTool): ToolBlock[] {
  return [...detailBlocks(tool.detail), ...text("error", tool.error)];
}
