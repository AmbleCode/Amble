import { afterEach, expect, test, vi } from "vitest";
import { writeFile, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import {
  ReplaySelfNodeBridge,
  nodeReplayReadiness,
  replayRuntimeIdentity,
  replayArtifactHash,
  type ReplaySelfNodeReadiness,
} from "./replay-self-node.js";
import { createExternalCommandProcessEnv } from "../../../server/amble-env.js";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
vi.mock("node:module", async () => {
  const actual = await vi.importActual<typeof import("node:module")>("node:module");
  const physical = await vi.importActual<typeof import("node:fs")>("node:fs");
  return {
    ...actual,
    createRequire: (filename: Parameters<typeof actual.createRequire>[0]) => {
      const load = actual.createRequire(filename);
      // The Electron cases below exercise identity/fuse refusal in Node; this
      // physical owner substitute is not an installed Electron qualification.
      return Object.assign((id: string) => (id === "original-fs" ? physical : load(id)), load);
    },
  };
});
const roots: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await realpath(
    await createTempDir("amble-self-node ' space-", { cleanup: "manual" }),
  );
  roots.push(root);
  const output = path.join(root, "helper.json");
  const entry = path.join(root, "fixed ' probe.mjs");
  await writeFile(
    entry,
    `import {writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(output)},JSON.stringify({nodeMode:process.env.ELECTRON_RUN_AS_NODE,node:process.versions.node,secretPresent:process.env.AMBLE_PASSWORD!==undefined,argv:process.argv.slice(2)}));`,
  );
  const readiness = await nodeReplayReadiness({
    path: entry,
    sha256: await replayArtifactHash(entry),
  });
  let current: ReplaySelfNodeReadiness | null = readiness;
  const bridge = new ReplaySelfNodeBridge({ readiness: async () => current }, readiness);
  return {
    root,
    entry,
    output,
    readiness,
    bridge,
    replaceOwner: (value: ReplaySelfNodeReadiness | null) => {
      current = value;
    },
  };
}
async function run(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const child = spawnOwnedPipedProcess(command, args, { cwd, env });
  child.stdout.resume();
  child.stderr.resume();
  await new Promise<void>((resolve, reject) => {
    child.once("error", () => {
      void child.stop().then(() => reject(new Error("probe failed")), reject);
    });
    child.once("exit", (code: number | null) => {
      void child.stop().then(() => {
        if (code === 0) return resolve();
        return reject(new Error("probe failed"));
      }, reject);
    });
  });
}
test("self-node control is restored only after external sanitization for the fixed child", async () => {
  const f = await fixture();
  vi.stubEnv("AMBLE_PASSWORD", "must-not-be-forwarded");
  vi.stubEnv("ELECTRON_RUN_AS_NODE", "0");
  vi.stubEnv("ELECTRON_NO_ATTACH_CONSOLE", "1");
  const overlay = {
    AMBLE_REPLAY_EDITOR_NONCE: "a".repeat(64),
    ELECTRON_RUN_AS_NODE: "0",
    AMBLE_PASSWORD: "untrusted-overlay",
  };
  expect(
    createExternalCommandProcessEnv("git", process.env, overlay).ELECTRON_RUN_AS_NODE,
  ).toBeUndefined();
  const launch = await f.bridge.direct("sequence", "literal target", overlay);
  expect(launch.command).toBe(process.execPath);
  expect(launch.env.ELECTRON_RUN_AS_NODE).toBe("1");
  expect(launch.env.AMBLE_PASSWORD).toBeUndefined();
  expect(launch.env.ELECTRON_NO_ATTACH_CONSOLE).toBeUndefined();
  await run(launch.command, launch.args, f.root, launch.env);
  expect(JSON.parse(await readFile(f.output, "utf8"))).toMatchObject({
    nodeMode: "1",
    secretPresent: false,
    argv: ["sequence", "literal target"],
  });
});
test("every delivery rejects changed entry bytes or an owner replacement instead of refreshing trust", async () => {
  const f = await fixture();
  await f.bridge.editorCommands();
  await writeFile(f.entry, 'throw new Error("replaced");');
  await expect(f.bridge.editorCommands()).rejects.toThrow("RUNTIME_DENIED");
  await expect(f.bridge.direct("message", "target", {})).rejects.toThrow("RUNTIME_DENIED");
  f.replaceOwner({
    ...f.readiness,
    entry: { path: f.entry, sha256: await replayArtifactHash(f.entry) },
  });
  await expect(f.bridge.validate()).rejects.toThrow("RUNTIME_DENIED");
});
test("unknown/disabled Electron readiness and unverified ASAR entries refuse before launch", async () => {
  const f = await fixture();
  const runner = path.join(f.root, "fixed-runner.js");
  const archive = path.join(f.root, "app.asar");
  await writeFile(runner, "fixed runner");
  await writeFile(archive, "owned archive");
  const descriptor = Object.getOwnPropertyDescriptor(process.versions, "electron");
  Object.defineProperty(process.versions, "electron", {
    configurable: true,
    value: "fixture-identity-only",
  });
  try {
    for (const fuseRunAsNode of ["unknown", "disabled"] as const) {
      const value: ReplaySelfNodeReadiness = {
        ...f.readiness,
        kind: "electron",
        fuseRunAsNode,
        runner: { path: runner, sha256: await replayArtifactHash(runner) },
      };
      const bridge = new ReplaySelfNodeBridge({ readiness: async () => value }, value);
      await expect(bridge.editorCommands()).rejects.toThrow("UNAVAILABLE");
    }
    const value: ReplaySelfNodeReadiness = {
      ...f.readiness,
      kind: "electron",
      fuseRunAsNode: "enabled",
      runner: { path: runner, sha256: await replayArtifactHash(runner) },
      entry: {
        path: path.join(archive, "fixed-entry.js"),
        sha256: "a".repeat(64),
        archive: { path: archive, sha256: await replayArtifactHash(archive) },
      },
    };
    value.qualification = { nodeMode: true, identity: replayRuntimeIdentity(value) };
    await expect(
      new ReplaySelfNodeBridge({ readiness: async () => value }, value).validate(),
    ).rejects.toThrow("RUNTIME_DENIED");
  } finally {
    if (descriptor) Object.defineProperty(process.versions, "electron", descriptor);
    else Reflect.deleteProperty(process.versions, "electron");
  }
});
test("actual Git scoped editor flag reaches only the trusted probe, never the hook", async () => {
  const f = await fixture();
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd: f.root })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "commit.gpgsign", "false");
  await git("config", "core.autocrlf", "false");
  await git("config", "core.hooksPath", ".git/hooks");
  await writeFile(path.join(f.root, "a.txt"), "base\n");
  await git("add", "--", "a.txt");
  await git("commit", "-m", "base");
  await git("branch", "base");
  await writeFile(path.join(f.root, "a.txt"), "next\n");
  await git("add", "--", "a.txt");
  await git("commit", "-m", "next");
  const hookOutput = path.join(f.root, "hook.txt");
  const quote = (value: string) => "'" + value.replace(/'/g, "'\"'\"'") + "'";
  await writeFile(
    path.join(f.root, ".git", "hooks", "pre-rebase"),
    `#!/bin/sh\nprintf '%s' "\${ELECTRON_RUN_AS_NODE-unset}" > ${quote(hookOutput.replace(/\\/g, "/"))}\n`,
    { mode: 0o755 },
  );
  vi.stubEnv("ELECTRON_RUN_AS_NODE", "1");
  const commands = await f.bridge.editorCommands();
  expect(commands.GIT_SEQUENCE_EDITOR).toMatch(/^ELECTRON_RUN_AS_NODE=1 /);
  await runGitCommand(["rebase", "--interactive", "--no-autosquash", "--no-update-refs", "base"], {
    cwd: f.root,
    envOverlay: commands,
    ownProcessTree: true,
  });
  expect(await readFile(hookOutput, "utf8")).toBe("unset");
  expect(JSON.parse(await readFile(f.output, "utf8")).nodeMode).toBe("1");
});
