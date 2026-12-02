import assert from "node:assert/strict";
import test from "node:test";
import { createNativePreviewChannelAdapter } from "./channel.ts";
import {
  NativePreviewOpenedSchema,
  NativePreviewOpenedV3Schema,
  NativePreviewOpenedV4Schema,
} from "@getpaseo/protocol/native-preview";

test("native v4 Keep running is scoped, nonreplayable and denied after revocation", async () => {
  const revoked = new AbortController();
  let allowed = true;
  let activity = 0;
  const adapter = createNativePreviewChannelAdapter({
    resolveAuthorizedTarget: async () => ({
      projectId: "project-1",
      workspaceId: "workspace-1",
      targetId: "sim-1",
      deviceId: "device-1",
      grantId: "grant-1",
      grant: "view",
      viewport: { width: 100, height: 200 },
      leaseSignal: revoked.signal,
      authorize: () => allowed,
      recordActivity: () => {
        activity++;
        return true;
      },
      idleDeadline: () => 300_000 + activity,
      capture: async () => {
        throw new Error("unexpected capture");
      },
    }),
  });
  const target = { workspaceId: "workspace-1", scriptName: "native-sim-1" };
  const lease = await adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 4,
    signal: new AbortController().signal,
  });
  assert.equal(lease.idleDeadlineAt, 300_000);
  const request = (sequence) =>
    JSON.stringify({
      type: "lyre.native.keep-running",
      sessionId: lease.sessionId,
      grantId: lease.grantId,
      generation: lease.generation,
      sequence,
    });
  const reply = await adapter.message({ lease, raw: request(0) });
  assert.equal(JSON.parse(reply[0]).idleDeadlineAt, 300_001);
  await assert.rejects(adapter.message({ lease, raw: request(0) }), /NATIVE_SESSION_STALE/);
  assert.equal(activity, 1);
  allowed = false;
  await assert.rejects(adapter.message({ lease, raw: request(1) }));
  assert.equal(activity, 1);
  revoked.abort();
  lease.close();
});

test("v3 native leases cannot use the v4 Keep running action", async () => {
  const adapter = createNativePreviewChannelAdapter({
    resolveAuthorizedTarget: async () => ({
      projectId: "project-1",
      workspaceId: "workspace-1",
      targetId: "sim-1",
      deviceId: "device-1",
      grantId: "grant-1",
      grant: "view",
      viewport: { width: 100, height: 200 },
      leaseSignal: new AbortController().signal,
      authorize: () => true,
      recordActivity: () => true,
      idleDeadline: () => 300_000,
      capture: async () => {
        throw new Error("unexpected capture");
      },
    }),
  });
  const lease = await adapter.open({
    principalId: "device-1",
    target: { workspaceId: "workspace-1", scriptName: "native-sim-1" },
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 3,
    signal: new AbortController().signal,
  });
  await assert.rejects(
    adapter.message({
      lease,
      raw: JSON.stringify({
        type: "lyre.native.keep-running",
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: lease.generation,
        sequence: 0,
      }),
    }),
    /NATIVE_INPUT_DENIED/,
  );
  lease.close();
});

test("idle metadata is valid only in the negotiated v4 open reply", () => {
  const base = {
    type: "lyre.native.opened",
    binding: {
      projectId: "project-1",
      workspaceId: "workspace-1",
      targetId: "sim-1",
      deviceId: "device-1",
      sessionId: "session-1",
      grantId: "grant-1",
      generation: 1,
      grant: "view",
    },
    viewport: { width: 100, height: 200 },
  };
  assert.equal(NativePreviewOpenedSchema.safeParse({ ...base, version: 2 }).success, true);
  assert.equal(
    NativePreviewOpenedSchema.safeParse({ ...base, version: 2, idleDeadlineAt: 100 }).success,
    false,
  );
  assert.equal(
    NativePreviewOpenedV3Schema.safeParse({
      ...base,
      version: 3,
      frameChunkRecordBytes: 512 * 1024,
    }).success,
    true,
  );
  assert.equal(
    NativePreviewOpenedV3Schema.safeParse({
      ...base,
      version: 3,
      frameChunkRecordBytes: 512 * 1024,
      idleDeadlineAt: 100,
    }).success,
    false,
  );
  assert.equal(
    NativePreviewOpenedV4Schema.safeParse({
      ...base,
      version: 4,
      frameChunkRecordBytes: 512 * 1024,
      idleDeadlineAt: 100,
    }).success,
    true,
  );
});
