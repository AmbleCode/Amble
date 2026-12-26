import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../../../../test-utils/temp-dir.js";

const require = createRequire(import.meta.url);
const { verifyPreparedSpeechTarget, isPendingTarget } = require("./check-package.cjs") as {
  verifyPreparedSpeechTarget(dist: string, platform: string, arch: string): void;
  isPendingTarget(descriptor: unknown, target: string): boolean;
};

const source = readFileSync(path.join(__dirname, "source.json"), "utf8");
const roots: string[] = [];

function stage(): string {
  const dist = createTempDirSync("speech-dist-", { cleanup: "manual" });
  roots.push(dist);
  for (const layout of ["server", "src"]) {
    const runtime = path.join(dist, layout, "server/speech/providers/local/sherpa/native-runtime");
    mkdirSync(runtime, { recursive: true });
    writeFileSync(path.join(runtime, "source.json"), source);
  }
  return dist;
}

afterEach(() => {
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

test("a target that is not qualified is pending; a qualified or unknown one is not", () => {
  const descriptor = JSON.parse(source);
  expect(isPendingTarget(descriptor, "darwin-arm64")).toBe(true);
  expect(isPendingTarget(descriptor, "win32-x64")).toBe(false);
  expect(isPendingTarget(descriptor, "plan9-mips")).toBe(false);
});

test("a pending target packages with no native speech payload", () => {
  expect(() => verifyPreparedSpeechTarget(stage(), "darwin", "arm64")).not.toThrow();
});

test("a pending target refuses a staged payload, so an unqualified binary is never shipped", () => {
  const dist = stage();
  mkdirSync(
    path.join(
      dist,
      "server/server/speech/providers/local/sherpa/native-runtime/assets/darwin-arm64",
    ),
    { recursive: true },
  );
  expect(() => verifyPreparedSpeechTarget(dist, "darwin", "arm64")).toThrow(
    "NATIVE_SPEECH_UNQUALIFIED_PAYLOAD_PRESENT",
  );
});

test("a qualified target still needs its verified payload", () => {
  expect(() => verifyPreparedSpeechTarget(stage(), "win32", "x64")).toThrow();
});
