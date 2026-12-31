import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { createXCTestIpcFilesystem } from "./xctest-filesystem.js";
import { createNativeInteractionSession } from "./interaction.js";
import { createXCTestInputBridge } from "./xctest-input.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

async function fixture() {
  const root = await createTempDir("amble-xctest-fs-", { cleanup: "manual" });
  const directory = path.join(root, "ipc");
  await mkdir(directory);
  return { root, directory };
}

test("writes atomically with fixed names and reads bounded content", async () => {
  const f = await fixture();
  const fs = await createXCTestIpcFilesystem(f);
  await fs.writeAtomic("request.json", '{"ok":true}');
  expect(await fs.read("request.json", 100)).toBe('{"ok":true}');
  await fs.remove("request.json");
  await removeTempDir(f.root);
});

test("rejects traversal, arbitrary names, and oversized writes", async () => {
  const f = await fixture();
  const fs = await createXCTestIpcFilesystem(f);
  await expect(fs.read("../../secret", 100)).rejects.toThrow("IOS_XCTEST_IPC_PATH_DENIED");
  await expect(fs.writeAtomic("evil.json", "x")).rejects.toThrow("IOS_XCTEST_IPC_PATH_DENIED");
  await expect(fs.writeAtomic("request.json", "x".repeat(16 * 1024 + 1))).rejects.toThrow(
    "IOS_XCTEST_IPC_PATH_DENIED",
  );
  await removeTempDir(f.root);
});

test("accepts the capture request and reads only a bounded regular frame", async () => {
  const f = await fixture();
  const fs = await createXCTestIpcFilesystem(f);
  await fs.writeAtomic("capture-request.json", "{}");
  await expect(fs.writeAtomic("capture-response.json", "{}")).rejects.toThrow(
    "IOS_XCTEST_IPC_PATH_DENIED",
  );
  await expect(fs.read("frame.png", 100)).rejects.toThrow("IOS_XCTEST_IPC_PATH_DENIED");
  const frame = path.join(f.directory, "frame.png");
  await writeFile(frame, new Uint8Array([1, 2, 3]));
  await expect(fs.readFrame()).resolves.toEqual(new Uint8Array([1, 2, 3]));
  await writeFile(frame, new Uint8Array(NATIVE_PREVIEW_MAX_FRAME_BYTES + 1));
  await expect(fs.readFrame()).rejects.toThrow("IOS_XCTEST_IPC_PATH_DENIED");
  await rm(frame);
  // A directory junction needs no privilege on Windows; a file link does on some systems.
  await symlink(f.root, frame, process.platform === "win32" ? "junction" : "dir");
  await expect(fs.readFrame()).rejects.toThrow("IOS_XCTEST_IPC_PATH_DENIED");
  await removeTempDir(f.root);
});

test("rejects an IPC directory that resolves outside the approved root", async () => {
  const f = await fixture();
  const outside = await createTempDir("amble-xctest-outside-", { cleanup: "manual" });
  const link = path.join(f.root, "escape");
  try {
    await symlink(outside, link, process.platform === "win32" ? "junction" : "dir");
    await expect(createXCTestIpcFilesystem({ root: f.root, directory: link })).rejects.toThrow(
      "IOS_XCTEST_IPC_PATH_DENIED",
    );
  } finally {
    await removeTempDir(f.root);
    await removeTempDir(outside);
  }
});

test("revalidates the owned directory and authorization before operations", async () => {
  const f = await fixture();
  let allowed = true;
  const fs = await createXCTestIpcFilesystem({ ...f, authorize: () => allowed });
  allowed = false;
  await expect(fs.remove("response.json")).rejects.toThrow("IOS_XCTEST_IPC_PATH_DENIED");
  await removeTempDir(f.root);
});

test("integrates the real filesystem adapter with the XCTest input bridge", async () => {
  const f = await fixture();
  const token = "b".repeat(64);
  await writeFile(
    path.join(f.directory, "ready.json"),
    JSON.stringify({ token, ready: true, width: 320, height: 640 }),
  );
  const filesystem = await createXCTestIpcFilesystem(f);
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    grant: "control",
    leaseSignal: new AbortController().signal,
    authorization: { authorize: () => true },
  });
  const bridge = await createXCTestInputBridge({
    ipcDirectory: f.directory,
    token,
    session,
    filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: async () => true,
    timeoutMs: 1000,
  });
  const pending = bridge.sendInput({
    sessionId: "session",
    grantId: "grant",
    generation: 1,
    sequence: 0,
    input: { kind: "text", text: "hello" },
  });
  // Wait on state (the request file appearing), not a fixed handful of short
  // polls: a loaded runner can take longer than that to write the request.
  const state = { settled: false };
  const watched = (async () => {
    try {
      await pending;
    } catch {
      // The outcome is checked by `await pending` below.
    }
    state.settled = true;
  })();
  let answeredRequest = false;
  while (!state.settled && !answeredRequest) {
    try {
      const request = JSON.parse(
        await readFile(path.join(f.directory, "request.json"), "utf8"),
      ) as { token: string; sequence: number };
      await writeFile(
        path.join(f.directory, "response.json"),
        JSON.stringify({ token: request.token, sequence: request.sequence, ok: true }),
      );
      answeredRequest = true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
  await watched;
  await pending;
  await bridge.stop();
  await removeTempDir(f.root);
});

test("removing from a folder already cleared away is not a failure", async () => {
  const f = await fixture();
  const fs = await createXCTestIpcFilesystem(f);
  await rm(f.directory, { recursive: true });
  await expect(fs.remove("request.json")).resolves.toBeUndefined();
  await removeTempDir(f.root);
});
