// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { setProcessSpawnBackend } from "@getpaseo/plugin/internal/process-backend";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createProcessLauncher } from "../process-launcher/index.js";
import { flushGitCommandTrace } from "./git-command-trace.js";
import { runGitCommand } from "./run-git-command.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

describe("git command trace", () => {
  const tempDirectories: string[] = [];

  afterEach(async () => {
    vi.unstubAllEnvs();
    await Promise.all(tempDirectories.splice(0).map((directory) => removeTempDir(directory)));
  });

  it("writes one asynchronous settlement record for a real git process", async () => {
    const directory = await createTempDir("paseo-git-trace-", { cleanup: "manual" });
    tempDirectories.push(directory);
    const tracePath = path.join(directory, "git.jsonl");
    vi.stubEnv("PASEO_GIT_TRACE_FILE", tracePath);

    await runGitCommand(["--version"], { cwd: directory });
    await flushGitCommandTrace();

    const events = (await readFile(tracePath, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "git_command",
      event: "settled",
      args: ["--version"],
      cwd: directory,
      queue: {
        submitted: { active: 0, pending: 0 },
        started: expect.objectContaining({
          active: expect.any(Number),
          pending: expect.any(Number),
        }),
      },
      queueWaitMs: expect.any(Number),
      spawnCallMs: expect.any(Number),
      pid: expect.any(Number),
      outcome: "closed",
      exitCode: 0,
      signal: null,
      durationMs: expect.any(Number),
    });
  });

  it.runIf(process.platform === "linux")(
    "records the spawned pid on the async spawn event when the proxy process launcher is active",
    async () => {
      const directory = await createTempDir("paseo-git-trace-proxy-", { cleanup: "manual" });
      tempDirectories.push(directory);
      const tracePath = path.join(directory, "git-proxy.jsonl");
      vi.stubEnv("PASEO_GIT_TRACE_FILE", tracePath);

      const launcher = createProcessLauncher({ mode: "proxy" });
      await launcher.start();
      setProcessSpawnBackend(launcher);
      try {
        await runGitCommand(["--version"], { cwd: directory });
      } finally {
        setProcessSpawnBackend(null);
        await launcher.close();
      }
      await flushGitCommandTrace();

      const events = (await readFile(tracePath, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        kind: "git_command",
        event: "settled",
        pid: expect.any(Number),
        outcome: "closed",
        exitCode: 0,
      });
    },
  );
});
