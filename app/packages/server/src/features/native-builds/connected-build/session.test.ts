import { describe, expect, it, vi } from "vitest";
import { createConnectedBuildSession } from "./session.js";
import type { ConnectedBuildService } from "./service.js";
import { createConnectedBuildService } from "./service.js";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

describe("connected build feature session", () => {
  it("denies before service work and never turns Viewer access into a workspace grant", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "amble-connected-denial-"));
    const service = createConnectedBuildService({
      serverId: "server",
      directory: path.join(directory, "state"),
      resolveWorkspace: async () => null,
    });
    const request = vi.spyOn(service, "request");
    const emit = vi.fn();
    const session = createConnectedBuildSession({ service, authority: async () => null, emit });
    try {
      await session.dispatch({
        type: "connected.build.request",
        requestId: "request",
        workspaceId: "workspace",
        action: {
          kind: "capture",
          target: { serverId: "mac", workspaceId: "target", projectId: "project" },
        },
      });
      expect(request).not.toHaveBeenCalled();
      expect(emit).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            result: { kind: "failed", code: "CONNECTED_BUILD_DENIED" },
          }),
        }),
      );
    } finally {
      await session.dispose();
      await service.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
  it("rechecks outgoing authority after an admitted operation", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "amble-connected-session-"));
    const root = path.join(directory, "project");
    await mkdir(root);
    let authorized = true;
    const service: ConnectedBuildService = createConnectedBuildService({
      serverId: "server",
      directory: path.join(directory, "state"),
      resolveWorkspace: async () => ({
        workspaceId: "workspace",
        projectId: "project",
        root,
        revision: "1",
      }),
    });
    const original = service.request.bind(service);
    vi.spyOn(service, "request").mockImplementation(async (input, authority) => {
      const result = await original(input, authority);
      authorized = false;
      return result;
    });
    const emit = vi.fn();
    const session = createConnectedBuildSession({
      service,
      authority: async () => ({
        principalId: "actor",
        signal: new AbortController().signal,
        current: () => authorized,
        authorize: async () => authorized,
      }),
      emit,
    });
    try {
      await session.dispatch({
        type: "connected.build.request",
        requestId: "request",
        workspaceId: "workspace",
        action: {
          kind: "capture",
          target: { serverId: "mac", workspaceId: "target", projectId: "target-project" },
        },
      });
      expect(emit.mock.calls[0]![0].payload.result).toEqual({
        kind: "failed",
        code: "CONNECTED_BUILD_DENIED",
      });
    } finally {
      await session.dispose();
      await service.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
  it("fences revocation during the final asynchronous authorization before emitting source data", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "amble-connected-egress-"));
    const root = path.join(directory, "project");
    await mkdir(root);
    let authorized = true;
    let operationFinished = false;
    const service = createConnectedBuildService({
      serverId: "server",
      directory: path.join(directory, "state"),
      resolveWorkspace: async () => ({
        workspaceId: "workspace",
        projectId: "project",
        root,
        revision: "1",
      }),
    });
    const original = service.request.bind(service);
    vi.spyOn(service, "request").mockImplementation(async (input, authority) => {
      const result = await original(input, authority);
      operationFinished = true;
      return result;
    });
    const emit = vi.fn();
    const session = createConnectedBuildSession({
      service,
      authority: async () => ({
        principalId: "actor",
        signal: new AbortController().signal,
        current: () => authorized,
        authorize: async () => {
          if (operationFinished) {
            await Promise.resolve();
            authorized = false;
          }
          return true;
        },
      }),
      emit,
    });
    try {
      await session.dispatch({
        type: "connected.build.request",
        requestId: "request",
        workspaceId: "workspace",
        action: {
          kind: "capture",
          target: { serverId: "mac", workspaceId: "target", projectId: "target-project" },
        },
      });
      expect(emit.mock.calls[0]![0].payload.result).toEqual({
        kind: "failed",
        code: "CONNECTED_BUILD_DENIED",
      });
    } finally {
      await session.dispose();
      await service.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
