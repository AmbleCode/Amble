import { describe, expect, it, vi } from "vitest";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type {
  ConnectedBuildAction,
  ConnectedBuildRequest,
} from "@getpaseo/protocol/connected-build";
import type { FileObserverCallback } from "../../../server/file-observer/index.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import { createConnectedBuildService, createConnectedBuildSession } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

describe("original-source connected watch ownership", () => {
  it("uses a host-assigned subscription, denies another source and tears down on disconnect", async () => {
    const directory = await createTempDir("amble-watch-session-", { cleanup: "manual" });
    const root = path.join(directory, "project");
    await mkdir(root);
    let change: FileObserverCallback = () => {};
    const admitted = new Set<string>();
    const unsubscribe = vi.fn(async () => {});
    const service = createConnectedBuildService({
      serverId: "pc",
      directory: path.join(directory, "state"),
      resolveWorkspace: async () => ({
        workspaceId: "workspace",
        projectId: "project",
        revision: "1",
        root,
      }),
      fileObserver: {
        subscribe: async (_root, listener) => {
          expect(admitted.size).toBe(1);
          change = listener;
          return { unsubscribe, updateIgnore: async () => {} };
        },
      },
    });
    const sent: { source: object; message: unknown }[] = [];
    const delivery = new SessionDelivery((source, message) => {
      sent.push({ source, message });
    });
    const first = {};
    const other = {};
    delivery.attach(first, true);
    delivery.attach(other, true);
    const emit = vi.fn();
    const session = createConnectedBuildSession({
      service,
      delivery,
      liveSupported: () => true,
      emit,
      watchCreated: ({ watchId }) => {
        admitted.add(watchId);
        return () => {
          admitted.delete(watchId);
        };
      },
      authority: async () => ({
        principalId: "actor",
        signal: delivery.requestSignal,
        current: () => true,
        authorize: async () => true,
      }),
    });
    let serial = 0;
    async function request(source: object, action: ConnectedBuildAction) {
      const message: ConnectedBuildRequest = {
        type: "connected.build.request",
        requestId: `request-${++serial}`,
        workspaceId: "workspace",
        action,
      };
      await delivery.request(source, message, async () => {
        await session.dispatch(message);
      });
      return emit.mock.calls.at(-1)![0].payload.result;
    }
    try {
      const snapshot = await request(first, {
        kind: "capture",
        target: { serverId: "mac", projectId: "project", workspaceId: "target" },
      });
      const started = await request(first, {
        kind: "watch-start",
        includeLiveSync: true,
        snapshotId: snapshot.snapshotId,
      });
      expect(started.kind).toBe("watching");
      expect(started.watchId).not.toBe(snapshot.snapshotId);
      expect(await request(other, { kind: "watch-stop", watchId: started.watchId })).toMatchObject({
        kind: "failed",
        code: "CONNECTED_BUILD_DENIED",
      });
      change(null, [{ path: path.join(root, "App.swift"), type: "update" }]);
      await vi.waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]).toMatchObject({
        source: first,
        message: {
          type: "connected.build.watch",
          payload: { subscriptionId: started.watchId, sequence: 1 },
        },
      });
      await delivery.detach(first);
      expect(admitted.size).toBe(0);
      expect(unsubscribe).toHaveBeenCalledOnce();
      change(null, [{ path: path.join(root, "late.swift"), type: "update" }]);
      expect(sent).toHaveLength(1);
    } finally {
      await session.dispose();
      await delivery.close();
      await service.close();
      await removeTempDir(directory);
    }
  });
  it("does not route new live commits through legacy sessions", async () => {
    const service = { reserveRequestSequence: () => 1, request: vi.fn() } as unknown as ReturnType<
      typeof createConnectedBuildService
    >;
    const emit = vi.fn();
    const session = createConnectedBuildSession({
      service,
      emit,
      authority: async () => ({
        principalId: "actor",
        signal: new AbortController().signal,
        current: () => true,
        authorize: async () => true,
      }),
    });
    try {
      await session.dispatch({
        type: "connected.build.request",
        requestId: "request",
        workspaceId: "workspace",
        action: { kind: "commit", transferId: "transfer", confirm: true, includeLiveSync: true },
      });
      expect(service.request).not.toHaveBeenCalled();
      expect(emit).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            result: { kind: "failed", code: "CONNECTED_BUILD_UNAVAILABLE" },
          }),
        }),
      );
    } finally {
      await session.dispose();
    }
  });
});
