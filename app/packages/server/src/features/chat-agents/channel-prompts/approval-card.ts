import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";

/**
 * What an approval card may say in Slack or any other chat app. The card is an ordinary message, readable by
 * everyone in the conversation and kept after Deny, so it is built from an allowlist: the tool's name, a redacted
 * shell command, or a file path. The provider's title, description and input are never posted;
 * providers put commands, file contents and resource lists in all three.
 */
export interface ApprovalCard {
  title: string;
  detail: string;
}

export const SEE_FULL_REQUEST = "Open Amble to see the full request.";

const COMMAND_LIMIT = 1_500;
const HIDDEN = "[redacted]";

const SECRET_WORD =
  "(?:password|passwd|passphrase|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credentials?|authorization|cookie)";
// A quoted string (to the end if unterminated), a string in escaped quotes as inside JSON in a shell
// argument, or one word. No alternatives overlap: the input is model-written, so backtracking is bounded.
const VALUE = String.raw`(?:"(?:[^"\\]|\\.)*"?|\\+"(?:[^"\\]|\\+[^"\\])*(?:\\+"|\\*$)|'[^']*'?|\\+'[^']*'?|[^\s"']\S*)`;

const REDACTIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/g, HIDDEN],
  // Authorization: Bearer x, Cookie: a=b; c=d
  [/((?:authorization|cookie)\s*:\s*)[^"'\n]+/gi, `$1${HIDDEN}`],
  // "password": "x", password=x, AWS_SECRET_ACCESS_KEY=x, api-key: x
  [new RegExp(String.raw`(${SECRET_WORD}[\w.-]*\\*["']?\s*[:=]\s*)${VALUE}`, "gi"), `$1${HIDDEN}`],
  // --password x, --token x
  [new RegExp(String.raw`(--?[\w-]*${SECRET_WORD}[\w-]*\s+)${VALUE}`, "gi"), `$1${HIDDEN}`],
  // curl -u name:password
  [new RegExp(String.raw`((?:^|\s)(?:-u|--user)[\s=]+)${VALUE}`, "g"), `$1${HIDDEN}`],
  // postgres://name:password@host, https://token@host
  [/([a-z][a-z0-9+.-]*:\/\/)[^/\s"'@]+@/gi, `$1${HIDDEN}@`],
  [/Bearer\s+\S+/gi, HIDDEN],
  [
    /(?:(?:xox[baprs]|xapp)-[A-Za-z0-9-]+|(?:sk-|ghp_|gho_|github_pat_|glpat-|npm_)[A-Za-z0-9_-]+|AKIA[A-Z0-9]{12,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/g,
    HIDDEN,
  ],
];

// Heredocs and here-strings carry text for a file or a program, not the command itself.
const INLINE_TEXT = /<<|@["']\s*\n/;

function commandDetail(command: string): string {
  const inline = INLINE_TEXT.exec(command);
  let shown = inline ? command.slice(0, inline.index) : command;
  // Redact before truncating, so a cut cannot leave half a secret unrecognisable.
  for (const [pattern, replacement] of REDACTIONS) shown = shown.replace(pattern, replacement);
  const partial = Boolean(inline) || shown.length > COMMAND_LIMIT;
  shown = shown.slice(0, COMMAND_LIMIT).trimEnd();
  return partial ? [shown, SEE_FULL_REQUEST].filter(Boolean).join("\n\n") : shown;
}

/** Workspace-relative when inside the workspace, otherwise only the file's name. */
function displayPath(filePath: string, cwd: string | undefined): string {
  const path = filePath.replaceAll("\\", "/");
  const root = cwd?.replaceAll("\\", "/").replace(/\/+$/, "");
  const inside = root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  const relative = !/^(?:\/|~|[A-Za-z]:)/.test(inside) && !inside.split("/").includes("..");
  const shown = relative ? inside : (inside.split("/").findLast(Boolean) ?? "");
  // One line, bounded: a path is model-supplied text.
  return (shown.split(/[\r\n]/)[0] ?? "").slice(0, 300);
}

function toolName(name: string): string {
  return /^[\w.:-]{1,80}$/.test(name) ? name : "Tool request";
}

export function approvalCard(
  request: Pick<AgentPermissionRequest, "name" | "detail">,
  cwd: string | undefined,
): ApprovalCard {
  const title = toolName(request.name);
  const detail = request.detail;
  if (detail?.type === "shell") return { title, detail: commandDetail(detail.command) };
  if (detail?.type === "read" || detail?.type === "edit" || detail?.type === "write") {
    const path = displayPath(detail.filePath, cwd);
    if (path) return { title, detail: `${path}\n\n${SEE_FULL_REQUEST}` };
  }
  return { title, detail: SEE_FULL_REQUEST };
}
