import { readdir } from "node:fs/promises";
import { expect, test } from "vitest";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { androidAdbServerPort, loadScrcpyServer } from "./android-scrcpy.js";

test("a server that does not match the pinned checksum is refused and not kept", async () => {
  const directory = await createTempDir("amble-scrcpy-");
  try {
    await expect(
      loadScrcpyServer(directory, new AbortController().signal, async () => new Response("other")),
    ).rejects.toThrow("NATIVE_SCRCPY_CHECKSUM_MISMATCH");
    expect(await readdir(directory)).toEqual([]);
  } finally {
    await removeTempDir(directory);
  }
});

test("only the local adb server is used", () => {
  expect(androidAdbServerPort({})).toBe(5037);
  expect(androidAdbServerPort({ ANDROID_ADB_SERVER_PORT: "5040" })).toBe(5040);
  expect(androidAdbServerPort({ ADB_SERVER_SOCKET: "tcp:localhost:5041" })).toBe(5041);
  expect(() => androidAdbServerPort({ ADB_SERVER_SOCKET: "tcp:10.0.0.2:5037" })).toThrow(
    "NATIVE_SCRCPY_UNAVAILABLE",
  );
});
