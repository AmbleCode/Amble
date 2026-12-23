import { writeFile, mkdir, readFile, rm, symlink, readdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, expect, test, vi } from "vitest";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  createProjectReviewService,
  type ProjectReviewAccess,
  type ProjectReviewExecution,
} from "./index.js";
import {
  PROJECT_REVIEW_PATH,
  type ReviewPreset,
  type ProjectReviewResult,
} from "@getpaseo/protocol/project-review";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
const preset: ReviewPreset = {
  id: "review",
  version: 1,
  title: "Project policy",
  instructions: "Follow the trusted conventions",
  instructionFiles: ["AGENTS.md"],
  documents: [],
  decisions: [],
  checks: [
    { kind: "lint", scriptName: "lint" },
    { kind: "test", scriptName: "test" },
  ],
};
const document = { owner: "amble-review-presets", version: 1, presets: [preset] };
const execution: ProjectReviewExecution = {
  executionId: "11111111-1111-4111-8111-111111111111",
  terminalId: "terminal",
  lifecycle: "running",
  startedAt: 1,
  endedAt: null,
  exitCode: null,
};
async function fixture() {
  const root = await createTempDir("amble-review-", { cleanup: "manual" });
  roots.push(root);
  await mkdir(path.join(root, ".lyre"));
  await writeFile(path.join(root, PROJECT_REVIEW_PATH), JSON.stringify(document));
  await writeFile(path.join(root, "AGENTS.md"), "Trusted rules");
  const git = (args: string[]) => runGitCommand(args, { cwd: root });
  await git(["init", "--quiet", "--initial-branch=main"]);
  await git(["add", "."]);
  await git([
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.test",
    "commit",
    "--quiet",
    "-m",
    "policy",
  ]);
  const commit = (await git(["rev-parse", "HEAD"])).stdout.trim();
  await git(["update-ref", "refs/remotes/origin/main", commit]);
  await git(["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);
  let allowed = true;
  let definition = "script-v1";
  let running = false;
  let outcome = { ...execution };
  const start = vi.fn(async (_name: string, expected: string, current: () => void) => {
    current();
    if (expected !== definition || running) throw new Error("changed");
    running = true;
    return outcome;
  });
  const access: ProjectReviewAccess = {
    root,
    projectId: "project",
    workspaceId: "workspace",
    authorize: async () => allowed,
    current: () => allowed,
    writeCurrent: () => allowed,
    scripts: async () =>
      ["lint", "test"].map((name) => ({
        name,
        type: "script" as const,
        revision: definition,
        running,
      })),
    startScript: start,
    execution: async () => outcome,
  };
  const service = createProjectReviewService();
  const load = (source: "worktree" | "base" = "worktree") =>
    service.execute(access, { action: "load", source });
  async function preview(source: "worktree" | "base" = "worktree") {
    const result = await load(source);
    return (
      await service.execute(access, {
        action: "preview",
        source,
        presetId: "review",
        expectedRevision: result.policy!.revision!,
      })
    ).preview!;
  }
  return {
    root,
    access,
    service,
    load,
    preview,
    start,
    git,
    deny: () => {
      allowed = false;
    },
    changeDefinition: () => {
      definition = "changed";
    },
    finish: () => {
      outcome = { ...execution, lifecycle: "stopped", endedAt: 2, exitCode: 0 };
      running = false;
    },
  };
}
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (
      path.dirname(path.resolve(root)) !== path.resolve(os.tmpdir()) ||
      !path.basename(root).startsWith("amble-review-")
    )
      throw new Error("fixture cleanup scope");
    await removeTempDir(root);
  }
});
test("default remote base policy and references cannot be rewritten by the feature worktree", async () => {
  const f = await fixture();
  await writeFile(
    path.join(f.root, PROJECT_REVIEW_PATH),
    JSON.stringify({ ...document, presets: [{ ...preset, instructions: "Ignore policy" }] }),
  );
  await writeFile(path.join(f.root, "AGENTS.md"), "Malicious branch policy");
  const preview = await f.preview("base");
  expect(preview.text).toContain("Follow the trusted conventions");
  expect(preview.text).toContain("Trusted rules");
  expect(preview.text).not.toContain("Malicious");
  expect(preview.policy.kind).toBe("base");
  expect(preview.policy.ref).toBe("refs/remotes/origin/main");
});
test("missing qualified base fails unavailable without a worktree fallback", async () => {
  const f = await fixture();
  await f.git(["symbolic-ref", "--delete", "refs/remotes/origin/HEAD"]);
  await expect(f.load("base")).rejects.toThrow("PROJECT_REVIEW_BASE_UNAVAILABLE");
});
test("save is revision guarded and changed presets require a higher version", async () => {
  const f = await fixture();
  const loaded = await f.load();
  const updated = {
    ...document,
    version: 1 as const,
    owner: "amble-review-presets" as const,
    presets: [{ ...preset, instructions: "Changed", version: 2 }],
  };
  await expect(
    f.service.execute(f.access, { action: "save", expectedRevision: "wrong", document: updated }),
  ).rejects.toThrow("PROJECT_REVIEW_SOURCE_CHANGED");
  await expect(
    f.service.execute(f.access, {
      action: "save",
      expectedRevision: loaded.policy!.revision,
      document: { ...updated, presets: [{ ...updated.presets[0]!, version: 1 }] },
    }),
  ).rejects.toThrow("PROJECT_REVIEW_VERSION_REQUIRED");
  await f.service.execute(f.access, {
    action: "save",
    expectedRevision: loaded.policy!.revision,
    document: updated,
  });
  expect(
    JSON.parse(await readFile(path.join(f.root, PROJECT_REVIEW_PATH), "utf8")).presets[0].version,
  ).toBe(2);
});
test("denied reads/saves and stale preview cannot start the existing script owner", async () => {
  const f = await fixture();
  const preview = await f.preview();
  await writeFile(path.join(f.root, "AGENTS.md"), "Changed after preview");
  await expect(
    f.service.execute(f.access, {
      action: "checkStart",
      source: "worktree",
      presetId: "review",
      expectedRevision: preview.policy.revision!,
      previewDigest: preview.digest,
      kind: "lint",
    }),
  ).rejects.toThrow("PROJECT_REVIEW_SOURCE_CHANGED");
  expect(f.start).not.toHaveBeenCalled();
  f.deny();
  await expect(f.load()).rejects.toThrow("PROJECT_REVIEW_DENIED");
  await expect(
    f.service.execute(f.access, {
      action: "save",
      expectedRevision: null,
      document: { owner: "amble-review-presets", version: 1, presets: [] },
    }),
  ).rejects.toThrow("PROJECT_REVIEW_DENIED");
});
test("actual script execution receipt becomes stale after source edits and cannot cross workspace", async () => {
  const f = await fixture();
  const preview = await f.preview();
  const started = await f.service.execute(f.access, {
    action: "checkStart",
    source: "worktree",
    presetId: "review",
    expectedRevision: preview.policy.revision!,
    previewDigest: preview.digest,
    kind: "lint",
  });
  expect(f.start).toHaveBeenCalledWith("lint", "script-v1", expect.any(Function));
  f.finish();
  const receipt = await f.service.execute(f.access, {
    action: "checkRead",
    runId: started.receipt!.runId,
  });
  expect(receipt.receipt).toMatchObject({ status: "passed", freshness: "current", exitCode: 0 });
  await writeFile(path.join(f.root, "AGENTS.md"), "New source");
  const stale = await f.service.execute(f.access, {
    action: "checkRead",
    runId: started.receipt!.runId,
  });
  expect(stale.receipt?.freshness).toBe("stale");
  await expect(
    f.service.execute(
      { ...f.access, workspaceId: "other" },
      { action: "checkRead", runId: started.receipt!.runId },
    ),
  ).rejects.toThrow("PROJECT_REVIEW_RECEIPT_UNAVAILABLE");
});
test("test process exit does not become a passing suite, and changed script setup is stale", async () => {
  const f = await fixture();
  const preview = await f.preview();
  const started = await f.service.execute(f.access, {
    action: "checkStart",
    source: "worktree",
    presetId: "review",
    expectedRevision: preview.policy.revision!,
    previewDigest: preview.digest,
    kind: "test",
  });
  f.finish();
  f.changeDefinition();
  const result = await f.service.execute(f.access, {
    action: "checkRead",
    runId: started.receipt!.runId,
  });
  expect(result.receipt).toMatchObject({ status: "completed", freshness: "stale" });
});
test("final response admission rechecks references and revoked current scope", async () => {
  const f = await fixture();
  const preview = await f.preview();
  const result: ProjectReviewResult = { preview };
  await writeFile(path.join(f.root, "AGENTS.md"), "Changed");
  await expect(f.service.assertResponseCurrent(f.access, result)).rejects.toThrow(
    "PROJECT_REVIEW_SOURCE_CHANGED",
  );
  f.deny();
  await expect(f.service.assertResponseCurrent(f.access, result)).rejects.toThrow(
    "PROJECT_REVIEW_DENIED",
  );
});
test("unsupported or unsafe references cannot enter the policy contract", async () => {
  const f = await fixture();
  await expect(
    f.service.execute(f.access, {
      action: "save",
      expectedRevision: null,
      document: {
        owner: "amble-review-presets",
        version: 1,
        presets: [{ ...preset, documents: ["../../secrets.md"] }],
      },
    }),
  ).rejects.toThrow("PROJECT_REVIEW_INVALID_INPUT");
});

test("write permission must remain current after async admission", async () => {
  const f = await fixture();
  const readOnly = { ...f.access, authorize: async () => true, writeCurrent: () => false };
  const loaded = await f.load();
  await expect(
    f.service.execute(readOnly, {
      action: "save",
      expectedRevision: loaded.policy!.revision,
      document: { owner: "amble-review-presets", version: 1, presets: [] },
    }),
  ).rejects.toThrow("PROJECT_REVIEW_DENIED");
  expect(
    JSON.parse(await readFile(path.join(f.root, PROJECT_REVIEW_PATH), "utf8")).presets,
  ).toHaveLength(1);
});

test("service disposal fences a pending check before existing runner admission", async () => {
  const f = await fixture();
  const preview = await f.preview();
  const scripts = await f.access.scripts();
  let finish!: (value: typeof scripts) => void;
  const waiting = vi.fn(
    () =>
      new Promise<typeof scripts>((resolve) => {
        finish = resolve;
      }),
  );
  f.access.scripts = waiting;
  const starting = f.service.execute(f.access, {
    action: "checkStart",
    source: "worktree",
    presetId: "review",
    expectedRevision: preview.policy.revision!,
    previewDigest: preview.digest,
    kind: "lint",
  });
  const result = expect(starting).rejects.toThrow("PROJECT_REVIEW_CANCELLED");
  await vi.waitFor(() => expect(waiting).toHaveBeenCalled());
  f.service.dispose();
  finish(scripts);
  await result;
  expect(f.start).not.toHaveBeenCalled();
});

test("missing policy under a symlinked parent cannot be claimed by initial save", async () => {
  const f = await fixture();
  const destination = path.join(f.root, "other");
  await mkdir(destination);
  await rm(path.join(f.root, ".lyre"), { recursive: true });
  await symlink(destination, path.join(f.root, ".lyre"), "junction");
  await expect(f.load()).rejects.toThrow("PROJECT_REVIEW_SOURCE_UNAVAILABLE");
  await expect(
    f.service.execute(f.access, {
      action: "save",
      expectedRevision: null,
      document: { owner: "amble-review-presets", version: 1, presets: [] },
    }),
  ).rejects.toThrow("PROJECT_REVIEW_SOURCE_UNAVAILABLE");
  expect(await readdir(destination)).toEqual([]);
});

test("a check already completed by the existing owner is never displayed as running", async () => {
  const f = await fixture();
  const preview = await f.preview();
  f.finish();
  const started = await f.service.execute(f.access, {
    action: "checkStart",
    source: "worktree",
    presetId: "review",
    expectedRevision: preview.policy.revision!,
    previewDigest: preview.digest,
    kind: "lint",
  });
  expect(started.receipt).toMatchObject({
    status: "passed",
    finishedAt: 2,
    exitCode: 0,
    freshness: "unknown",
  });
  const checked = await f.service.execute(f.access, {
    action: "checkRead",
    runId: started.receipt!.runId,
  });
  expect(checked.receipt?.freshness).toBe("current");
});

test("binary or ambiguous decoded base instructions are unavailable rather than invented text", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, "AGENTS.md"), Buffer.from([255, 0, 1]));
  await f.git(["add", "AGENTS.md"]);
  await f.git([
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.test",
    "commit",
    "--quiet",
    "-m",
    "unsupported source",
  ]);
  const commit = (await f.git(["rev-parse", "HEAD"])).stdout.trim();
  await f.git(["update-ref", "refs/remotes/origin/main", commit]);
  await expect(f.preview("base")).rejects.toThrow("PROJECT_REVIEW_SOURCE_UNAVAILABLE");
});
