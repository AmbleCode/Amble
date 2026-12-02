import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { createCrashLog, type CrashEvent } from "./crash-log.js";

const directories: string[] = [];
afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function fixture(appVersion = "0.1.9") {
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-recovery-"));
  directories.push(directory);
  const record = createCrashLog({ directory: () => directory, appVersion, now: () => 0 });
  return { directory, record, file: path.join(directory, "crash.log") };
}

it("writes timestamp/version/reason/exit code and denies arbitrary fields and private values", () => {
  const f = fixture();
  f.record({ event: "render-process-gone", windowId: 2, reason: "oom", exitCode: 137 });
  f.record({
    event: "did-fail-load",
    errorCode: -105,
    reason: "C:/Users/PRIVATE/key",
    processType: "SECRET",
    url: "paseo://app/?key=TOKEN#PROMPT",
    token: "TOKEN",
    message: "PROMPT",
  } as CrashEvent);
  f.record({ event: "main-uncaught-exception", origin: "unhandledRejection" });
  f.record({ event: "main-uncaught-exception", origin: "C:/Users/PRIVATE/token" } as CrashEvent);
  const contents = readFileSync(f.file, "utf8");
  const lines = contents
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(lines[0]).toEqual({
    timestamp: "1970-01-01T00:00:00.000Z",
    appVersion: "0.1.9",
    event: "render-process-gone",
    windowId: 2,
    reason: "oom",
    exitCode: 137,
  });
  expect(lines[1]).toMatchObject({ reason: "unknown", processType: "Unknown", errorCode: -105 });
  expect(lines[2]).toMatchObject({
    event: "main-uncaught-exception",
    origin: "unhandledRejection",
  });
  expect(lines[3]).toMatchObject({ event: "main-uncaught-exception", origin: "unknown" });
  for (const privateValue of ["PRIVATE", "SECRET", "TOKEN", "PROMPT", "paseo://"])
    expect(contents).not.toContain(privateValue);
  expect(f.record({ event: "SECRET" })).toBe(false);
});

it("rejects path-like app versions and nonnumeric details", () => {
  const f = fixture("C:/Users/PRIVATE/token");
  f.record({
    event: "unresponsive",
    exitCode: "SECRET",
    windowId: Infinity,
  } as unknown as CrashEvent);
  expect(JSON.parse(readFileSync(f.file, "utf8"))).toEqual({
    timestamp: "1970-01-01T00:00:00.000Z",
    appVersion: "unknown",
    event: "unresponsive",
  });
});

it("rotates at one MiB retaining only one prior file", () => {
  const f = fixture();
  writeFileSync(f.file, "x".repeat(1024 * 1024));
  writeFileSync(path.join(f.directory, "crash.old.log"), "obsolete");
  expect(f.record({ event: "unresponsive" })).toBe(true);
  expect(statSync(path.join(f.directory, "crash.old.log")).size).toBe(1024 * 1024);
  expect(statSync(f.file).size).toBeLessThan(1024);
});

it("returns unavailable without throwing or serializing filesystem failures", () => {
  const f = fixture();
  writeFileSync(f.file, "occupied");
  const record = createCrashLog({
    directory: () => path.join(f.file, "child"),
    appVersion: "0.1.9",
  });
  expect(record({ event: "unresponsive" })).toBe(false);
});
