import { expect, test, vi } from "vitest";
import { createFixedRuntimes } from "./fixed-runtimes.js";
import type { StoredRelease } from "./types.js";

test("Stop aborts a pending exact-build listener and prevents late startup from becoming live", async () => {
  const target = { workspaceId: "workspace", scriptName: "amble-local-publish:app@release" };
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const close = vi.fn(async () => {});
  let signal!: AbortSignal;
  const owner = createFixedRuntimes({
    limit: 1,
    release: async () => ({ releaseId: "release" }) as StoredRelease,
    validate: async () => {},
    start: async (_target, _release, abort) => {
      signal = abort;
      await waiting;
      return { close, alive: () => true, port: 1234, runtimeId: "runtime", releaseId: "release" };
    },
    changed: vi.fn(),
  });
  const startup = owner.ensure(target);
  const rejected = expect(startup).rejects.toMatchObject({ code: "LOCAL_PUBLISH_STOPPED" });
  await vi.waitFor(() => expect(signal).toBeDefined());
  expect(owner.references("workspace", "release")).toBe(true);
  const stopped = owner.retire("workspace", "app");
  expect(signal.aborted).toBe(true);
  finish();
  await rejected;
  await stopped;
  expect(owner.resolve(target)).toBeNull();
  expect(close).toHaveBeenCalledOnce();
  expect(owner.references("workspace", "release")).toBe(false);
  await owner.dispose();
});

test("unconfirmed teardown retains the slot and snapshot until a successful Stop retry", async () => {
  const target = { workspaceId: "workspace", scriptName: "amble-local-publish:app@release" };
  const close = vi
    .fn()
    .mockRejectedValueOnce(new Error("LOCAL_PUBLISH_STOP_FAILED"))
    .mockResolvedValue(undefined);
  const owner = createFixedRuntimes({
    limit: 1,
    release: async () => ({ releaseId: "release" }) as StoredRelease,
    validate: async () => {},
    start: async () => ({
      close,
      alive: () => true,
      port: 1234,
      runtimeId: "runtime",
      releaseId: "release",
    }),
    changed: vi.fn(),
  });
  await owner.ensure(target);
  await expect(owner.retire("workspace", "app")).rejects.toThrow("LOCAL_PUBLISH_STOP_FAILED");
  expect(owner.resolve(target)).toBeNull();
  expect(owner.references("workspace", "release")).toBe(true);
  await expect(
    owner.ensure({ ...target, scriptName: "amble-local-publish:other@release" }),
  ).rejects.toMatchObject({ code: "LOCAL_PUBLISH_CAPACITY" });
  await owner.retire("workspace", "app");
  expect(owner.references("workspace", "release")).toBe(false);
  await owner.dispose();
});
