import { expect, test } from "vitest";
import {
  createFlutterOperations,
  flutterPngViewport,
  flutterToolEnvironment,
} from "./flutter-device.js";
import { flutterFixturePng } from "./flutter-test-fixture.js";
test("viewport is derived from the actual bounded native frame", () => {
  expect(flutterPngViewport(flutterFixturePng())).toEqual({ width: 320, height: 640 });
  expect(() => flutterPngViewport(new Uint8Array(32))).toThrow("NATIVE_FRAME_INVALID");
});
test("device cleanup waits for outstanding operations and prevents new operations", async () => {
  const operations = createFlutterOperations();
  let release!: () => void;
  let closed = false;
  const work = operations.run(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  await Promise.resolve();
  const closing = operations.close().then(() => {
    closed = true;
    return undefined;
  });
  await Promise.resolve();
  expect(closed).toBe(false);
  await expect(operations.run(async () => {})).rejects.toThrow("NATIVE_SESSION_STALE");
  release();
  await work;
  await closing;
  expect(closed).toBe(true);
});
test("preserves host-owned external build caches without provider secrets", () => {
  expect(
    flutterToolEnvironment({
      GRADLE_USER_HOME: "/external/gradle",
      PUB_CACHE: "/external/pub",
      CLANG_MODULE_CACHE_PATH: "/external/clang",
      OPENAI_API_KEY: "secret",
    }),
  ).toEqual({
    GRADLE_USER_HOME: "/external/gradle",
    PUB_CACHE: "/external/pub",
    CLANG_MODULE_CACHE_PATH: "/external/clang",
  });
});
