import { afterEach, expect, test, vi } from "vitest";
import {
  mkdir,
  writeFile,
  readFile,
  realpath,
  rm,
  symlink,
  unlink,
  readdir,
} from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";
import { assertGitMetadataChildren } from "./metadata-authority.js";
import * as filesystemOwner from "../../../server/file-explorer/service.js";
import { runReplayEditor } from "./replay-editor-entry.js";
import {
  prepareReplayEditors,
  type PreparedReplayEditors,
  type ReplayEditorPorts,
} from "./replay-editor.js";
import {
  compileReplayTodo,
  quoteReplayEditorArgument,
  replayMessage,
} from "./replay-editor-data.js";
import type { ValidatedReplayPlan } from "./replay-plans.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const require = createRequire(import.meta.url);
const fixtures: { root: string; prepared: PreparedReplayEditors[] }[] = [];
afterEach(async () => {
  for (const f of fixtures.splice(0)) {
    await Promise.all(f.prepared.map((value) => value.dispose()));
    await removeTempDir(f.root);
  }
});
async function fixture() {
  const root = await realpath(await createTempDir("amble-editor ' space-", { cleanup: "manual" }));
  const cwd = path.join(root, "project ' space");
  const privateRoot = path.join(root, "private ' space");
  await mkdir(cwd);
  await mkdir(privateRoot, { mode: 0o700 });
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "commit.gpgsign", "false");
  await git("config", "core.autocrlf", "false");
  await git("config", "core.hooksPath", ".git/hooks");
  const commit = async (message: string) => {
    await git("add", "--all");
    await git("commit", "-m", message);
    return (await git("rev-parse", "HEAD")).trim();
  };
  await writeFile(path.join(cwd, "a.txt"), "base\n");
  const base = await commit("base");
  await git("branch", "base", base);
  await writeFile(path.join(cwd, "a.txt"), "one\n");
  const first = await commit("one");
  await writeFile(path.join(cwd, "a.txt"), "two\n");
  const second = await commit("two");
  const gitDir = await realpath(path.join(cwd, ".git"));
  const marker = path.join(root, "must-not-execute.txt");
  const summary = `Quoted ' message $(echo unsafe > "${marker.replace(/\\/g, "/")}")`;
  const plan: ValidatedReplayPlan = {
    workspaceId: "w",
    planId: "private-plan",
    revision: "c".repeat(64),
    previewId: "private-preview",
    branch: "main",
    originalHead: second,
    upstreamOid: base,
    ontoOid: base,
    steps: [
      {
        kind: "reword",
        commitId: "a".repeat(64),
        oid: first,
        summary,
        body: "Body\nwith two lines",
      },
      { kind: "pick", commitId: "b".repeat(64), oid: second },
    ],
    droppedCount: 0,
    survivingCount: 2,
  };
  const entryPoint = path.join(root, "trusted ' editor.mjs");
  const sourceEntry = pathToFileURL(
    path.resolve("src/features/workspaces/git-tools/replay-editor-entry.ts"),
  ).href;
  const wrapper = `import {runReplayEditor} from ${JSON.stringify(sourceEntry)};\nconst mode=process.argv[2];const target=process.argv[3];\nawait runReplayEditor(mode,target).catch(error=>{const code=/^GIT_TOOLS_[A-Z_]+$/.test(error.message)?error.message:'GIT_TOOLS_EDITOR_FAILED';process.stderr.write(code+'\\n');process.exitCode=1;});\n`;
  await writeFile(entryPoint, wrapper, { mode: 0o600 });
  const loader = await realpath(require.resolve("tsx"));
  const loaderBytes = await readFile(loader);
  const authority = new AbortController();
  let allowed = true;
  const ports: ReplayEditorPorts = {
    authorize: async (context) =>
      allowed &&
      context.workspaceId === "w" &&
      context.cwd === cwd &&
      context.sourceGeneration === "g1",
    resolvePlan: async (_context, id, revision) =>
      id === plan.planId && revision === plan.revision ? structuredClone(plan) : null,
    registeredMetadata: async () => ({ gitDir, commonGitDir: gitDir }),
    assertRegisteredMetadata: async (_context, metadata) => {
      if (metadata.gitDir !== gitDir || metadata.commonGitDir !== gitDir)
        throw new Error("GIT_TOOLS_METADATA_DENIED");
      await assertGitMetadataChildren(gitDir);
    },
    privateRoot,
    signal: authority.signal,
    trustedRuntime: async () => ({
      entryPoint,
      entryPointHash: createHash("sha256").update(wrapper).digest("hex"),
      loader: { path: loader, hash: createHash("sha256").update(loaderBytes).digest("hex") },
    }),
  };
  const record = { root, prepared: [] as PreparedReplayEditors[] };
  fixtures.push(record);
  const prepare = async () => {
    const value = await prepareReplayEditors(
      ports,
      { workspaceId: "w", cwd, sourceGeneration: "g1" },
      { planId: plan.planId, revision: plan.revision },
    );
    record.prepared.push(value);
    return value;
  };
  const state = async () => {
    await mkdir(path.join(gitDir, "rebase-merge"), { recursive: true });
    await writeFile(path.join(gitDir, "rebase-merge", "orig-head"), plan.originalHead + "\n");
    const todo = path.join(gitDir, "rebase-merge", "git-rebase-todo");
    await writeFile(todo, `pick ${first} one\npick ${second} two\n# Git comment\n`);
    return todo;
  };
  return {
    root,
    cwd,
    gitDir,
    git,
    plan,
    ports,
    prepare,
    state,
    marker,
    authority,
    deny: () => {
      allowed = false;
      authority.abort();
    },
  };
}
test("fixed editor grammar/messages/quoting never turn user messages into commands", () => {
  const steps: ValidatedReplayPlan["steps"] = [
    {
      kind: "reword",
      commitId: "a".repeat(64),
      oid: "b".repeat(40),
      summary: "'quoted' $(code)",
      body: "line\nnext",
    },
  ];
  expect(compileReplayTodo({ steps })).toBe("reword " + "b".repeat(40) + "\n");
  expect(replayMessage("'quoted' $(code)", "line\nnext")).toBe("'quoted' $(code)\n\nline\nnext\n");
  expect(quoteReplayEditorArgument("/trusted ' path/editor.js")).toBe(
    "'/trusted '\"'\"' path/editor.js'",
  );
  expect(() => quoteReplayEditorArgument("/trusted\nbad")).toThrow("RUNTIME_DENIED");
  expect(() => replayMessage("bad\nsummary")).toThrow("MESSAGE");
});
test("actual fixed helper startup writes only the bound todo and message targets", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  const todo = await f.state();
  await prepared.invoke("sequence", todo);
  expect(await readFile(todo, "utf8")).toBe(compileReplayTodo(f.plan));
  await writeFile(path.join(f.gitDir, "rebase-merge", "done"), `reword ${f.plan.steps[0]!.oid}\n`);
  const message = path.join(f.gitDir, "COMMIT_EDITMSG");
  await writeFile(message, "old message\n");
  await prepared.invoke("message", message);
  expect(await readFile(message, "utf8")).toBe(
    replayMessage(
      f.plan.steps[0]!.kind === "reword" ? f.plan.steps[0]!.summary : "",
      f.plan.steps[0]!.kind === "reword" ? f.plan.steps[0]!.body : undefined,
    ),
  );
  expect(existsSync(f.marker)).toBe(false);
});

test("resolved pick message uses the signed original commit and rejects a different stopped step", async () => {
  const f = await fixture();
  const first = f.plan.steps[0]!;
  f.plan.steps[0] = { kind: "pick", commitId: first.commitId, oid: first.oid };
  f.ports.resolveOriginalMessage = async (_context, oid) => {
    if (oid !== first.oid) return null;
    const commit = await f.git("cat-file", "commit", oid);
    return commit.slice(commit.indexOf("\n\n") + 2);
  };
  const prepared = await f.prepare();
  await f.state();
  await writeFile(path.join(f.gitDir, "rebase-merge", "done"), `pick ${first.oid}\n`);
  await writeFile(path.join(f.gitDir, "rebase-merge", "stopped-sha"), first.oid + "\n");
  const message = path.join(f.gitDir, "COMMIT_EDITMSG");
  await writeFile(message, "Injected current target text must not become the message\n");
  await prepared.invoke("message", message);
  expect(await readFile(message, "utf8")).toBe("one\n");
  await writeFile(path.join(f.gitDir, "rebase-merge", "stopped-sha"), f.plan.steps[1]!.oid + "\n");
  await writeFile(message, "Unchanged on mismatched marker\n");
  await expect(prepared.invoke("message", message)).rejects.toThrow("EDITOR_PLAN_MISMATCH");
  expect(await readFile(message, "utf8")).toBe("Unchanged on mismatched marker\n");
});

test("resolved pick never falls back to current message text when no original was issued", async () => {
  const f = await fixture();
  const first = f.plan.steps[0]!;
  f.plan.steps[0] = { kind: "pick", commitId: first.commitId, oid: first.oid };
  const prepared = await f.prepare();
  await f.state();
  await writeFile(path.join(f.gitDir, "rebase-merge", "done"), `pick ${first.oid}\n`);
  await writeFile(path.join(f.gitDir, "rebase-merge", "stopped-sha"), first.oid + "\n");
  const message = path.join(f.gitDir, "COMMIT_EDITMSG");
  await writeFile(message, "Unissued message remains unchanged\n");
  await expect(prepared.invoke("message", message)).rejects.toThrow("EDITOR_MESSAGE_STATE_DENIED");
  expect(await readFile(message, "utf8")).toBe("Unissued message remains unchanged\n");
});
test("actual helper denies foreign targets, nonce-data tampering and mismatched operation state", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  const todo = await f.state();
  const foreign = path.join(f.root, "foreign.txt");
  await writeFile(foreign, "unchanged\n");
  await expect(prepared.invoke("sequence", foreign)).rejects.toThrow("TARGET_DENIED");
  expect(await readFile(foreign, "utf8")).toBe("unchanged\n");
  await writeFile(path.join(f.gitDir, "rebase-merge", "orig-head"), "f".repeat(40) + "\n");
  await expect(prepared.invoke("sequence", todo)).rejects.toThrow("ADMISSION_DENIED");
  await writeFile(path.join(f.gitDir, "rebase-merge", "orig-head"), f.plan.originalHead + "\n");
  const env = await prepared.environment();
  const dataFile = path.join(env.AMBLE_REPLAY_EDITOR_DIRECTORY!, "plan.json");
  await writeFile(dataFile, (await readFile(dataFile, "utf8")) + "\n");
  await expect(prepared.invoke("sequence", todo)).rejects.toThrow("ADMISSION_DENIED");
});
test("actual helper rejects metadata junction redirection and leaves foreign contents intact", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  const todo = await f.state();
  const foreign = path.join(f.root, "foreign");
  await mkdir(foreign);
  await writeFile(path.join(foreign, "git-rebase-todo"), "foreign unchanged\n");
  await rm(path.join(f.gitDir, "rebase-merge"), { recursive: true });
  await symlink(
    foreign,
    path.join(f.gitDir, "rebase-merge"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(prepared.invoke("sequence", todo)).rejects.toThrow("METADATA_DENIED");
  expect(await readFile(path.join(foreign, "git-rebase-todo"), "utf8")).toBe("foreign unchanged\n");
  await unlink(path.join(f.gitDir, "rebase-merge"));
});
test("actual Git invokes the quoted fixed editors with typed reword data only", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  await runGitCommand(["rebase", "--interactive", "base"], {
    cwd: f.cwd,
    envOverlay: await prepared.environment(),
    signal: prepared.signal,
    ownProcessTree: true,
  });
  expect((await f.git("log", "-2", "--format=%s")).split("\n").filter(Boolean)).toEqual([
    "two",
    f.plan.steps[0]!.kind === "reword" ? f.plan.steps[0]!.summary : "",
  ]);
  expect(existsSync(f.marker)).toBe(false);
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("two\n");
});
test("actual squash editor message is selected from the bound executed plan prefix", async () => {
  const f = await fixture();
  f.plan.steps = [
    { kind: "pick", commitId: f.plan.steps[0]!.commitId, oid: f.plan.steps[0]!.oid },
    {
      kind: "squash",
      commitId: f.plan.steps[1]!.commitId,
      oid: f.plan.steps[1]!.oid,
      summary: "Combined summary",
      body: "Combined\nbody",
    },
  ];
  const prepared = await f.prepare();
  await runGitCommand(["rebase", "--interactive", "base"], {
    cwd: f.cwd,
    envOverlay: await prepared.environment(),
    signal: prepared.signal,
    ownProcessTree: true,
  });
  expect((await f.git("log", "-1", "--format=%s")).trim()).toBe("Combined summary");
  expect(await f.git("rev-list", "--count", "base..HEAD")).toBe("1\n");
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("two\n");
});
test("revision-checked metadata gateway retains an external edit instead of overwriting it", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  const todo = await f.state();
  const original = filesystemOwner.writeExplorerFile;
  const write = vi
    .spyOn(filesystemOwner, "writeExplorerFile")
    .mockImplementationOnce(async (input) => {
      await writeFile(path.join(input.root, input.relativePath), "external replacement\n");
      return original(input);
    });
  try {
    await expect(
      runReplayEditor("sequence", todo, { ...process.env, ...(await prepared.environment()) }),
    ).rejects.toThrow("TARGET_CHANGED");
    expect(await readFile(todo, "utf8")).toBe("external replacement\n");
  } finally {
    write.mockRestore();
  }
});
test("authority loss retires editor admission; unavailable runtime cannot silently fall back", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  f.deny();
  await prepared.dispose();
  await expect(prepared.environment()).rejects.toThrow("DENIED");
  f.ports.trustedRuntime = async () => {
    throw new Error("missing fixed entry");
  };
  const other = await fixture();
  other.ports.trustedRuntime = f.ports.trustedRuntime;
  await expect(other.prepare()).rejects.toThrow("EDITOR_UNAVAILABLE");
});
test("production Electron execPath is explicitly unavailable even with inherited Node-mode flags", async () => {
  const f = await fixture();
  const descriptor = Object.getOwnPropertyDescriptor(process.versions, "electron");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("ELECTRON_RUN_AS_NODE", "1");
  Object.defineProperty(process.versions, "electron", {
    configurable: true,
    value: "unqualified-installed-runtime",
  });
  try {
    await expect(f.prepare()).rejects.toThrow("EDITOR_UNAVAILABLE");
    expect(await readdir(f.ports.privateRoot)).toEqual([]);
  } finally {
    if (descriptor) Object.defineProperty(process.versions, "electron", descriptor);
    else Reflect.deleteProperty(process.versions, "electron");
    vi.unstubAllEnvs();
  }
});
test("prepared lifetime awaits the existing owned job proof after early parent exit", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  const pidFile = path.join(f.root, "resistant.pid");
  const code = `const {spawn}=require('node:child_process');const fs=require('node:fs');const child=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});require('node:fs').writeFileSync(process.argv[1],String(process.pid));setInterval(()=>{},1000)",process.argv[1]],{stdio:'ignore'});const wait=()=>{if(fs.existsSync(process.argv[1]))process.exit(0);else setTimeout(wait,10);};wait();`;
  const child = spawnOwnedPipedProcess(process.execPath, ["-e", code, pidFile], {
    cwd: f.cwd,
    env: process.env,
  });
  child.stdout.resume();
  child.stderr.resume();
  const exited = new Promise<void>((resolve, reject) => {
    child.once("exit", () => resolve());
    child.once("error", reject);
  });
  await prepared.attachOwnedGit(child);
  await exited;
  const pid = Number(await readFile(pidFile, "utf8"));
  await prepared.dispose();
  // A killed child whose parent already exited is a zombie until init reaps it, and
  // signal 0 still succeeds for a zombie. Wait for the pid to disappear or be a zombie.
  const isLive = (target: number): boolean => {
    try {
      process.kill(target, 0);
    } catch {
      return false;
    }
    try {
      return !/^\d+ \(.*\) Z /u.test(readFileSync(`/proc/${target}/stat`, "utf8"));
    } catch {
      return true;
    }
  };
  await vi.waitFor(() => expect(isLive(pid)).toBe(false), { timeout: 10000, interval: 50 });
});

test("prepared editor delivery revalidates script bytes and never uses a replaced entry", async () => {
  const f = await fixture();
  const prepared = await f.prepare();
  await f.state();
  const runtime = await f.ports.trustedRuntime();
  await writeFile(runtime.entryPoint, 'throw new Error("replacement must not launch");');
  await expect(prepared.environment()).rejects.toThrow("RUNTIME_DENIED");
  await expect(
    prepared.invoke("sequence", path.join(f.gitDir, "rebase-merge", "git-rebase-todo")),
  ).rejects.toThrow("RUNTIME_DENIED");
});
