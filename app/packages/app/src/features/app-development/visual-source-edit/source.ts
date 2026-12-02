import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  buildChangeSet,
  type VisualChangeSet,
  type VisualTokenSource,
} from "@/features/app-development/visual-controls";

export const SOURCE_MAX_BYTES = 64 * 1024;
export type SourceClient = Pick<DaemonClient, "readFile" | "writeFile"> &
  Partial<Pick<DaemonClient, "fileCheckpoint">>;
export interface SourceSnapshot {
  content: string;
  revision: string;
  modifiedAt: string;
}
export interface SourceProposal {
  path: string;
  before: SourceSnapshot;
  content: string;
  diff: string;
  changeSet: VisualChangeSet;
}

export function sourceDiff(before: string, after: string, path: string): string {
  const split = (text: string) => {
    const lines = text.replaceAll("\r\n", "\n").split("\n");
    if (text.endsWith("\n") || !text) lines.pop();
    return lines;
  };
  const oldLines = split(before);
  const newLines = split(after);
  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  )
    prefix++;
  // An appended newline changes the previously unterminated last line too.
  if (
    prefix &&
    ((!before.endsWith("\n") && prefix === oldLines.length) ||
      (!after.endsWith("\n") && prefix === newLines.length))
  )
    prefix--;
  const start = Math.max(0, prefix - 3);
  const lines = [
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -${oldLines.length ? start + 1 : 0},${oldLines.length - start} +${newLines.length ? start + 1 : 0},${newLines.length - start} @@`,
    ...oldLines.slice(start, prefix).map((line) => ` ${line}`),
  ];
  oldLines.slice(prefix).forEach((line, index) => {
    lines.push(`-${line}`);
    if (!before.endsWith("\n") && prefix + index === oldLines.length - 1)
      lines.push("\\ No newline at end of file");
  });
  newLines.slice(prefix).forEach((line, index) => {
    lines.push(`+${line}`);
    if (!after.endsWith("\n") && prefix + index === newLines.length - 1)
      lines.push("\\ No newline at end of file");
  });
  return lines.join("\n") + "\n";
}

export function stylesheetPath(input: string): string {
  if (
    !input.endsWith(".css") ||
    !/^[\w.-]+(?:\/[\w.-]+)*\.css$/.test(input) ||
    input.split("/").some((part) => part === "." || part === ".." || part === "node_modules") ||
    /\.module\.css$/i.test(input)
  )
    throw new Error("VISUAL_SOURCE_PATH_UNSUPPORTED");
  return input;
}

export async function readSource(
  client: SourceClient,
  cwd: string,
  path: string,
): Promise<SourceSnapshot> {
  const file = await client.readFile(cwd, stylesheetPath(path), undefined, SOURCE_MAX_BYTES);
  if (file.kind !== "text" || file.size > SOURCE_MAX_BYTES || file.bytes.length > SOURCE_MAX_BYTES)
    throw new Error("VISUAL_SOURCE_FILE_UNSUPPORTED");
  if (!file.revision || !file.modifiedAt) throw new Error("VISUAL_SOURCE_REVISION_UNAVAILABLE");
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(file.bytes);
  } catch {
    throw new Error("VISUAL_SOURCE_FILE_UNSUPPORTED");
  }
  return { content, revision: file.revision, modifiedAt: file.modifiedAt };
}

// Append only: preserve every existing byte and token. No guessed component mapping.
export function proposeSource(
  path: string,
  before: SourceSnapshot,
  changeSet: VisualChangeSet,
  tokens: VisualTokenSource,
): SourceProposal {
  stylesheetPath(path);
  if (
    changeSet.target.kind !== "element" ||
    changeSet.isEmpty ||
    /[{};\r\n]/.test(changeSet.selector) ||
    changeSet.selector.includes(String.fromCharCode(0)) ||
    changeSet.selector.length > 2000
  )
    throw new Error("VISUAL_SOURCE_TARGET_UNSUPPORTED");
  const state = Object.fromEntries(
    changeSet.declarations.map((entry) => [entry.controlId, entry.token]),
  );
  const bounded = buildChangeSet(changeSet.target, state, tokens);
  if (
    bounded.declarations.some((entry) => /[{};\r\n]/.test(entry.value) || entry.value.length > 200)
  )
    throw new Error("VISUAL_SOURCE_CHANGE_UNBOUNDED");
  if (
    bounded.cssText !== changeSet.cssText ||
    bounded.selector !== changeSet.selector ||
    JSON.stringify(bounded.declarations) !== JSON.stringify(changeSet.declarations)
  )
    throw new Error("VISUAL_SOURCE_CHANGE_UNBOUNDED");
  const newline = before.content.includes("\r\n") ? "\r\n" : "\n";
  const addition =
    (before.content.endsWith("\n") || !before.content ? "" : newline) +
    newline +
    "/* Amble visual edit: reviewed stylesheet override */" +
    newline +
    bounded.cssText.replaceAll("\n", newline);
  const content = before.content + addition;
  if (new TextEncoder().encode(content).length > SOURCE_MAX_BYTES)
    throw new Error("VISUAL_SOURCE_LIMIT_EXCEEDED");
  const diff = sourceDiff(before.content, content, path);
  return { path, before, content, diff, changeSet: bounded };
}

export async function writeSource(
  client: SourceClient,
  cwd: string,
  path: string,
  base: SourceSnapshot,
  content: string,
  checkScope: () => void,
): Promise<SourceSnapshot> {
  // The host guards the race after this read; this read also protects older peers that lack revisions.
  const current = await readSource(client, cwd, path);
  if (current.revision !== base.revision || current.content !== base.content)
    throw new Error("VISUAL_SOURCE_CONFLICT");
  checkScope();
  const result = await client.writeFile({
    cwd,
    path,
    content,
    expectedRevision: base.revision,
    expectedModifiedAt: base.modifiedAt,
  });
  if (result.status !== "written")
    throw new Error(
      result.status === "conflict" ? "VISUAL_SOURCE_CONFLICT" : "VISUAL_SOURCE_WRITE_FAILED",
    );
  checkScope();
  const saved = await readSource(client, cwd, path);
  if (saved.content !== content) throw new Error("VISUAL_SOURCE_CHANGED_AFTER_WRITE");
  return saved;
}
