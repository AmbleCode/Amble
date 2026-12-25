import { test, expect } from "vitest";
import { createOpencodeClient } from "@opencode-ai/sdk/v2/client";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import {
  openCodeAccountEnv,
  openCodeDataHome,
  openCodeHomeKey,
  createOpenCodeContinuationResolver,
  createOpenCodeSnapshotLinker,
} from "./index.js";
import { removeTempDirSync } from "../../../../test-utils/temp-dir.js";

// Explicit opt-in: no account, native sign-in or model request is used.
const binary = process.env.AMBLE_OPENCODE_ACCOUNT_FIXTURE_BINARY;
test.skipIf(!binary)(
  "native DB continuation retains shell-only history, combined rewind, archive and reopen",
  async () => {
    const fixtureBase = process.env.AMBLE_OPENCODE_ACCOUNT_FIXTURE_ROOT ?? tmpdir();
    mkdirSync(fixtureBase, { recursive: true });
    const root = realpathSync(mkdtempSync(path.join(fixtureBase, "ocs-")));
    const project = path.join(root, "project");
    mkdirSync(project);
    const baseEnv = {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      COMSPEC: process.env.COMSPEC,
      HOME: root,
      USERPROFILE: root,
      TEMP: root,
      TMP: root,
      OPENCODE_TEST_HOME: root,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: path.join(root, "no-global-config"),
      OPENCODE_DISABLE_MODELS_FETCH: "1",
      OPENCODE_DISABLE_AUTOUPDATE: "1",
      OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
      OPENCODE_DISABLE_PROJECT_CONFIG: "1",
      OPENCODE_CONFIG_CONTENT: JSON.stringify({
        enabled_providers: [],
        plugin: [],
        snapshot: true,
      }),
    };
    const git = (args: string[]) =>
      execFileSync("git", ["-c", "core.longpaths=true", "-c", "core.symlinks=true", ...args], {
        cwd: project,
        env: baseEnv,
        encoding: "utf8",
      }).trim();
    const homes = [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
    ].map((id) => ({ env: openCodeAccountEnv(path.join(root, `cli-account-${id}`), "openai") }));
    const children: ChildProcess[] = [];
    const start = async (env: NodeJS.ProcessEnv) => {
      const child = spawn(binary!, ["serve", "--hostname", "127.0.0.1", "--port", "0"], {
        cwd: project,
        env: { ...env, ...baseEnv },
        stdio: ["ignore", "pipe", "pipe"],
      });
      children.push(child);
      let output = "";
      const url = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Native fixture startup failed")), 30000);
        const fail = () => {
          clearTimeout(timer);
          reject(new Error("Native fixture startup failed"));
        };
        child.once("error", fail);
        child.once("exit", fail);
        child.stdout!.on("data", (chunk) => {
          output = (output + chunk.toString()).slice(-8192);
          const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
          if (match) {
            clearTimeout(timer);
            resolve(match[0]);
          }
        });
        // Consume but never log or expose native stderr.
        child.stderr!.on("data", () => undefined);
      });
      const client = createOpencodeClient({
        baseUrl: url,
        directory: project,
        fetch: (request, init) => fetch(request, { ...init, signal: AbortSignal.timeout(15000) }),
      });
      const stop = async () => {
        if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
        const exit = once(child, "exit");
        child.kill();
        await exit;
      };
      return { client, stop };
    };
    try {
      git(["init", "--quiet"]);
      const file = path.join(project, "file.txt");
      writeFileSync(file, "before\n");
      git(["add", "file.txt"]);
      git([
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "--quiet",
        "-m",
        "fixture",
      ]);
      const a = await start(homes[0]!.env);
      const created = await a.client.session.create({
        directory: project,
        title: "Credential-free fixture",
      });
      expect(created.error).toBeUndefined();
      const session = created.data!;
      const nativeProject = (await a.client.project.current({ directory: project })).data!;
      const nativePath = (await a.client.path.get({ directory: project })).data!;
      // Native shell writes its own user/assistant messages without calling an LLM.
      const shell = await a.client.session.shell({
        sessionID: session.id,
        directory: project,
        agent: "build",
        model: { providerID: "fixture", modelID: "no-inference" },
        command: "echo native-fixture",
      });
      expect(shell.error).toBeUndefined();
      const messages = (
        await a.client.session.messages({ sessionID: session.id, directory: project })
      ).data!;
      expect(messages).toHaveLength(2);
      expect(messages[1]!.info.role).toBe("assistant");
      const snapshot = path.join(
        openCodeDataHome(homes[0]!.env),
        "snapshot",
        nativeProject.id,
        createHash("sha1").update(nativePath.worktree).digest("hex"),
      );
      mkdirSync(snapshot, { recursive: true });
      git(["init", "--bare", "--quiet", snapshot]);
      git(["--git-dir", snapshot, "config", "core.longpaths", "true"]);
      git(["--git-dir", snapshot, "--work-tree", project, "add", "file.txt"]);
      const tree = git(["--git-dir", snapshot, "write-tree"]);
      const patchId = `prt_${"z".repeat(26)}`;
      const patch = await a.client.part.update({
        sessionID: session.id,
        messageID: messages[1]!.info.id,
        partID: patchId,
        directory: project,
        part: {
          id: patchId,
          sessionID: session.id,
          messageID: messages[1]!.info.id,
          type: "patch",
          hash: tree,
          files: [file],
        },
      });
      expect(patch.error).toBeUndefined();
      const history = (
        await a.client.session.messages({ sessionID: session.id, directory: project })
      ).data!;
      await a.stop();
      const originKey = openCodeHomeKey(openCodeDataHome(homes[0]!.env));
      const storage = await createOpenCodeContinuationResolver(() => homes, {
        managedAccountRoot: root,
      })({ homeKey: originKey, sessionId: session.id, cwd: project });
      const b = await start({ ...homes[1]!.env, OPENCODE_DB: storage.database });
      const selected = (await b.client.session.get({ sessionID: session.id, directory: project }))
        .data!;
      await createOpenCodeSnapshotLinker(
        () => homes,
        root,
      )({
        originKey,
        selectedKey: openCodeHomeKey(openCodeDataHome(homes[1]!.env)),
        sessionId: session.id,
        cwd: project,
        origin: { session, project: nativeProject, worktree: nativePath.worktree },
        selected: {
          session: selected,
          project: (await b.client.project.current({ directory: project })).data!,
          worktree: (await b.client.path.get({ directory: project })).data!.worktree,
        },
      });
      expect(
        (await b.client.session.messages({ sessionID: session.id, directory: project })).data,
      ).toEqual(history);
      writeFileSync(file, "after\n");
      const reverted = await b.client.session.revert({
        sessionID: session.id,
        directory: project,
        messageID: history[0]!.info.id,
      });
      expect(reverted.error).toBeUndefined();
      expect(reverted.data!.revert?.messageID).toBe(history[0]!.info.id);
      expect(readFileSync(file, "utf8")).toBe("before\n");
      const restored = await b.client.session.unrevert({
        sessionID: session.id,
        directory: project,
      });
      expect(restored.error).toBeUndefined();
      expect(readFileSync(file, "utf8")).toBe("after\n");
      expect(
        (await b.client.session.messages({ sessionID: session.id, directory: project })).data,
      ).toEqual(history);
      expect(
        (
          await b.client.session.update({
            sessionID: session.id,
            directory: project,
            time: { archived: Date.now() },
          })
        ).error,
      ).toBeUndefined();
      expect(
        (await b.client.session.get({ sessionID: session.id, directory: project })).data!.time
          .archived,
      ).toBeTypeOf("number");
      await b.stop();
      const reopened = await start({ ...homes[1]!.env, OPENCODE_DB: storage.database });
      expect(
        (
          await reopened.client.session.update({
            sessionID: session.id,
            directory: project,
            time: { archived: 0 },
          })
        ).error,
      ).toBeUndefined();
      expect(
        (await reopened.client.session.messages({ sessionID: session.id, directory: project }))
          .data,
      ).toEqual(history);
      await reopened.stop();
    } finally {
      for (const child of children)
        if (child.pid && child.exitCode === null && child.signalCode === null) {
          const exited = once(child, "exit");
          child.kill();
          await exited;
        }
      const relative = path.relative(realpathSync(fixtureBase), root);
      if (!relative.startsWith("..") && !path.isAbsolute(relative)) removeTempDirSync(root);
    }
  },
  90000,
);
