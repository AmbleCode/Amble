import { AgentManager } from "../../../server/agent/agent-manager.js";
import { FakeRewindSession } from "../../../server/agent/rewind/test-rewind-session.js";
import type { AgentClient } from "../../../server/agent/agent-sdk-types.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { writeFile, readFile, rename, link } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ClaudeRewindCoverage, RewindFilesystem, RewindReviews } from "./index.js";
import { FileCheckpoints } from "../../../server/file-explorer/checkpoints.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let root: string;
let home: string;
let files: RewindFilesystem;
let coverage: ClaudeRewindCoverage;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
beforeEach(async () => {
  home = await createTempDir("amble-rewind-", { cleanup: "manual" });
  root = path.join(home, "repo");
  gitInit();
  git("config", "core.autocrlf", "false");
  await writeFile(path.join(root, "file.txt"), "BASE\n");
  await writeFile(path.join(root, "other.txt"), "OTHER\n");
  git("add", ".");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@invalid", "commit", "-qm", "base");
  files = new RewindFilesystem(root);
  coverage = new ClaudeRewindCoverage(files);
  coverage.begin("message-1");
});
function gitInit() {
  execFileSync("git", ["init", "-q", root]);
}
afterEach(async () => {
  await removeTempDir(home);
});
async function edit(content = "AGENT\n", tool = "Write") {
  const tool_input =
    tool === "Edit"
      ? { file_path: path.join(root, "file.txt"), old_string: "BASE", new_string: "AGENT" }
      : { file_path: path.join(root, "file.txt"), content };
  const input = { tool_name: tool, tool_use_id: "tool-1", tool_input };
  await coverage.observe({ ...input, hook_event_name: "PreToolUse" });
  await writeFile(path.join(root, "file.txt"), content);
  await coverage.observe({ ...input, hook_event_name: "PostToolUse" });
}
function scope(actor = {}) {
  return {
    actor,
    agentId: "agent",
    messageId: "message-1",
    mode: "files" as const,
    workspaceId: "workspace",
    cwd: root,
    session: {},
  };
}

test.each(["Write", "Edit"])(
  "normal tracked agent %s changes produce real current/target bytes and protected restore",
  async (tool) => {
    await edit("AGENT\n", tool);
    const targets = await coverage.targets("message-1", [path.join(root, "file.txt")]);
    expect(targets[0]).toMatchObject({ current: "AGENT\n", target: "BASE\n", path: "file.txt" });
    const reviews = new RewindReviews();
    const s = scope();
    const preview = await reviews.create(s, { files: targets }, async () => true);
    const ready = await reviews.consume(preview.reviewToken, s, async () => true);
    const checkpoints = new FileCheckpoints(home);
    const result = await checkpoints.write({
      root,
      relativePath: ready.files[0]!.path,
      content: ready.files[0]!.target,
      expectedRevision: ready.files[0]!.revision,
      expectedModifiedAt: "",
      authorizeWrite: async () => true,
    });
    expect(result.status).toBe("written");
    expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("BASE\n");
    const history = await checkpoints.execute(
      {
        type: "fs.file.checkpoint.request",
        requestId: "history",
        cwd: root,
        path: "file.txt",
        operation: { action: "list" },
      },
      async () => true,
    );
    expect(history.status).toBe("listed");
    if (history.status === "listed") {
      const prior = await checkpoints.execute(
        {
          type: "fs.file.checkpoint.request",
          requestId: "read",
          cwd: root,
          path: "file.txt",
          operation: { action: "read", checkpointId: history.checkpoints[0]!.id },
        },
        async () => true,
      );
      expect(prior).toMatchObject({ status: "read", content: "AGENT\n" });
    }
    await expect(reviews.consume(preview.reviewToken, s, async () => true)).rejects.toThrow(
      "REWIND_REVIEW_REQUIRED",
    );
  },
);
test("dirty user source before agent editing never becomes known coverage", async () => {
  await writeFile(path.join(root, "file.txt"), "USER\n");
  await edit();
  await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
});
test.each([false, true])(
  "unrelated pre-existing manual work stays excluded through restore, staged=%s",
  async (staged) => {
    await writeFile(path.join(root, "other.txt"), "MANUAL BEFORE\n");
    if (staged) git("add", "other.txt");
    await edit();
    const targets = await coverage.targets("message-1", ["file.txt"]);
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ path: "file.txt", current: "AGENT\n", target: "BASE\n" });
    const reviews = new RewindReviews();
    const actor = scope();
    const preview = await reviews.create(actor, { files: targets }, async () => true);
    const ready = await reviews.consume(preview.reviewToken, actor, async () => true);
    const writer = new FileCheckpoints(home);
    const result = await writer.write({
      root,
      relativePath: "file.txt",
      content: ready.files[0]!.target,
      expectedRevision: ready.files[0]!.revision,
      expectedModifiedAt: "",
      authorizeWrite: async () => true,
    });
    expect(result.status).toBe("written");
    await coverage.restored("message-1", targets);
    expect(await readFile(path.join(root, "other.txt"), "utf8")).toBe("MANUAL BEFORE\n");
    expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("BASE\n");
    expect(git("show", ":other.txt")).toBe(staged ? "MANUAL BEFORE\n" : "OTHER\n");
  },
);
test("manual baseline files cannot be offered as restore targets", async () => {
  await writeFile(path.join(root, "other.txt"), "MANUAL BEFORE\n");
  await edit();
  await expect(coverage.targets("message-1", ["other.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
});
test("later agent edits cannot absorb an excluded manual file", async () => {
  await writeFile(path.join(root, "other.txt"), "MANUAL BEFORE\n");
  await edit();
  const hook = {
    tool_name: "Write",
    tool_use_id: "touch-manual",
    tool_input: { file_path: "other.txt", content: "AGENT REPLACEMENT\n" },
  };
  await coverage.observe({ ...hook, hook_event_name: "PreToolUse" });
  await writeFile(path.join(root, "other.txt"), "AGENT REPLACEMENT\n");
  await coverage.observe({ ...hook, hook_event_name: "PostToolUse" });
  await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
});
test.each(["MANUAL AFTER\n", "OTHER\n"])(
  "a changed excluded file refuses restoration even if it returns to HEAD: %j",
  async (content) => {
    await writeFile(path.join(root, "other.txt"), "MANUAL BEFORE\n");
    await edit();
    await writeFile(path.join(root, "other.txt"), content);
    await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
      "REWIND_DIVERGENT_EDITS",
    );
    expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("AGENT\n");
  },
);
test("manual baseline changes after review refuse apply and preserve both files", async () => {
  await writeFile(path.join(root, "other.txt"), "MANUAL BEFORE\n");
  await edit();
  const reviews = new RewindReviews();
  const actor = scope();
  const preview = await reviews.create(
    actor,
    { files: await coverage.targets("message-1", ["file.txt"]) },
    async () => true,
  );
  await writeFile(path.join(root, "other.txt"), "NEW MANUAL\n");
  await expect(reviews.consume(preview.reviewToken, actor, async () => true)).rejects.toThrow(
    "REWIND_STALE_REVIEW",
  );
  expect(await readFile(path.join(root, "other.txt"), "utf8")).toBe("NEW MANUAL\n");
  expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("AGENT\n");
});
test.each(["file.txt", "other.txt"])(
  "user edit to %s after agent edit refuses preview",
  async (file) => {
    await edit();
    await writeFile(path.join(root, file), "USER\n");
    await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
      "REWIND_DIVERGENT_EDITS",
    );
  },
);
test("divergent interleaving cannot be laundered by a later native write", async () => {
  await edit();
  await writeFile(path.join(root, "file.txt"), "USER\n");
  await edit("LATER\n");
  await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
});
test("unexpected edits during another file's tool call invalidate coverage", async () => {
  await coverage.observe({
    hook_event_name: "PreToolUse",
    tool_name: "Write",
    tool_use_id: "t",
    tool_input: { file_path: "file.txt", content: "AGENT\n" },
  });
  await writeFile(path.join(root, "file.txt"), "AGENT\n");
  await writeFile(path.join(root, "other.txt"), "USER\n");
  await coverage.observe({
    hook_event_name: "PostToolUse",
    tool_name: "Write",
    tool_use_id: "t",
    tool_input: { file_path: "file.txt" },
  });
  await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
});
test.each(["Bash", "NotebookEdit", "Task"])(
  "unknown %s coverage refuses restore",
  async (tool_name) => {
    await edit();
    await coverage.observe({ hook_event_name: "PreToolUse", tool_name });
    await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
      "REWIND_COVERAGE_UNKNOWN",
    );
  },
);
test("retained history and unknown checkpoint target cannot fabricate target bytes", async () => {
  await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
  await edit();
  await expect(coverage.targets("retained-message", ["file.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
  await expect(coverage.targets("message-1", ["other.txt"])).rejects.toThrow(
    "REWIND_COVERAGE_UNKNOWN",
  );
});
test.each(["edit", "replace", "untracked", "base"])(
  "%s between review/apply refuses without native write",
  async (change) => {
    await edit();
    const s = scope();
    const reviews = new RewindReviews();
    const preview = await reviews.create(
      s,
      { files: await coverage.targets("message-1", ["file.txt"]) },
      async () => true,
    );
    if (change === "edit") await writeFile(path.join(root, "file.txt"), "USER\n");
    if (change === "replace") {
      await rename(path.join(root, "file.txt"), path.join(home, "old"));
      await writeFile(path.join(root, "file.txt"), "AGENT\n");
    }
    if (change === "untracked") await writeFile(path.join(root, "user.txt"), "UNTRACKED\n");
    if (change === "base")
      git(
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@invalid",
        "commit",
        "--allow-empty",
        "-qm",
        "new base",
      );
    await expect(reviews.consume(preview.reviewToken, s, async () => true)).rejects.toThrow();
  },
);
test.each(["actor", "agentId", "messageId", "mode", "workspaceId", "cwd", "session"])(
  "review is bound to %s",
  async (key) => {
    await edit();
    const s = scope();
    const reviews = new RewindReviews();
    const preview = await reviews.create(
      s,
      { files: await coverage.targets("message-1", ["file.txt"]) },
      async () => true,
    );
    await expect(
      reviews.consume(
        preview.reviewToken,
        { ...s, [key]: key === "actor" || key === "session" ? {} : "different" },
        async () => true,
      ),
    ).rejects.toThrow();
  },
);
test("source grant revoked during preview or apply denies disclosure/mutation", async () => {
  await edit();
  const s = scope();
  const reviews = new RewindReviews();
  const targets = await coverage.targets("message-1", ["file.txt"]);
  const denied = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  await expect(reviews.create(s, { files: targets }, denied)).rejects.toThrow(
    "REWIND_ACCESS_DENIED",
  );
  const preview = await reviews.create(s, { files: targets }, async () => true);
  await expect(reviews.consume(preview.reviewToken, s, async () => false)).rejects.toThrow(
    "REWIND_ACCESS_DENIED",
  );
  expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("AGENT\n");
});
test("gateway revision guard rejects edit after token consumption", async () => {
  await edit();
  const targets = await coverage.targets("message-1", ["file.txt"]);
  await writeFile(path.join(root, "file.txt"), "USER\n");
  const result = await new FileCheckpoints(home).write({
    root,
    relativePath: "file.txt",
    content: targets[0]!.target,
    expectedRevision: targets[0]!.revision,
    expectedModifiedAt: "",
    authorizeWrite: async () => true,
  });
  expect(result.status).toBe("conflict");
  expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("USER\n");
});
test("hard-linked file cannot be reviewed even with old native link behavior", async () => {
  await edit();
  await link(path.join(root, "file.txt"), path.join(home, "linked"));
  await expect(coverage.targets("message-1", ["file.txt"])).rejects.toThrow("REWIND_SCOPE_DENIED");
});
test("new worktree preserves original authored and untracked files while isolating edits", async () => {
  await writeFile(path.join(root, "file.txt"), "AUTHORED\n");
  await writeFile(path.join(root, "user.txt"), "UNTRACKED\n");
  const fork = path.join(home, "fork");
  git("worktree", "add", "--detach", fork, "HEAD");
  expect(await readFile(path.join(fork, "file.txt"), "utf8")).toBe("BASE\n");
  await writeFile(path.join(fork, "file.txt"), "ALTERNATIVE\n");
  expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("AUTHORED\n");
  expect(await readFile(path.join(root, "user.txt"), "utf8")).toBe("UNTRACKED\n");
});

test.each(["files", "both"] as const)(
  "real manager %s applies reviewed bytes through actual gateway, never native file rewind",
  async (mode) => {
    await edit();
    class ProtectedSession extends FakeRewindSession {
      async previewRewindFiles(input: { messageId: string }) {
        return { files: await coverage.targets(input.messageId, ["file.txt"]) };
      }
      invalidateRewindCoverage() {
        coverage.invalidate();
      }
    }
    const session = new ProtectedSession();
    const client: AgentClient = {
      provider: "claude",
      capabilities: session.capabilities,
      createSession: async () => session,
      resumeSession: async () => session,
      fetchCatalog: async () => ({ models: [], modes: [] }),
      isAvailable: async () => true,
    };
    const manager = new AgentManager({
      clients: { claude: client },
      providerDefinitions: { claude: { enabled: true } },
      logger: createTestLogger(),
    });
    const agent = await manager.createAgent({ provider: "claude", cwd: root }, undefined, {
      workspaceId: "workspace",
    });
    // ADR-0413: the owned timeline resolves rewind targets; import the provider's history first.
    await manager.hydrateTimelineFromProvider(agent.id, { force: true });
    session.historyReadCount = 0;
    const actor = {};
    const authorize = async () => true;
    const preview = await manager.previewRewind(agent.id, "message-1", mode, actor, authorize);
    const nativeFiles = vi.spyOn(session, "revertFiles");
    const nativeBoth = vi.spyOn(session, "revertBoth");
    const writer = vi.fn(async (file: (typeof preview.files)[number], cwd: string) => {
      const result = await new FileCheckpoints(home).write({
        root: cwd,
        relativePath: file.path,
        content: file.target,
        expectedRevision: file.revision,
        expectedModifiedAt: "",
        authorizeWrite: authorize,
      });
      if (result.status !== "written") throw new Error("REWIND_WRITE_REFUSED");
    });
    await manager.rewind(agent.id, "message-1", mode, {
      actor,
      reviewToken: preview.reviewToken,
      authorize,
      write: writer,
    });
    expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("BASE\n");
    expect(nativeFiles).not.toHaveBeenCalled();
    expect(nativeBoth).not.toHaveBeenCalled();
    expect(writer).toHaveBeenCalledOnce();
    expect(session.recordedRewinds).toEqual(
      mode === "files" ? [] : [{ mode: "conversation", messageId: "message-1" }],
    );
    // ADR-0413: rewind resolves and retires rows in the owned timeline; it does not reread provider history.
    expect(session.historyReadCount).toBe(0);
  },
);

test("gateway final revision check refuses a user edit during checkpoint capture/authorization", async () => {
  await edit();
  const targets = await coverage.targets("message-1", ["file.txt"]);
  let calls = 0;
  const result = await new FileCheckpoints(home).write({
    root,
    relativePath: "file.txt",
    content: targets[0]!.target,
    expectedRevision: targets[0]!.revision,
    expectedModifiedAt: "",
    authorizeWrite: async () => {
      calls++;
      if (calls === 2) await writeFile(path.join(root, "file.txt"), "USER DURING APPLY\n");
      return true;
    },
  });
  expect(result.status).toBe("conflict");
  expect(await readFile(path.join(root, "file.txt"), "utf8")).toBe("USER DURING APPLY\n");
});

test("observed editing can continue safely after a completed file restore", async () => {
  await edit();
  const first = await coverage.targets("message-1", ["file.txt"]);
  const saved = await new FileCheckpoints(home).write({
    root,
    relativePath: "file.txt",
    content: first[0]!.target,
    expectedRevision: first[0]!.revision,
    expectedModifiedAt: "",
    authorizeWrite: async () => true,
  });
  expect(saved.status).toBe("written");
  await coverage.restored("message-1", first);
  coverage.begin("message-2");
  await edit("SECOND AGENT\n");
  expect(await coverage.targets("message-2", ["file.txt"])).toMatchObject([
    { current: "SECOND AGENT\n", target: "BASE\n" },
  ]);
});
