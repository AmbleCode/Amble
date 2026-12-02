import { expect, test, vi } from "vitest";
import type { StoreReleaseEnvironment } from "./inspect.js";
import {
  TOOL_FOUND_TTL_MS,
  TOOL_MISSING_TTL_MS,
  findExecutableOnPath,
  probeToolchainOnce,
} from "./toolchain-probe.js";

function fakeEnv(existing: string[], pathValue: string, platform: NodeJS.Platform = "linux") {
  return {
    env: { PATH: pathValue },
    exists: (path: string) => existing.includes(path),
    join: (...parts: string[]) => parts.join(platform === "win32" ? "\\" : "/"),
    platform,
  } as unknown as StoreReleaseEnvironment;
}

test("a tool on the PATH is found without starting it", () => {
  const env = fakeEnv(["/usr/local/bin/fastlane"], "/usr/bin:/usr/local/bin");
  expect(findExecutableOnPath(env, "fastlane")).toBe(true);
  expect(findExecutableOnPath(env, "gradle")).toBe(false);
});

test("on Windows the launcher suffixes count", () => {
  const env = fakeEnv(
    [String.raw`C:\Ruby\bin\fastlane.bat`],
    String.raw`C:\Windows;C:\Ruby\bin`,
    "win32",
  );
  expect(findExecutableOnPath(env, "fastlane")).toBe(true);
  expect(findExecutableOnPath(fakeEnv([], String.raw`C:\Windows`, "win32"), "fastlane")).toBe(
    false,
  );
});

test("concurrent callers share one probe, and a present tool is remembered", async () => {
  const env = fakeEnv([], "");
  const run = vi.fn(async () => ({ ok: true, stdout: "", stderr: "" }));
  let now = 1_000;
  const clock = () => now;
  const [a, b] = await Promise.all([
    probeToolchainOnce(env, "java", run, clock),
    probeToolchainOnce(env, "java", run, clock),
  ]);
  expect(a.ok && b.ok).toBe(true);
  expect(run).toHaveBeenCalledTimes(1);
  now += TOOL_FOUND_TTL_MS - 1;
  await probeToolchainOnce(env, "java", run, clock);
  expect(run).toHaveBeenCalledTimes(1);
  now += 2;
  await probeToolchainOnce(env, "java", run, clock);
  expect(run).toHaveBeenCalledTimes(2);
});

test("a missing tool is asked again almost at once, so installing it shows on the next check", async () => {
  const env = fakeEnv([], "");
  const run = vi.fn(async () => ({ ok: false, stdout: "", stderr: "not found" }));
  let now = 1_000;
  const clock = () => now;
  await probeToolchainOnce(env, "ruby", run, clock);
  await probeToolchainOnce(env, "ruby", run, clock);
  expect(run).toHaveBeenCalledTimes(1);
  now += TOOL_MISSING_TTL_MS + 1;
  await probeToolchainOnce(env, "ruby", run, clock);
  expect(run).toHaveBeenCalledTimes(2);
});

test("environments do not share answers", async () => {
  const run = vi.fn(async () => ({ ok: true, stdout: "", stderr: "" }));
  await probeToolchainOnce(fakeEnv([], ""), "java", run);
  await probeToolchainOnce(fakeEnv([], ""), "java", run);
  expect(run).toHaveBeenCalledTimes(2);
});
