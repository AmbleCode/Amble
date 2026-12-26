import { EventEmitter } from "node:events";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import { PassThrough } from "node:stream";
import { afterEach, expect, test, vi } from "vitest";
import { createLiveTouchRouter, legacyInputShadowed } from "./live-touch.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const UDID = "11111111-2222-3333-4444-555555555555";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

async function rig(flag: string) {
  const cacheRoot = await createTempDir("live-touch-", { cleanup: "manual" });
  roots.push(cacheRoot);
  const run = vi.fn(async (_exe: string, args: readonly string[]) => {
    if (args[0] === "swiftc") {
      await writeFile(args[3]!, "binary");
      return { exitCode: 0, stdout: "", stderr: "" };
    }
    return { exitCode: 0, stdout: `com.apple.coredevice.dtuhidd.active ${flag}`, stderr: "" };
  });
  const written: string[] = [];
  const spawn = vi.fn(() => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      stop: vi.fn(async () => {}),
    });
    child.stdin.on("data", (chunk: Buffer) => written.push(chunk.toString()));
    setTimeout(() => child.stdout.write("ready\n"), 5);
    return child;
  });
  const controller = new AbortController();
  const router = createLiveTouchRouter({
    simulatorId: UDID,
    cacheRoot,
    environment: {},
    signal: controller.signal,
    run: run as never,
    spawn: spawn as never,
    screen: () => ({ width: 200, height: 400 }),
  });
  return { router, run, spawn, written, controller };
}
const touch = (action: string, x: number, y: number) => ({
  kind: "touch",
  action,
  pointerId: 0,
  x,
  y,
});
const handle = (f: Awaited<ReturnType<typeof rig>>, action: string, x: number, y: number) =>
  f.router.handle(touch(action, x, y), () => touch(action, x, y) as never);
const ready = () => new Promise((resolve) => setTimeout(resolve, 80));

test("sends a pointer's press, moves and release live once the helper is ready", async () => {
  const f = await rig("0");
  // The first press starts the helper; XCTest takes that gesture.
  expect(handle(f, "down", 10, 20)).toBe(false);
  expect(handle(f, "up", 10, 20)).toBe(false);
  await ready();
  expect(handle(f, "down", 100, 200)).toBe(true);
  expect(handle(f, "move", 100, 100)).toBe(true);
  expect(handle(f, "up", 100, 40)).toBe(true);
  expect(f.written.join("")).toBe("d 0.50000 0.50000\nm 0.50000 0.25000\nu 0.50000 0.10000\n");
  f.router.stop();
});

test("keeps XCTest when Device Hub has taken the simulator's input", async () => {
  const f = await rig("1");
  handle(f, "down", 10, 20);
  await ready();
  expect(handle(f, "down", 10, 20)).toBe(false);
  expect(f.spawn).not.toHaveBeenCalled();
});

test("leaves other inputs and a second finger to XCTest", async () => {
  const f = await rig("0");
  expect(f.router.handle({ kind: "text", text: "a" }, () => ({}) as never)).toBe(false);
  expect(f.router.handle({ ...touch("down", 1, 1), pointerId: 1 }, () => ({}) as never)).toBe(
    false,
  );
  expect(f.spawn).not.toHaveBeenCalled();
});

test("reads an unreadable input state as taken over", async () => {
  const run = vi.fn(async () => ({ exitCode: 1, stdout: "", stderr: "" }));
  await expect(
    legacyInputShadowed({
      simulatorId: UDID,
      cacheRoot: os.tmpdir(),
      environment: {},
      signal: new AbortController().signal,
      run: run as never,
    }),
  ).resolves.toBe(true);
});
