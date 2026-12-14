// A guest's tool call in the shape the standard chat draws: everything the computer sent about it.
// The fields follow bendavid/paseo-collab bc58ca1bdd (guest/convert.ts; MIT License,
// Copyright (c) 2026 Josh Bendavid), modified for Amble's native tool call rows.
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { GuestLines, GuestToolDetail } from "@getpaseo/protocol/workspace-share-guest";

/** `cut` says that the computer shortened the block to fit its messages. */
function joined(value: GuestLines | undefined, cut: string): string | undefined {
  if (!value || (value.lines.length === 0 && !value.truncated)) return undefined;
  return [...value.lines, ...(value.truncated ? [cut] : [])].join("\n");
}

const plain = (...values: (string | undefined)[]): ToolCallDetail => ({
  type: "plain_text",
  text: values.filter(Boolean).join("\n"),
});

// oxlint-disable-next-line complexity -- one case per tool kind.
export function toolDetail(detail: GuestToolDetail, cut: string): ToolCallDetail {
  switch (detail.kind) {
    case "shell":
      return {
        type: "shell",
        command: detail.command,
        cwd: detail.cwd,
        output: joined(detail.output, cut),
        exitCode: detail.exitCode,
      };
    case "read":
      return { type: "read", filePath: detail.path, content: joined(detail.content, cut) };
    case "edit":
      return { type: "edit", filePath: detail.path, unifiedDiff: joined(detail.diff, cut) };
    case "write":
      return { type: "write", filePath: detail.path, content: joined(detail.diff, cut) };
    case "search":
      return {
        type: "search",
        query: detail.query,
        filePaths: detail.files,
        webResults: detail.web,
        content: joined(detail.content, cut),
        numFiles: detail.numFiles,
        numMatches: detail.numMatches,
      };
    case "fetch":
      return {
        type: "fetch",
        url: detail.url,
        prompt: detail.prompt,
        result: joined(detail.result, cut),
        code: detail.status,
        codeText: detail.statusText,
      };
    case "task":
      return plain(detail.agentType, detail.description);
    case "text":
      return plain(detail.label, detail.text);
    // Plain, not a plan card: a guest's screen renders none of this as markdown.
    case "plan":
      return plain(detail.text);
    case "worktree":
      return plain(
        detail.branch,
        ...detail.commands.map(
          ({ command, status, exitCode }) =>
            `$ ${command} (${status}${exitCode === null ? "" : `, exit ${exitCode}`})`,
        ),
      );
    case "other":
      return plain(joined(detail.input, cut), joined(detail.output, cut));
    default:
      // A kind from a newer computer.
      return plain();
  }
}
