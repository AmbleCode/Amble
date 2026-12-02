// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { createTestLogger } from "../../../test-utils/test-logger.js";
import * as executableResolution from "../../../executable-resolution/executable-resolution.js";
import type { AgentProvider } from "../agent-sdk-types.js";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";

import { ClaudeAgentClient } from "./claude/agent.js";
import { CodexAppServerAgentClient, findDefaultCodexBinary } from "./codex-app-server-agent.js";
import { OpenCodeAgentClient } from "./opencode-agent.js";

const originalEnv = {
  LOCALAPPDATA: process.env.LOCALAPPDATA,
  PATH: process.env.PATH,
  PATHEXT: process.env.PATHEXT,
};
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function isolatePathTo(dir: string): void {
  process.env.PATH = dir;
  if (process.platform === "win32") {
    process.env.PATHEXT = ".CMD";
  }
}

function isolateCodexDefaultDiscoveryTo(dir: string): void {
  isolatePathTo(dir);
  if (process.platform === "win32") {
    process.env.LOCALAPPDATA = dir;
  }
}

afterEach(() => {
  if (originalEnv.LOCALAPPDATA === undefined) {
    delete process.env.LOCALAPPDATA;
  } else {
    process.env.LOCALAPPDATA = originalEnv.LOCALAPPDATA;
  }
  for (const key of ["PATH", "PATHEXT"] as const) {
    if (originalEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = originalEnv[key];
    }
  }
  for (const dir of tempDirs.splice(0)) {
    // Windows can briefly retain a lock on the copied executable after its probe exits.
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

describe("default provider availability", () => {
  test("Codex reports unavailable when the default command cannot be resolved", async () => {
    const binDir = makeTempDir("provider-availability-codex-");
    isolateCodexDefaultDiscoveryTo(binDir);
    const client = new CodexAppServerAgentClient(createTestLogger());

    await expect(client.isAvailable()).resolves.toBe(false);
  });

  test.each([
    { state: "available", probeResult: true },
    { state: "unavailable", probeResult: false },
  ])(
    "Codex reports $state from a Microsoft Store install path when PATH misses codex",
    async ({ probeResult }) => {
      const originalPlatform = Object.getOwnPropertyDescriptor(process, "platform")!;
      const originalLocalAppData = process.env.LOCALAPPDATA;
      const root = makeTempDir("provider-availability-codex-store-");
      const emptyPathDir = join(root, "empty-path");
      const codexBinDir = join(
        root,
        "Packages",
        "OpenAI.Codex_abc123",
        "LocalCache",
        "Local",
        "OpenAI",
        "Codex",
        "bin",
      );
      const codexExe = join(codexBinDir, "codex.exe");
      mkdirSync(emptyPathDir, { recursive: true });
      mkdirSync(codexBinDir, { recursive: true });
      writeFileSync(codexExe, "authored Store candidate; never executed");
      const restoreMocks: Array<() => void> = [];
      try {
        Object.defineProperty(process, "platform", { value: "win32", writable: true });
        process.env.LOCALAPPDATA = root;
        isolatePathTo(emptyPathDir);
        process.env.PATHEXT = ".EXE";
        const find = vi.spyOn(executableResolution, "findExecutable").mockResolvedValue(null);
        restoreMocks.push(() => find.mockRestore());
        const probe = vi
          .spyOn(executableResolution, "probeExecutable")
          .mockResolvedValue(probeResult);
        restoreMocks.push(() => probe.mockRestore());
        const client = new CodexAppServerAgentClient(createTestLogger());

        await expect(findDefaultCodexBinary()).resolves.toBe(probeResult ? codexExe : null);
        await expect(client.isAvailable()).resolves.toBe(probeResult);
        expect(find).toHaveBeenCalledWith("codex");
        expect(probe).toHaveBeenCalledTimes(2);
        expect(probe.mock.calls).toEqual([[codexExe], [codexExe]]);
      } finally {
        for (const restore of restoreMocks) {
          restore();
        }
        Object.defineProperty(process, "platform", originalPlatform);
        if (originalLocalAppData === undefined) {
          delete process.env.LOCALAPPDATA;
        } else {
          process.env.LOCALAPPDATA = originalLocalAppData;
        }
      }
    },
  );

  test("Claude reports unavailable when the default command cannot be resolved", async () => {
    const binDir = makeTempDir("provider-availability-claude-");
    isolatePathTo(binDir);
    const client = new ClaudeAgentClient({ logger: createTestLogger() });

    await expect(client.isAvailable()).resolves.toBe(false);
  });

  test("OpenCode reports unavailable when the default command cannot be resolved", async () => {
    const binDir = makeTempDir("provider-availability-opencode-");
    isolatePathTo(binDir);
    const client = new OpenCodeAgentClient(createTestLogger());

    await expect(client.isAvailable()).resolves.toBe(false);
  });

  test("AgentManager reports Codex unavailable without throwing", async () => {
    const binDir = makeTempDir("provider-availability-manager-bin-");
    isolateCodexDefaultDiscoveryTo(binDir);
    const workdir = makeTempDir("provider-availability-manager-work-");
    const storage = new AgentStorage(join(workdir, "agents"), createTestLogger());
    const manager = new AgentManager({
      clients: {
        codex: new CodexAppServerAgentClient(createTestLogger()),
      },
      registry: storage,
      logger: createTestLogger(),
    });

    await expect(manager.listProviderAvailability()).resolves.toEqual([
      {
        provider: "codex",
        available: false,
        error: null,
      },
    ]);
  });

  test("resumeAgentFromPersistence stops before provider spawn when Codex is unavailable", async () => {
    const binDir = makeTempDir("provider-availability-resume-bin-");
    isolateCodexDefaultDiscoveryTo(binDir);
    const workdir = makeTempDir("provider-availability-resume-work-");
    const storage = new AgentStorage(join(workdir, "agents"), createTestLogger());
    const manager = new AgentManager({
      clients: {
        codex: new CodexAppServerAgentClient(createTestLogger()),
      },
      registry: storage,
      logger: createTestLogger(),
    });

    await expect(
      manager.resumeAgentFromPersistence(
        {
          provider: "codex" as AgentProvider,
          sessionId: "missing-codex-session",
          metadata: {
            provider: "codex",
            cwd: workdir,
          },
        },
        { cwd: workdir },
      ),
    ).rejects.toThrow("Provider 'codex' is not available");
  });
});
