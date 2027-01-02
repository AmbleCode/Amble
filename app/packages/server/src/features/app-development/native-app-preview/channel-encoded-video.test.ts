import { expect, test, vi } from "vitest";
import { createNativePreviewChannelAdapter, type NativePreviewResolvedTarget } from "./channel.js";
import type { AndroidVideoAccessUnit } from "./android-video.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";

function unit(overrides: Partial<AndroidVideoAccessUnit> = {}): AndroidVideoAccessUnit {
  return {
    width: 640,
    height: 360,
    codec: "avc1.42c01e",
    format: "annex-b",
    bytes: new Uint8Array([0, 0, 0, 1, 0x65]),
    keyframe: true,
    sequence: 0,
    timestampUs: 1,
    timestampOrigin: "host-arrival",
    discontinuity: true,
    configurationGeneration: 1,
    ...overrides,
  };
}
async function fixture(supported = true, liveVideo?: boolean, scaledVideo?: boolean) {
  let startInput!: Parameters<NonNullable<NativePreviewResolvedTarget["startEncodedVideo"]>>[0];
  let finish!: () => void;
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const stop = vi.fn(() => finish());
  const start = vi.fn(async (input: typeof startInput) => {
    startInput = input;
    return { stop, done };
  });
  const authorize = vi.fn(() => true);
  const owner = new AbortController();
  const adapter = createNativePreviewChannelAdapter({
    resolveAuthorizedTarget: async () => ({
      projectId: "p",
      workspaceId: "w",
      targetId: "t",
      deviceId: "d",
      grantId: "g",
      grant: "view",
      viewport: { width: 640, height: 360 },
      leaseSignal: owner.signal,
      authorize,
      capture: async ({ session, request }) =>
        session.authorizeFrame({ ...request, codec: "png", bytes: new Uint8Array([1]) }),
      ...(supported ? { startEncodedVideo: start } : {}),
      ...(liveVideo ? { liveVideo } : {}),
      ...(scaledVideo ? { scaledVideo } : {}),
    }),
  });
  const lease = await adapter.open({
    principalId: "d",
    target: { workspaceId: "w", scriptName: "native-t" },
    targetId: "t",
    grant: "view",
    transport: "local",
    signal: new AbortController().signal,
  });
  return { adapter, lease, owner, authorize, start, stop, finish, input: () => startInput };
}
test("unsupported native source returns null and PNG still works", async () => {
  const f = await fixture(false);
  expect(
    await f.adapter.startEncodedVideo({
      lease: f.lease,
      signal: new AbortController().signal,
      deliver: async () => {},
    }),
  ).toBeNull();
  expect(
    (await f.adapter.captureFrame({ lease: f.lease, width: 640, height: 360, sequence: 0 })).codec,
  ).toBe("png");
  f.lease.close();
});
test("encoded admission rejects copied leases and binds exact attached session", async () => {
  const f = await fixture();
  const request = {
    lease: f.lease,
    signal: new AbortController().signal,
    deliver: vi.fn(async () => {}),
  };
  await expect(f.adapter.startEncodedVideo({ ...request, lease: { ...f.lease } })).rejects.toThrow(
    "NATIVE_SESSION_STALE",
  );
  expect(f.start).not.toHaveBeenCalled();
  const source = await f.adapter.startEncodedVideo(request);
  expect(f.input().session.binding.sessionId).toBe(f.lease.sessionId);
  await expect(f.adapter.startEncodedVideo(request)).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  await f.input().deliver(unit(), f.input().signal);
  expect(request.deliver).toHaveBeenCalledOnce();
  source!.stop();
  await source!.done;
  f.lease.close();
});
test("encoded delivery denies oversize, viewport substitution and repeated sequence before downstream", async () => {
  const f = await fixture();
  const deliver = vi.fn(async () => {});
  const source = await f.adapter.startEncodedVideo({
    lease: f.lease,
    signal: new AbortController().signal,
    deliver,
  });
  await expect(f.input().deliver(unit({ width: 641 }), f.input().signal)).rejects.toThrow(
    "NATIVE_FRAME_INVALID",
  );
  await expect(
    f
      .input()
      .deliver(
        unit({ bytes: new Uint8Array(NATIVE_PREVIEW_MAX_FRAME_BYTES + 1) }),
        f.input().signal,
      ),
  ).rejects.toThrow("NATIVE_FRAME_INVALID");
  expect(deliver).not.toHaveBeenCalled();
  await f.input().deliver(unit(), f.input().signal);
  await expect(f.input().deliver(unit(), f.input().signal)).rejects.toThrow("NATIVE_FRAME_INVALID");
  source!.stop();
  await source!.done;
  f.lease.close();
});
test("a source that may scale sends the screen turned or smaller, and nothing else", async () => {
  const f = await fixture(true, false, true);
  const source = await f.adapter.startEncodedVideo({
    lease: f.lease,
    signal: new AbortController().signal,
    deliver: async () => {},
  });
  await f.input().deliver(unit({ width: 360, height: 640 }), f.input().signal);
  await f
    .input()
    .deliver(unit({ width: 320, height: 184, sequence: 1, timestampUs: 2 }), f.input().signal);
  for (const size of [
    { width: 1280, height: 720 },
    { width: 640, height: 480 },
  ])
    await expect(
      f.input().deliver(unit({ ...size, sequence: 2, timestampUs: 3 }), f.input().signal),
    ).rejects.toThrow("NATIVE_FRAME_INVALID");
  source!.stop();
  await source!.done;
  f.lease.close();
});
test("authority is rechecked after awaited encoded delivery and revocation stops source", async () => {
  const f = await fixture();
  let release!: () => void;
  const source = await f.adapter.startEncodedVideo({
    lease: f.lease,
    signal: new AbortController().signal,
    deliver: () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  });
  const pending = f.input().deliver(unit(), f.input().signal);
  f.authorize.mockReturnValue(false);
  release();
  await expect(pending).rejects.toThrow("NATIVE_AUTHORIZATION_DENIED");
  expect(f.stop).toHaveBeenCalled();
  await source!.done;
  expect(f.lease.signal.aborted).toBe(true);
});
test("media cancellation stops only its source and preserves PNG lease", async () => {
  const f = await fixture();
  const media = new AbortController();
  const source = await f.adapter.startEncodedVideo({
    lease: f.lease,
    signal: media.signal,
    deliver: async () => {},
  });
  media.abort();
  await source!.done;
  expect(f.stop).toHaveBeenCalled();
  expect(f.lease.signal.aborted).toBe(false);
  expect(
    (await f.adapter.captureFrame({ lease: f.lease, width: 640, height: 360, sequence: 0 })).codec,
  ).toBe("png");
  f.lease.close();
});

test("video is offered to preview viewers only by a target that declares it", async () => {
  expect((await fixture(true)).lease.video).toBe(false);
  expect((await fixture(true, true)).lease.video).toBe(true);
});
