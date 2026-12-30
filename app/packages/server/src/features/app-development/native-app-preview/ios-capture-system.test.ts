import { readdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createSystemIosCaptureOperations } from "./ios-capture-system.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const uuid = "12345678-1234-4123-8123-123456789abc";
const roots: string[] = [];
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
async function root() {
  const value = await createTempDir("amble-ios-capture-test-", { cleanup: "manual" });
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
      await writeFile(args.at(-1)!, new Uint8Array(NATIVE_PREVIEW_MAX_FRAME_BYTES + 1));
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  const bounded = await oversized.screenshot(uuid, {
    signal: new AbortController().signal,
    timeoutMs: 1000,
  });
  expect(bounded.exitCode).toBe(1);
  expect(bounded.bytes).toHaveLength(0);
  // A 13-inch iPad home screen: larger than the old 4 MiB limit.
  const tablet = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async (_file, args) => {
      await writeFile(args.at(-1)!, new Uint8Array(5_027_363));
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  const large = await tablet.screenshot(uuid, {
    signal: new AbortController().signal,
    timeoutMs: 1000,
  });
  expect(large.bytes).toHaveLength(5_027_363);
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

test("names the primary screen when a device with two screens asks for one", async () => {
  const scratch = await root();
  const calls: string[][] = [];
  const operations = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async (_file, args) => {
      calls.push([...args]);
      if (args[0] === "devicectl") return { exitCode: 1, stdout: "", stderr: "" };
      if (!args.includes("--display=1"))
        return {
          exitCode: 22,
          stdout: "",
          stderr: [
            "Cannot choose between 2 displays. Specify one with --display:",
            "    --display=3  LCD-1 (primary-1) 2007x2853",
            "    --display=1  LCD (primary) 1398x2034",
          ].join("\n"),
        };
      await writeFile(args.at(-1)!, png);
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  const result = await operations.screenshot(uuid, {
    signal: new AbortController().signal,
    timeoutMs: 1000,
  });
  expect(result.bytes).toEqual(png);
  expect(calls).toHaveLength(3);
  expect(calls[1]?.[0]).toBe("devicectl");
  expect(calls[2]).toContain("--display=1");
});

test("follows the lit screen of an opened folding device", async () => {
  const scratch = await root();
  const calls: string[][] = [];
  const operations = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async (_file, args) => {
      calls.push([...args]);
      if (args[0] === "devicectl") {
        const displays = [
          { displayId: 1, active: false },
          { displayId: 3, active: true },
        ];
        return { exitCode: 0, stdout: JSON.stringify({ result: { displays } }), stderr: "" };
      }
      if (!args.some((arg) => arg.startsWith("--display=")))
        return { exitCode: 22, stdout: "", stderr: "    --display=1  LCD (primary) 1398x2034" };
      await writeFile(args.at(-1)!, png);
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  await operations.screenshot(uuid, { signal: new AbortController().signal, timeoutMs: 1000 });
  expect(calls.at(-1)).toContain("--display=3");
});

test("names the first screen when an unnamed capture is an invalid argument", async () => {
  const scratch = await root();
  const calls: string[][] = [];
  const operations = await createSystemIosCaptureOperations({
    scratchRoot: scratch,
    env: {},
    platform: "darwin",
    runCommand: async (_file, args) => {
      calls.push([...args]);
      if (args[0] === "devicectl") return { exitCode: 1, stdout: "", stderr: "" };
      if (!args.includes("--display=1"))
        return { exitCode: 22, stdout: "", stderr: "Error: Invalid argument" };
      await writeFile(args.at(-1)!, png);
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  });
  const result = await operations.screenshot(uuid, {
    signal: new AbortController().signal,
    timeoutMs: 1000,
  });
  expect(result.bytes).toEqual(png);
  expect(calls.at(-1)).toContain("--display=1");
});
