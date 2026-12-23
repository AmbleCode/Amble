import { afterEach, describe, expect, test } from "vitest";
import { encodeElevatedPipeFrame } from "@getpaseo/protocol/desktop-elevated-pipe";
import { createElevatedInputProbe } from "./availability.js";
import { startTestService, testPipePath } from "./test-pipe.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

const refusedMalformed = encodeElevatedPipeFrame({ type: "refused", code: "malformed" });

describe("elevatedInputAvailable", () => {
  test("is true when the service answers the hello", async () => {
    const service = await startTestService(undefined, (_chunk, socket) =>
      socket.write(refusedMalformed),
    );
    cleanup.push(service.close);
    const probe = createElevatedInputProbe({ path: service.path, platform: "win32", cacheMs: 0 });
    expect(await probe()).toBe(true);
  });

  test("is false when no pipe exists", async () => {
    const probe = createElevatedInputProbe({
      path: testPipePath(),
      platform: "win32",
      cacheMs: 0,
    });
    expect(await probe()).toBe(false);
  });

  test("is false when something else owns the pipe name and answers differently", async () => {
    const service = await startTestService(undefined, (_chunk, socket) =>
      socket.write(encodeElevatedPipeFrame({ type: "ready", level: "administrator-approval" })),
    );
    cleanup.push(service.close);
    const probe = createElevatedInputProbe({ path: service.path, platform: "win32", cacheMs: 0 });
    expect(await probe()).toBe(false);
  });

  test("is false for garbage and for a service that never answers", async () => {
    const garbage = await startTestService(undefined, (_c, socket) =>
      socket.write(Buffer.from([255, 255, 255, 255, 1])),
    );
    const silent = await startTestService(undefined, () => undefined);
    cleanup.push(garbage.close, silent.close);
    expect(
      await createElevatedInputProbe({ path: garbage.path, platform: "win32", cacheMs: 0 })(),
    ).toBe(false);
    expect(
      await createElevatedInputProbe({
        path: silent.path,
        platform: "win32",
        cacheMs: 0,
        timeoutMs: 50,
      })(),
    ).toBe(false);
  });

  test("is false off Windows without connecting", async () => {
    let connected = false;
    const probe = createElevatedInputProbe({
      platform: "darwin",
      connect: () => {
        connected = true;
        throw new Error("no");
      },
    });
    expect(await probe()).toBe(false);
    expect(connected).toBe(false);
  });

  test("never throws, even when connecting throws", async () => {
    const probe = createElevatedInputProbe({
      platform: "win32",
      cacheMs: 0,
      connect: () => {
        throw new Error("boom");
      },
    });
    await expect(probe()).resolves.toBe(false);
  });

  test("reuses an answer for the cache window", async () => {
    let asked = 0;
    const service = await startTestService(undefined, (_chunk, socket) => {
      asked += 1;
      socket.write(refusedMalformed);
    });
    cleanup.push(service.close);
    let now = 0;
    const probe = createElevatedInputProbe({
      path: service.path,
      platform: "win32",
      cacheMs: 1000,
      now: () => now,
    });
    expect(await probe()).toBe(true);
    expect(await probe()).toBe(true);
    expect(asked).toBe(1);
    now = 2000;
    expect(await probe()).toBe(true);
    expect(asked).toBe(2);
  });
});
