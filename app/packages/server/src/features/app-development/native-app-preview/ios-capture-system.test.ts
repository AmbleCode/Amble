import { mkdtemp, readdir, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createSystemIosCaptureOperations } from "./ios-capture-system.js";

const uuid = "12345678-1234-4123-8123-123456789abc";
const roots: string[] = [];
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
async function root() {
  const value = await mkdtemp(path.join(os.tmpdir(), "amble-ios-capture-test-"));
  roots.push(value);
  return value;
}
afterEach(async () => {
  for (const value of roots.splice(0))
    await import("node:fs/promises").then(({ rm }) => rm(value, { recursive: true, force: true }));
});

test("writes to an owned frame path, returns bytes, and cleans it", async () => {
  const scratch = await root();
  const seen: string[] = [];
  const operations = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async (_file, args) => {
      const frame = args.at(-1)!;
      seen.push(frame);
      await writeFile(frame, png);
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  const result = await operations.screenshot(uuid, {
    signal: new AbortController().signal,
    timeoutMs: 1000,
  });
  expect(result.bytes).toEqual(png);
  expect(seen[0]).toMatch(/amble-ios-capture-.*frame\.png$/u);
  expect(await readdir(scratch)).toEqual([]);
});

test("denies symlink output and bounds files", async () => {
  const scratch = await root();
  const outside = path.join(scratch, "outside.png");
  await writeFile(outside, png);
  const operations = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async (_file, args) => {
      await symlink(outside, args.at(-1)!);
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  if (process.platform === "darwin")
    await expect(
      operations.screenshot(uuid, { signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toThrow("IOS_CAPTURE_SYSTEM_FAILED");
  const oversized = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async (_file, args) => {
      await writeFile(args.at(-1)!, new Uint8Array(4 * 1024 * 1024 + 1));
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  const bounded = await oversized.screenshot(uuid, {
    signal: new AbortController().signal,
    timeoutMs: 1000,
  });
  expect(bounded.exitCode).toBe(1);
  expect(bounded.bytes).toHaveLength(0);
});

test("does not create scratch state when already canceled and fails closed off Mac", async () => {
  const scratch = await root();
  const signal = new AbortController();
  signal.abort();
  const operations = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async () => {
      throw new Error("must not run");
    },
  });
  await expect(
    operations.screenshot(uuid, { signal: signal.signal, timeoutMs: 1000 }),
  ).rejects.toThrow();
  expect(await readdir(scratch)).toEqual([]);
  await expect(
    createSystemIosCaptureOperations({ scratchRoot: scratch, env: {}, platform: "win32" }),
  ).rejects.toThrow();
});
