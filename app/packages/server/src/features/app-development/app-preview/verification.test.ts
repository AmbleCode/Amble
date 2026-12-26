import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import pino from "pino";
import { verifyPreviewService } from "./verification.js";
import { createWorkspaceScriptsService } from "../../../server/session/workspace-scripts/workspace-scripts-service.js";
import { createServiceProxySubsystem } from "../../../server/service-proxy.js";
import { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { PersistedWorkspaceRecord } from "../../../server/workspace-registry.js";
import {
  WorkspaceScriptListRequestSchema,
  WorkspaceScriptPayloadSchema,
} from "@getpaseo/protocol/messages";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { createTestProjectConfigStore } from "../../../test-utils/project-config-store.js";

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).toReversed()) await close();
});
async function endpoint(handler: (req: IncomingMessage, res: ServerResponse) => void) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
        server.closeAllConnections();
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test endpoint");
  return { hostname: "preview.localhost", port: address.port, terminalId: "terminal-1" };
}

test("returns only status from GET / and closes an unbounded body", async () => {
  let closed!: () => void;
  const bodyClosed = new Promise<void>((resolve) => {
    closed = resolve;
  });
  const identity = await endpoint((req, res) => {
    expect(req.method).toBe("GET");
    expect(req.url).toBe("/");
    expect(req.headers.authorization).toBeUndefined();
    res.on("close", closed);
    res.writeHead(200);
    res.write("secret source content");
  });
  expect(await verifyPreviewService(() => identity)).toEqual({
    code: "PREVIEW_HTTP_OK",
    httpStatus: 200,
  });
  await bodyClosed;
});

test.each([302, 500])(
  "reports HTTP %s without following redirects or returning content",
  async (status) => {
    let targetHits = 0;
    const target = await endpoint((_req, res) => {
      targetHits++;
      res.end("secret");
    });
    const identity = await endpoint((_req, res) => {
      res.writeHead(status, { Location: `http://127.0.0.1:${target.port}/private` });
      res.end("private app content");
    });
    expect(await verifyPreviewService(() => identity)).toEqual({
      code: "PREVIEW_HTTP_ERROR",
      httpStatus: status,
    });
    expect(targetHits).toBe(0);
  },
);

test("times out a nonresponding app", async () => {
  const identity = await endpoint(() => {});
  expect(await verifyPreviewService(() => identity)).toEqual({ code: "PREVIEW_CHECK_TIMEOUT" });
});

test("cancellation closes the request and releases its slot", async () => {
  const controller = new AbortController();
  const identity = await endpoint(() => controller.abort());
  expect(await verifyPreviewService(() => identity, controller.signal)).toEqual({
    code: "PREVIEW_CHECK_CANCELLED",
  });
});

test("bounds active probes across callers", async () => {
  let accepted = 0;
  let ready!: () => void;
  const allAccepted = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const identity = await endpoint(() => {
    if (++accepted === 4) ready();
  });
  const controller = new AbortController();
  const probes = Array.from({ length: 4 }, () =>
    verifyPreviewService(() => identity, controller.signal),
  );
  await allAccepted;
  expect(await verifyPreviewService(() => identity)).toEqual({ code: "PREVIEW_CHECK_BUSY" });
  controller.abort();
  await Promise.all(probes);
});

function fixture(port: number) {
  const directory = createTempDirSync("amble-preview-verify-", { cleanup: "manual" });
  cleanup.push(() => removeTempDirSync(directory));
  writeFileSync(
    join(directory, "paseo.json"),
    JSON.stringify({
      scripts: {
        preview: { type: "service", command: "node app.js", port },
      },
    }),
  );
  const logger = pino({ level: "silent" });
  const serviceProxy = createServiceProxySubsystem({ logger });
  serviceProxy.registerWorkspaceService({
    workspaceId: "ws",
    projectSlug: "project",
    branchName: null,
    scriptName: "preview",
    port,
  });
  const runtimeStore = new WorkspaceScriptRuntimeStore();
  runtimeStore.set({
    workspaceId: "ws",
    scriptName: "preview",
    type: "service",
    lifecycle: "running",
    terminalId: "terminal-1",
    exitCode: null,
  });
  let terminalPresent = true;
  const service = createWorkspaceScriptsService({
    serviceProxy,
    scriptRuntimeStore: runtimeStore,
    terminalManager: {
      getTerminal: () => (terminalPresent ? {} : null),
    } as unknown as TerminalManager,
    workspaceRegistry: {
      get: async (id) =>
        id === "ws"
          ? ({
              workspaceId: "ws",
              projectId: "project",
              cwd: directory,
            } as PersistedWorkspaceRecord)
          : null,
    },
    projectRegistry: { get: async () => null },
    projectConfigStore: createTestProjectConfigStore(),
    workspaceRuntimeStore: { get: () => undefined },
    getGlobalServicePorts: async () => undefined,
    publishStatusUpdate: () => {},
    getDaemonTcpPort: () => null,
    getDaemonTcpHost: () => null,
    serviceProxyPublicBaseUrl: null,
    resolveScriptHealth: null,
    logger,
    emit: () => {},
    spawnWorkspaceScript: async () => {
      throw new Error("Must not launch");
    },
    assertAutomationAllowed: async () => {},
  });
  return {
    service,
    serviceProxy,
    runtimeStore,
    removeTerminal: () => {
      terminalPresent = false;
    },
  };
}

test("ordinary list stays passive; opt-in probes only registered running services", async () => {
  let hits = 0;
  const identity = await endpoint((_req, res) => {
    hits++;
    res.end("ok");
  });
  const { service, serviceProxy } = fixture(identity.port);
  expect((await service.list("ws"))[0]).not.toHaveProperty("verification");
  expect(hits).toBe(0);
  const verified = (await service.list("ws", true))[0];
  expect(verified?.verification).toEqual({ code: "PREVIEW_HTTP_OK", httpStatus: 200 });
  expect(WorkspaceScriptPayloadSchema.parse(verified).verification).toEqual(verified?.verification);
  expect(hits).toBe(1);
  serviceProxy.removeWorkspaceService({ workspaceId: "ws", scriptName: "preview" });
  expect((await service.list("ws", true))[0]?.verification).toEqual({
    code: "PREVIEW_NOT_RUNNING",
  });
  expect(hits).toBe(1);
});

test("unknown workspace, stopped runtime and missing terminal cannot probe", async () => {
  let hits = 0;
  const identity = await endpoint((_req, res) => {
    hits++;
    res.end();
  });
  const { service, runtimeStore, removeTerminal } = fixture(identity.port);
  await expect(service.list("unknown", true)).rejects.toThrow("Workspace not found");
  runtimeStore.set({
    ...runtimeStore.get({ workspaceId: "ws", scriptName: "preview" })!,
    lifecycle: "stopped",
  });
  expect((await service.list("ws", true))[0]?.verification?.code).toBe("PREVIEW_NOT_RUNNING");
  runtimeStore.set({
    ...runtimeStore.get({ workspaceId: "ws", scriptName: "preview" })!,
    lifecycle: "running",
  });
  removeTerminal();
  expect((await service.list("ws", true))[0]?.verification?.code).toBe("PREVIEW_NOT_RUNNING");
  expect(hits).toBe(0);
});

test.each(["terminal", "route", "stopped"])(
  "rejects a %s change while awaiting HTTP",
  async (change) => {
    let mutate = () => {};
    const identity = await endpoint((_req, res) => {
      mutate();
      res.end("ok");
    });
    const { service, runtimeStore, serviceProxy } = fixture(identity.port);
    mutate = () => {
      if (change === "route")
        serviceProxy.removeWorkspaceService({ workspaceId: "ws", scriptName: "preview" });
      else
        runtimeStore.set({
          ...runtimeStore.get({ workspaceId: "ws", scriptName: "preview" })!,
          ...(change === "terminal"
            ? { terminalId: "replacement" }
            : { lifecycle: "stopped" as const }),
        });
    };
    expect((await service.list("ws", true))[0]?.verification).toEqual({
      code: "PREVIEW_SERVICE_CHANGED",
    });
  },
);

test("wire request flag remains optional", () => {
  const original = {
    type: "workspace.script.list.request",
    requestId: "request",
    workspaceId: "ws",
  };
  expect(WorkspaceScriptListRequestSchema.parse(original)).toEqual(original);
  expect(
    WorkspaceScriptListRequestSchema.parse({ ...original, verifyPreview: true }).verifyPreview,
  ).toBe(true);
});

test("session-owned disposal aborts an active service probe", async () => {
  let dispose = () => {};
  const identity = await endpoint(() => dispose());
  const { service } = fixture(identity.port);
  dispose = () => service.dispose();
  expect((await service.list("ws", true))[0]?.verification?.code).toBe("PREVIEW_CHECK_CANCELLED");
});
