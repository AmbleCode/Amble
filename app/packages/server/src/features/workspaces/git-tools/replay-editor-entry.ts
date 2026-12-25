import { hasEditorControl } from "./text-guards.js";
import path from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { createHmac, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  readBoundedExplorerFile,
  readExplorerFile,
  resolveExplorerFilePath,
  writeExplorerFile,
} from "../../../server/file-explorer/service.js";
import { assertGitMetadataChildren } from "./metadata-authority.js";
import {
  ReplayEditorDataSchema,
  REPLAY_EDITOR_MAX_BYTES,
  compileReplayTodo,
  replayMessage,
  type ReplayEditorData,
  type ReplayEditorMode,
} from "./replay-editor-data.js";

function deny(code = "EDITOR_TARGET_DENIED"): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
async function directFile(root: string, relativePath: string): Promise<void> {
  const resolved = path.join(root, relativePath);
  for (const [index, part] of relativePath.split("/").entries()) {
    const candidate = path.join(root, ...relativePath.split("/").slice(0, index + 1));
    const stats = await lstat(candidate);
    if (
      stats.isSymbolicLink() ||
      (index === relativePath.split("/").length - 1 && (!stats.isFile() || stats.nlink !== 1))
    )
      deny();
    if (!part) deny();
  }
  if ((await resolveExplorerFilePath({ root, relativePath })) !== resolved) deny();
}
async function metadataText(data: ReplayEditorData, relativePath: string): Promise<string> {
  await directFile(data.gitDir.path, relativePath);
  return Buffer.from(
    await readBoundedExplorerFile(
      { root: data.gitDir.path, relativePath },
      REPLAY_EDITOR_MAX_BYTES,
    ),
  ).toString("utf8");
}
async function identity(value: ReplayEditorData["gitDir"]): Promise<void> {
  const stats = await lstat(value.path, { bigint: true });
  if (
    !stats.isDirectory() ||
    stats.isSymbolicLink() ||
    String(stats.dev) !== value.dev ||
    String(stats.ino) !== value.ino ||
    (await realpath(value.path)) !== value.path
  )
    deny();
}
function initialTodo(content: string, data: ReplayEditorData): void {
  const seen = new Set<string>();
  for (const line of content.split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const row = /^\s*(?:pick|p) ([a-f0-9]{7,64})(?: .*)?$/.exec(line);
    if (!row) deny("EDITOR_PLAN_MISMATCH");
    const matching = data.steps.filter((step) => step.oid.startsWith(row[1]!));
    if (matching.length !== 1 || seen.has(matching[0]!.oid)) deny("EDITOR_PLAN_MISMATCH");
    seen.add(matching[0]!.oid);
  }
  if (seen.size !== data.steps.length) deny("EDITOR_PLAN_MISMATCH");
}
async function messageForState(data: ReplayEditorData): Promise<string> {
  const done = (await metadataText(data, "rebase-merge/done"))
    .split("\n")
    .filter((line) => line.trim() && !line.trimStart().startsWith("#"));
  if (!done.length || done.length > data.steps.length) deny("EDITOR_PLAN_MISMATCH");
  for (const [index, line] of done.entries()) {
    const expected = data.steps[index]!;
    if (line.trim() !== `${expected.kind} ${expected.oid}`) deny("EDITOR_PLAN_MISMATCH");
  }
  const last = data.steps[done.length - 1]!;
  if (last.kind === "reword") return replayMessage(last.summary, last.body);
  const originalMessage = async (sourceOid: string) => {
    if ((await metadataText(data, "rebase-merge/stopped-sha")).trim() !== last.oid)
      deny("EDITOR_PLAN_MISMATCH");
    const message = data.originalMessages?.[sourceOid];
    if (message === undefined) deny("EDITOR_MESSAGE_STATE_DENIED");
    return message;
  };
  if (last.kind === "pick" || last.kind === "edit") return originalMessage(last.oid);
  if (last.kind !== "squash" && last.kind !== "fixup") deny("EDITOR_MESSAGE_STATE_DENIED");
  for (let i = done.length - 1; i >= 0; i--) {
    const step = data.steps[i]!;
    if (step.kind === "squash") return replayMessage(step.summary, step.body);
    if (last.kind === "fixup" && step.kind === "reword")
      return replayMessage(step.summary, step.body);
    if (last.kind === "fixup" && step.kind === "pick") return originalMessage(step.oid);
    if (step.kind !== "fixup" && step.kind !== "drop") break;
  }
  return deny("EDITOR_MESSAGE_STATE_DENIED");
}

/** Fixed internal editor entry. Inputs are issued by its uncomposed host adapter. */
export async function runReplayEditor(
  mode: ReplayEditorMode,
  target: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  if (mode !== "sequence" && mode !== "message") deny("EDITOR_MODE_DENIED");
  const { privateRoot, nonce, data } = await readEditorEnvelope(env);
  // This metadata identity was issued by registration before preparing the
  // private envelope, not discovered from a caller-selected .git pointer.
  await identity(data.commonGitDir);
  await identity(data.gitDir);
  if (data.gitDir.path !== data.commonGitDir.path) {
    const relative = path.relative(data.commonGitDir.path, data.gitDir.path).split(path.sep);
    if (relative.length !== 2 || relative[0] !== "worktrees" || !relative[1]) deny();
    if (
      path.resolve(data.gitDir.path, (await metadataText(data, "gitdir")).trim()) !==
      path.join(data.workspaceRoot, ".git")
    )
      deny();
  }
  await assertGitMetadataChildren(data.commonGitDir.path);
  const relativePath = mode === "sequence" ? "rebase-merge/git-rebase-todo" : "COMMIT_EDITMSG";
  assertEditorTarget(target, data.gitDir.path, relativePath);
  const admitted = async () => {
    try {
      await directFile(privateRoot, "active");
      const active = Buffer.from(
        await readBoundedExplorerFile({ root: privateRoot, relativePath: "active" }, 128),
      ).toString("utf8");
      if (active !== nonce) return false;
      await identity(data.gitDir);
      await identity(data.commonGitDir);
      await directFile(data.gitDir.path, relativePath);
      if ((await metadataText(data, "rebase-merge/orig-head")).trim() !== data.originalHead)
        return false;
      return true;
    } catch {
      return false;
    }
  };
  if (!(await admitted())) deny("EDITOR_ADMISSION_DENIED");
  const current = await readExplorerFile({
    root: data.gitDir.path,
    relativePath,
    maxBytes: REPLAY_EDITOR_MAX_BYTES,
  });
  if (
    current.kind !== "text" ||
    typeof current.content !== "string" ||
    typeof current.revision !== "string"
  )
    deny();
  const currentContent = current.content;
  let replacement: string;
  if (mode === "sequence") {
    initialTodo(currentContent, data);
    replacement = compileReplayTodo({ steps: data.steps });
  } else replacement = await messageForState(data);
  if (Buffer.byteLength(replacement) > REPLAY_EDITOR_MAX_BYTES) deny("OUTPUT_LIMIT");
  const result = await writeExplorerFile({
    root: data.gitDir.path,
    relativePath,
    content: replacement,
    expectedModifiedAt: current.modifiedAt,
    expectedRevision: current.revision,
    authorizeWrite: admitted,
    beforeWrite: async (latest) => {
      if (latest.content !== currentContent || !(await admitted())) deny("EDITOR_TARGET_CHANGED");
      if (mode === "sequence") initialTodo(latest.content, data);
      else if ((await messageForState(data)) !== replacement) deny("EDITOR_PLAN_MISMATCH");
    },
  });
  if (result.status !== "written")
    deny(result.status === "conflict" ? "EDITOR_TARGET_CHANGED" : "EDITOR_WRITE_DENIED");
}

function assertEditorTarget(target: string, gitDirectory: string, relativePath: string): void {
  if (
    !target ||
    hasEditorControl(target) ||
    path.resolve(target) !== path.join(gitDirectory, relativePath)
  )
    deny();
}

// Importing this feature never executes it. Only the fixed entrypoint starts.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  const target = process.argv[3];
  if ((mode !== "sequence" && mode !== "message") || !target || process.argv.length !== 4) {
    process.stderr.write("GIT_TOOLS_EDITOR_MODE_DENIED\n");
    process.exitCode = 1;
  } else
    void runReplayEditor(mode, target).catch((error) => {
      const code =
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_EDITOR_FAILED";
      process.stderr.write(code + "\n");
      process.exitCode = 1;
    });
}

async function readEditorEnvelope(
  env: NodeJS.ProcessEnv,
): Promise<{ privateRoot: string; nonce: string; data: ReplayEditorData }> {
  const privateRoot = env.AMBLE_REPLAY_EDITOR_DIRECTORY;
  const nonce = env.AMBLE_REPLAY_EDITOR_NONCE;
  const digest = env.AMBLE_REPLAY_EDITOR_DIGEST;
  if (
    !privateRoot ||
    !nonce ||
    !/^[a-f0-9]{64}$/.test(nonce) ||
    !digest ||
    !/^[a-f0-9]{64}$/.test(digest)
  )
    deny("EDITOR_ADMISSION_DENIED");
  const rootStats = await lstat(privateRoot);
  if (
    !rootStats.isDirectory() ||
    rootStats.isSymbolicLink() ||
    (await realpath(privateRoot)) !== privateRoot
  )
    deny("EDITOR_ADMISSION_DENIED");
  await directFile(privateRoot, "plan.json");
  const raw = Buffer.from(
    await readBoundedExplorerFile(
      { root: privateRoot, relativePath: "plan.json" },
      REPLAY_EDITOR_MAX_BYTES,
    ),
  );
  const actual = createHmac("sha256", nonce).update(raw).digest();
  if (!timingSafeEqual(actual, Buffer.from(digest, "hex"))) deny("EDITOR_ADMISSION_DENIED");
  const data = ReplayEditorDataSchema.parse(JSON.parse(raw.toString("utf8")));
  if (data.nonce !== nonce) deny("EDITOR_ADMISSION_DENIED");
  return { privateRoot, nonce, data };
}
