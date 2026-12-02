import path from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  readExplorerFileBytes,
  assertDeveloperSourceAccess,
} from "../../../server/file-explorer/service.js";
import { createRunGitCommand } from "../../../utils/run-git-command.js";

const git = createRunGitCommand("safe-rewind");
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const fail = (code: string): never => {
  throw new Error(code);
};

export class RewindFilesystem {
  readonly root: string;
  constructor(root: string) {
    this.root = path.resolve(root);
  }
  relative(file: string): string {
    const relative = path.isAbsolute(file) ? path.relative(this.root, file) : file;
    const normalized = relative.split(path.sep).join("/");
    if (
      !normalized ||
      normalized.includes("\\") ||
      normalized.split("/").some((p) => !p || p === "." || p === "..") ||
      /^[a-z]:/i.test(normalized) ||
      Array.from(normalized).some(
        (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
      )
    )
      fail("REWIND_SCOPE_DENIED");
    return normalized;
  }
  async command(args: string[]): Promise<string> {
    const result = await git(args, { cwd: this.root, timeout: 5000, maxOutputBytes: 32768 });
    if (result.exitCode !== 0 || result.truncated) fail("REWIND_GIT_UNAVAILABLE");
    return result.stdout;
  }
  async read(file: string) {
    const relativePath = this.relative(file);
    await assertDeveloperSourceAccess({ root: this.root, relativePath });
    const full = path.join(this.root, relativePath);
    const canonicalRoot = await realpath(this.root);
    const canonical = await realpath(full);
    // Native rewind is not a gateway write: reject linked parents and targets too.
    if (path.relative(canonicalRoot, canonical) !== relativePath.split("/").join(path.sep))
      fail("REWIND_SCOPE_DENIED");
    for (let current = full; current !== this.root; current = path.dirname(current)) {
      const stat = await lstat(current);
      if (stat.isSymbolicLink() || (current === full && (!stat.isFile() || stat.nlink !== 1)))
        fail("REWIND_SCOPE_DENIED");
    }
    const fileData = await readExplorerFileBytes({
      root: this.root,
      relativePath,
      maxBytes: 128 * 1024,
    });
    if (fileData.kind !== "text") fail("REWIND_FILE_UNSUPPORTED");
    const text = Buffer.from(fileData.bytes).toString("utf8");
    return { text, revision: fileData.revision, identity: digest(fileData.revision + "\0" + text) };
  }
  async snapshot(): Promise<string> {
    const head = await this.command(["rev-parse", "HEAD"]);
    const names = await this.command(["diff", "--name-only", "-z", "HEAD", "--"]);
    const untracked = await this.command(["ls-files", "--others", "--exclude-standard", "-z"]);
    if (untracked) fail("REWIND_UNTRACKED_CHANGES");
    const files = names.split("\0").filter(Boolean).sort();
    if (files.length > 64) fail("REWIND_PREVIEW_LIMIT");
    const states = [];
    for (const file of files) states.push([this.relative(file), (await this.read(file)).identity]);
    return digest(JSON.stringify([await realpath(this.root), head, states]));
  }
  async clean(): Promise<boolean> {
    return !(await this.command(["status", "--porcelain", "--untracked-files=all"]));
  }
}
