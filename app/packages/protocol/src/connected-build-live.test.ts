import { describe, expect, it } from "vitest";
import {
  ConnectedBuildActionSchema,
  ConnectedBuildWatchEventSchema,
  ConnectedBuildResultSchema,
} from "./connected-build.js";

describe("connected live source wire contract", () => {
  it("retains exact old commit shape and requires explicit new watch opt-in", () => {
    const old = { kind: "commit", transferId: "transfer", confirm: true };
    expect(ConnectedBuildActionSchema.parse(old)).toEqual(old);
    expect(
      ConnectedBuildActionSchema.safeParse({ kind: "watch-start", snapshotId: "snapshot" }).success,
    ).toBe(false);
    expect(
      ConnectedBuildActionSchema.safeParse({
        kind: "watch-start",
        snapshotId: "snapshot",
        includeLiveSync: true,
      }).success,
    ).toBe(true);
    expect(
      ConnectedBuildActionSchema.safeParse({
        kind: "watch-ack",
        watchId: "../private",
        sequence: 1,
      }).success,
    ).toBe(false);
    expect(
      ConnectedBuildActionSchema.safeParse({
        kind: "watch-ack",
        watchId: "watch",
        sequence: Number.MAX_SAFE_INTEGER + 1,
      }).success,
    ).toBe(false);
  });
  it("admits only bounded scoped events and never file paths or content", () => {
    const peer = { serverId: "server", workspaceId: "workspace", projectId: "project" };
    const payload = {
      subscriptionId: "watch",
      workspaceId: "workspace",
      source: peer,
      target: peer,
      sequence: 1,
      state: "changed",
    };
    expect(
      ConnectedBuildWatchEventSchema.safeParse({ type: "connected.build.watch", payload }).success,
    ).toBe(true);
    for (const patch of [
      { path: ".env" },
      { content: "secret" },
      { sequence: 0 },
      { code: "raw error" },
    ]) {
      expect(
        ConnectedBuildWatchEventSchema.safeParse({
          type: "connected.build.watch",
          payload: { ...payload, ...patch },
        }).success,
      ).toBe(false);
    }
    expect(ConnectedBuildResultSchema.safeParse({ kind: "cancelled", sequence: 1 }).success).toBe(
      false,
    );
  });
});
