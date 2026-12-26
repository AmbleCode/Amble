// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  buildWorkspaceScriptPayloads,
  createScriptStatusEmitter,
  readPaseoConfigForProjection,
} from "./script-status-projection.js";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import { buildServiceTunnelExposureId } from "./tunnels/index.js";
import type { ScriptHealthState } from "./script-health-monitor.js";
import { TunnelManager, type RegisteredTunnelProvider } from "./tunnels/index.js";
import { ScriptRouteStore } from "./service-proxy.js";
import { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import { createTestProjectConfigStore } from "../test-utils/project-config-store.js";
import type { PaseoConfig } from "@getpaseo/protocol/paseo-config-schema";
import { createTestLogger } from "../test-utils/test-logger.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

function createWorkspaceRepo(options?: {
  branchName?: string;
  paseoConfig?: Record<string, unknown>;
}): { tempDir: string; repoDir: string; cleanup: () => void } {
  const tempDir = realpathSync(createTempDirSync("script-projection-", { cleanup: "manual" }));
  const repoDir = path.join(tempDir, "repo");
  mkdirSync(repoDir, { recursive: true });
  execFileSync("git", ["init", "-b", options?.branchName ?? "main"], {
    cwd: repoDir,
    stdio: "pipe",
  });
  execFileSync("git", ["config", "user.email", "test@test.com"], {
    cwd: repoDir,
    stdio: "pipe",
  });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir, stdio: "pipe" });
  writeFileSync(path.join(repoDir, "README.md"), "hello\n");
  if (options?.paseoConfig) {
    writeFileSync(path.join(repoDir, "paseo.json"), JSON.stringify(options.paseoConfig, null, 2));
  }
  execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-m", "initial"], {
    cwd: repoDir,
    stdio: "pipe",
  });

  return {
    tempDir,
    repoDir,
    cleanup: () => {
      removeTempDirSync(tempDir);
    },
  };
}

async function loadConfig(repoRoot: string): Promise<PaseoConfig | null> {
  const result = await createTestProjectConfigStore().read(repoRoot);
  return result.ok ? result.config : null;
}

async function buildPayloads(input: {
  workspaceId: string;
  workspaceDirectory: string;
  paseoConfig?: PaseoConfig | null;
  runtimeStore: WorkspaceScriptRuntimeStore;
  tunnelManager?: TunnelManager | null;
  resolveHealth?: (scriptName: string) => ScriptHealthState | null;
  serviceProxy?: Parameters<typeof buildWorkspaceScriptPayloads>[0]["serviceProxy"];
  daemonPort?: number | null;
  serviceProxyPublicBaseUrl?: string | null;
  gitMetadata?: { projectSlug: string; currentBranch: string | null };
}) {
  const paseoConfig =
    input.paseoConfig !== undefined
      ? input.paseoConfig
      : await loadConfig(input.workspaceDirectory);
  return buildWorkspaceScriptPayloads({
    workspaceId: input.workspaceId,
    paseoConfig,
    runtimeStore: input.runtimeStore,
    tunnelManager: input.tunnelManager,
    resolveHealth: input.resolveHealth,
    workspaceDirectory: input.workspaceDirectory,
    serviceProxy: input.serviceProxy,
    daemonPort: input.daemonPort,
    serviceProxyPublicBaseUrl: input.serviceProxyPublicBaseUrl,
    gitMetadata: input.gitMetadata,
  });
}

function createFakeTunnelProvider(): {
  provider: RegisteredTunnelProvider;
  emit: (event: Parameters<Parameters<RegisteredTunnelProvider["open"]>[2]["onEvent"]>[0]) => void;
  closeCalls: number;
} {
  let activeCallbacks: Parameters<RegisteredTunnelProvider["open"]>[2] | null = null;
  const state = {
    closeCalls: 0,
    emit(event: Parameters<Parameters<RegisteredTunnelProvider["open"]>[2]["onEvent"]>[0]) {
      activeCallbacks?.onEvent(event);
    },
    provider: {
      id: "cloudflared",
      pluginId: "cloudflared-tunnel",
      label: "Cloudflare Tunnel",
      status: async () => ({ status: "available" as const, detail: "quick tunnel" }),
      open(_id, _target, callbacks) {
        activeCallbacks = callbacks;
        return {
          async close() {
            state.closeCalls += 1;
            callbacks.onClosed();
          },
        };
      },
    } satisfies RegisteredTunnelProvider,
  };
  return state;
}

describe("script-status-projection", () => {
  it("defaults omitted workspace script terminal ids to null", () => {
    expect(
      WorkspaceScriptPayloadSchema.parse({
        scriptName: "typecheck",
        type: "script",
        hostname: "typecheck",
        port: null,
        proxyUrl: null,
        lifecycle: "stopped",
        health: null,
        exitCode: 0,
      }).terminalId,
    ).toBeNull();
  });

  it("projects plain scripts and services with no legacy local proxy URL", async () => {
    const workspaceId = "workspace-plain-and-service";
    const workspace = createWorkspaceRepo({
      paseoConfig: {
        scripts: {
          typecheck: { command: "npm run typecheck" },
          web: { type: "service", command: "npm run web", port: 3000 },
        },
      },
    });
    const runtimeStore = new WorkspaceScriptRuntimeStore();
    runtimeStore.set({
      workspaceId,
      scriptName: "typecheck",
      type: "script",
      lifecycle: "stopped",
      terminalId: "term-script",
      exitCode: 0,
    });

    try {
      expect(
        await buildPayloads({
          workspaceId,
          workspaceDirectory: workspace.repoDir,
          runtimeStore,
        }),
      ).toEqual([
        {
          scriptName: "typecheck",
          type: "script",
          hostname: "typecheck",
          port: null,
          localProxyUrl: null,
          publicProxyUrl: null,
          proxyUrl: null,
          tunnel: null,
          lifecycle: "stopped",
          health: null,
          exitCode: 0,
          terminalId: "term-script",
        },
        {
          scriptName: "web",
          type: "service",
          hostname: "web",
          port: 3000,
          localProxyUrl: null,
          publicProxyUrl: null,
          proxyUrl: null,
          tunnel: null,
          lifecycle: "stopped",
          health: null,
          exitCode: null,
          terminalId: null,
        },
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("builds service hostnames from service-provided git metadata", async () => {
    const workspaceId = "workspace-service-metadata";
    const workspace = createWorkspaceRepo({
      branchName: "local-branch-that-should-not-be-read",
      paseoConfig: {
        scripts: {
          web: { type: "service", command: "npm run web", port: 3000 },
        },
      },
    });
    const routeStore = new ScriptRouteStore();
    const runtimeStore = new WorkspaceScriptRuntimeStore();

    try {
      const payloads = await buildPayloads({
        workspaceId,
        workspaceDirectory: workspace.repoDir,
        serviceProxy: routeStore,
        runtimeStore,
        daemonPort: 6767,
        gitMetadata: {
          projectSlug: "service-provided",
          currentBranch: "feature/from-service",
        },
      });

      expect(payloads).toEqual([
        {
          scriptName: "web",
          type: "service",
          hostname: "web--feature-from-service--service-provided.localhost",
          port: 3000,
          localProxyUrl: "http://web--feature-from-service--service-provided.localhost:6767",
          publicProxyUrl: null,
          proxyUrl: "http://web--feature-from-service--service-provided.localhost:6767",
          tunnel: null,
          lifecycle: "stopped",
          health: null,
          exitCode: null,
          terminalId: null,
        },
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("projects local and public service URLs while keeping proxyUrl public-first", async () => {
    const workspaceId = "workspace-public-service";
    const workspace = createWorkspaceRepo({
      paseoConfig: {
        scripts: {
          web: { type: "service", command: "npm run web", port: 3000 },
        },
      },
    });
    const routeStore = new ScriptRouteStore();
    const runtimeStore = new WorkspaceScriptRuntimeStore();

    try {
      expect(
        await buildPayloads({
          workspaceId,
          workspaceDirectory: workspace.repoDir,
          serviceProxy: routeStore,
          runtimeStore,
          daemonPort: 6767,
          serviceProxyPublicBaseUrl: "https://services.example.com",
          gitMetadata: { projectSlug: "repo", currentBranch: "feature/card" },
        }),
      ).toEqual([
        {
          scriptName: "web",
          type: "service",
          hostname: "web--feature-card--repo.localhost",
          port: 3000,
          localProxyUrl: "http://web--feature-card--repo.localhost:6767",
          // Public links are granted explicitly per service; a configured base URL alone
          // never publishes one, so the projection keeps the local URL.
          publicProxyUrl: null,
          proxyUrl: "http://web--feature-card--repo.localhost:6767",
          tunnel: null,
          lifecycle: "stopped",
          health: null,
          exitCode: null,
          terminalId: null,
        },
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("overlays runtime port, health, and active tunnel state onto running services", async () => {
    const workspaceId = "workspace-running-service";
    const workspace = createWorkspaceRepo({
      paseoConfig: {
        scripts: {
          web: { type: "service", command: "npm run web" },
        },
      },
    });
    const runtimeStore = new WorkspaceScriptRuntimeStore();
    runtimeStore.set({
      workspaceId,
      scriptName: "web",
      type: "service",
      lifecycle: "running",
      terminalId: "term-web",
      exitCode: null,
      port: 4321,
    });
    const tunnelManager = new TunnelManager();
    const fake = createFakeTunnelProvider();
    tunnelManager.registerProvider(fake.provider);
    await tunnelManager.expose({
      id: buildServiceTunnelExposureId(workspaceId, "web"),
      providerId: "cloudflared",
      host: "127.0.0.1",
      port: 4321,
      waitForReady: false,
    });

    try {
      const connecting = await buildPayloads({
        workspaceId,
        workspaceDirectory: workspace.repoDir,
        runtimeStore,
        tunnelManager,
        resolveHealth: () => "healthy",
      });
      expect(connecting).toEqual([
        {
          scriptName: "web",
          executionId: expect.any(String),
          type: "service",
          hostname: "web",
          port: 4321,
          localProxyUrl: null,
          publicProxyUrl: null,
          proxyUrl: null,
          tunnel: {
            exposureId: "service:workspace-running-service:web",
            providerId: "cloudflared",
            state: "connecting",
            url: null,
            stability: null,
            detail: null,
            error: null,
          },
          lifecycle: "running",
          health: "healthy",
          exitCode: null,
          terminalId: "term-web",
        },
      ]);

      fake.emit({
        type: "ready",
        url: "https://demo.trycloudflare.com",
        stability: "ephemeral",
      });

      const ready = await buildPayloads({
        workspaceId,
        workspaceDirectory: workspace.repoDir,
        runtimeStore,
        tunnelManager,
        resolveHealth: () => "healthy",
      });
      expect(ready).toEqual([
        {
          scriptName: "web",
          type: "service",
          hostname: "web",
          port: 4321,
          localProxyUrl: null,
          publicProxyUrl: "https://demo.trycloudflare.com",
          proxyUrl: "https://demo.trycloudflare.com",
          tunnel: {
            exposureId: "service:workspace-running-service:web",
            providerId: "cloudflared",
            state: "ready",
            url: "https://demo.trycloudflare.com",
            stability: "ephemeral",
            detail: null,
            error: null,
          },
          lifecycle: "running",
          health: "healthy",
          exitCode: null,
          terminalId: "term-web",
          executionId: expect.any(String),
        },
      ]);
    } finally {
      await tunnelManager.closeAll();
      workspace.cleanup();
    }
  });

  it("maps internal pending health to null on the wire", async () => {
    const workspaceId = "workspace-pending-health";
    const workspace = createWorkspaceRepo({
      paseoConfig: {
        scripts: {
          web: { type: "service", command: "npm run web" },
        },
      },
    });
    const runtimeStore = new WorkspaceScriptRuntimeStore();
    runtimeStore.set({
      workspaceId,
      scriptName: "web",
      type: "service",
      lifecycle: "running",
      terminalId: "term-web",
      exitCode: null,
      port: 4321,
    });

    try {
      expect(
        await buildPayloads({
          workspaceId,
          workspaceDirectory: workspace.repoDir,
          runtimeStore,
          resolveHealth: () => "pending",
        }),
      ).toEqual([
        {
          scriptName: "web",
          type: "service",
          hostname: "web",
          port: 4321,
          localProxyUrl: null,
          publicProxyUrl: null,
          proxyUrl: null,
          tunnel: null,
          lifecycle: "running",
          health: null,
          exitCode: null,
          terminalId: "term-web",
          executionId: expect.any(String),
        },
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("includes orphaned running runtime entries even after config removal", async () => {
    const workspaceId = "workspace-orphaned-service";
    const workspace = createWorkspaceRepo();
    const runtimeStore = new WorkspaceScriptRuntimeStore();
    runtimeStore.set({
      workspaceId,
      scriptName: "docs",
      type: "service",
      lifecycle: "running",
      terminalId: "term-docs",
      exitCode: null,
      port: 3002,
    });

    try {
      expect(
        await buildPayloads({
          workspaceId,
          workspaceDirectory: workspace.repoDir,
          runtimeStore,
        }),
      ).toEqual([
        {
          scriptName: "docs",
          type: "service",
          hostname: "docs",
          port: 3002,
          localProxyUrl: null,
          publicProxyUrl: null,
          proxyUrl: null,
          tunnel: null,
          lifecycle: "running",
          health: null,
          exitCode: null,
          terminalId: "term-docs",
          executionId: expect.any(String),
        },
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("projects orphaned plain scripts as scripts instead of services", async () => {
    const workspaceId = "workspace-orphaned-script";
    const workspace = createWorkspaceRepo();
    const runtimeStore = new WorkspaceScriptRuntimeStore();
    runtimeStore.set({
      workspaceId,
      scriptName: "typecheck",
      type: "script",
      lifecycle: "running",
      terminalId: "term-typecheck",
      exitCode: null,
    });

    try {
      expect(
        await buildPayloads({
          workspaceId,
          workspaceDirectory: workspace.repoDir,
          runtimeStore,
        }),
      ).toEqual([
        {
          scriptName: "typecheck",
          type: "script",
          hostname: "typecheck",
          port: null,
          localProxyUrl: null,
          publicProxyUrl: null,
          proxyUrl: null,
          tunnel: null,
          lifecycle: "running",
          health: null,
          exitCode: null,
          terminalId: "term-typecheck",
          executionId: expect.any(String),
        },
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("ProjectConfigStore.read fails with configPath and error when paseo.json is malformed", async () => {
    const workspace = createWorkspaceRepo();
    const configPath = path.join(workspace.repoDir, "paseo.json");
    writeFileSync(
      configPath,
      '{\n<<<<<<< HEAD\n  "scripts": {}\n=======\n  "scripts": {}\n>>>>>>> origin/main\n}\n',
    );

    try {
      const result = await createTestProjectConfigStore().read(workspace.repoDir);
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error("unreachable");
      expect(result.configPath).toBe(configPath);
      expect(result.error).toBeInstanceOf(SyntaxError);
    } finally {
      workspace.cleanup();
    }
  });

  it("keeps every workspace's scripts when a listing's paseo.json checks do not finish in time", async () => {
    const tempDir = realpathSync(
      createTempDirSync("script-projection-many-", { cleanup: "manual" }),
    );
    const workspaces = Array.from({ length: 300 }, (_, index) => {
      const directory = path.join(tempDir, `workspace-${index}`);
      mkdirSync(directory);
      writeFileSync(
        path.join(directory, "paseo.json"),
        JSON.stringify({ scripts: { api: { type: "service", command: "npm run dev" } } }),
      );
      return directory;
    });
    const logger = createTestLogger();
    const projectConfigStore = createTestProjectConfigStore();
    try {
      await Promise.all(
        workspaces.map((directory) =>
          readPaseoConfigForProjection({
            workspaceDirectory: directory,
            logger,
            projectConfigStore,
          }),
        ),
      );

      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const listing = Promise.all(
        workspaces.map((directory) =>
          readPaseoConfigForProjection({
            workspaceDirectory: directory,
            logger,
            projectConfigStore,
          }),
        ),
      );
      vi.advanceTimersByTime(5_000);
      const configs = await listing;

      expect(configs.filter((config) => config?.scripts?.api === undefined)).toEqual([]);
    } finally {
      projectConfigStore.dispose();
      vi.useRealTimers();
      removeTempDirSync(tempDir);
    }
  });

  it("keeps the saved scripts when the first check after an in-app save is late", async () => {
    const workspace = createWorkspaceRepo({
      paseoConfig: { scripts: { api: { type: "service", command: "npm run dev" } } },
    });
    const logger = createTestLogger();
    const projectConfigStore = createTestProjectConfigStore();
    try {
      const current = await projectConfigStore.readForEdit(workspace.repoDir);
      if (!current.ok) throw new Error("expected a readable paseo.json");
      const saved = await projectConfigStore.write({
        repoRoot: workspace.repoDir,
        config: { scripts: { web: { type: "service", command: "npm run web" } } },
        expectedRevision: current.revision,
      });
      expect(saved.ok).toBe(true);

      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const listing = readPaseoConfigForProjection({
        workspaceDirectory: workspace.repoDir,
        logger,
        projectConfigStore,
      });
      vi.advanceTimersByTime(5_000);

      expect(Object.keys((await listing)?.scripts ?? {})).toEqual(["web"]);
    } finally {
      projectConfigStore.dispose();
      vi.useRealTimers();
      workspace.cleanup();
    }
  });

  it("shows an external paseo.json edit on the next listing", async () => {
    const workspace = createWorkspaceRepo({
      paseoConfig: { scripts: { api: { type: "service", command: "npm run dev" } } },
    });
    const projectConfigStore = createTestProjectConfigStore();
    try {
      await readPaseoConfigForProjection({
        workspaceDirectory: workspace.repoDir,
        logger: createTestLogger(),
        projectConfigStore,
      });
      writeFileSync(
        path.join(workspace.repoDir, "paseo.json"),
        JSON.stringify({ scripts: { web: { type: "service", command: "npm run web" } } }),
      );

      const config = await readPaseoConfigForProjection({
        workspaceDirectory: workspace.repoDir,
        logger: createTestLogger(),
        projectConfigStore,
      });

      expect(Object.keys(config?.scripts ?? {})).toEqual(["web"]);
    } finally {
      projectConfigStore.dispose();
      workspace.cleanup();
    }
  });

  it("buildWorkspaceScriptPayloads given paseoConfig=null still surfaces orphaned runtime scripts", async () => {
    const workspaceId = "workspace-null-config";
    const workspace = createWorkspaceRepo();
    const runtimeStore = new WorkspaceScriptRuntimeStore();
    runtimeStore.set({
      workspaceId,
      scriptName: "typecheck",
      type: "script",
      lifecycle: "running",
      terminalId: "term-typecheck",
      exitCode: null,
    });

    try {
      expect(
        await buildPayloads({
          workspaceId,
          workspaceDirectory: workspace.repoDir,
          paseoConfig: null,
          runtimeStore,
        }),
      ).toEqual([
        {
          scriptName: "typecheck",
          type: "script",
          hostname: "typecheck",
          port: null,
          localProxyUrl: null,
          publicProxyUrl: null,
          proxyUrl: null,
          tunnel: null,
          lifecycle: "running",
          health: null,
          exitCode: null,
          terminalId: "term-typecheck",
          executionId: expect.any(String),
        },
      ]);
    } finally {
      workspace.cleanup();
    }
  });

  it("createScriptStatusEmitter overlays health and tunnel state onto projected workspace scripts", async () => {
    const workspaceId = "workspace-emitter";
    const workspace = createWorkspaceRepo({
      paseoConfig: {
        scripts: {
          api: { type: "service", command: "npm run api" },
          typecheck: { command: "npm run typecheck" },
        },
      },
    });
    const runtimeStore = new WorkspaceScriptRuntimeStore();
    runtimeStore.set({
      workspaceId,
      scriptName: "api",
      type: "service",
      lifecycle: "running",
      terminalId: "term-api",
      exitCode: null,
      port: 3001,
    });
    const tunnelManager = new TunnelManager();
    const fake = createFakeTunnelProvider();
    tunnelManager.registerProvider(fake.provider);
    await tunnelManager.expose({
      id: buildServiceTunnelExposureId(workspaceId, "api"),
      providerId: "cloudflared",
      host: "127.0.0.1",
      port: 3001,
      waitForReady: false,
    });
    fake.emit({
      type: "ready",
      url: "https://api.trycloudflare.com",
      stability: "ephemeral",
    });

    const messages: unknown[] = [];
    const session = {
      emit: (message: unknown) => {
        messages.push(message);
      },
    };
    const emitUpdate = createScriptStatusEmitter({
      sessions: () => [session],
      runtimeStore,
      projectConfigStore: createTestProjectConfigStore(),
      tunnelManager,
      resolveWorkspaceDirectory: async (requestedWorkspaceId) =>
        requestedWorkspaceId === "workspace-emitter" ? workspace.repoDir : null,
      resolveHealth: (_wsId, scriptName) => (scriptName === "api" ? "healthy" : null),
      logger: createTestLogger(),
    });

    try {
      await emitUpdate(workspaceId, [
        {
          scriptName: "api",
          port: 3001,
          health: "healthy",
        },
      ]);
      expect(messages).toContainEqual({
        type: "script_status_update",
        payload: {
          workspaceId,
          scripts: [
            {
              scriptName: "api",
              type: "service",
              hostname: "api",
              port: 3001,
              localProxyUrl: null,
              publicProxyUrl: "https://api.trycloudflare.com",
              proxyUrl: "https://api.trycloudflare.com",
              tunnel: {
                exposureId: "service:workspace-emitter:api",
                providerId: "cloudflared",
                state: "ready",
                url: "https://api.trycloudflare.com",
                stability: "ephemeral",
                detail: null,
                error: null,
              },
              lifecycle: "running",
              health: "healthy",
              exitCode: null,
              terminalId: "term-api",
              executionId: expect.any(String),
            },
            {
              scriptName: "typecheck",
              type: "script",
              hostname: "typecheck",
              port: null,
              localProxyUrl: null,
              publicProxyUrl: null,
              proxyUrl: null,
              tunnel: null,
              lifecycle: "stopped",
              health: null,
              exitCode: null,
              terminalId: null,
            },
          ],
        },
      });

      await emitUpdate(workspaceId, [{ scriptName: "api", port: 3001, health: "unhealthy" }]);
      expect(messages.at(-1)).toMatchObject({
        payload: {
          scripts: [
            { scriptName: "api", health: "unhealthy" },
            { scriptName: "typecheck", health: null },
          ],
        },
      });
    } finally {
      await tunnelManager.closeAll();
      workspace.cleanup();
    }
  });
});
