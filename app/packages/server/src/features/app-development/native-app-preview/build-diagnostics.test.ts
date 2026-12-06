import { expect, test, vi } from "vitest";
import { NativeBuildDiagnosticsSchema } from "@getpaseo/protocol/native-preview-control";
import {
  createNativeBuildDiagnostics,
  NATIVE_BUILD_DIAGNOSTICS_MAX_INPUT_BYTES,
} from "./build-diagnostics.js";

function fixture(
  admitSource = async (candidate: string) =>
    candidate.includes("src/") ? candidate.slice(candidate.indexOf("src/")) : null,
) {
  const controller = new AbortController();
  let authorized = true;
  const changed = vi.fn();
  const collector = createNativeBuildDiagnostics({
    root: process.cwd(),
    signal: controller.signal,
    authorize: () => authorized,
    admitSource,
    changed,
  });
  const push = (text: string, stream: "stdout" | "stderr" = "stdout") =>
    collector.push({ stream, chunk: Buffer.from(text) });
  return {
    collector,
    push,
    changed,
    controller,
    revoke: () => {
      authorized = false;
    },
  };
}

test("Dart compiler errors retain safe classifications and admitted source positions without names or snippets", async () => {
  const f = fixture(async (candidate) => (candidate === "lib/main.dart" ? candidate : null));
  f.push(
    "lib/main.dart:3:4: Error: The method 'PRIVATE_METHOD' isn't defined for the type 'PRIVATE_TYPE'.\n",
  );
  f.push(
    "lib/main.dart:8:2: Error: A value of type 'PRIVATE_A' can't be assigned to a variable of type 'PRIVATE_B'.\n",
  );
  await f.collector.finish();
  expect(f.collector.snapshot().issues).toEqual([
    {
      severity: "error",
      message: "Unresolved reference.",
      location: { path: "lib/main.dart", line: 3, column: 4 },
    },
    {
      severity: "error",
      message: "Cannot convert a value to the expected type.",
      location: { path: "lib/main.dart", line: 8, column: 2 },
    },
  ]);
  expect(JSON.stringify(f.collector.snapshot())).not.toContain("PRIVATE");
  f.collector.dispose();
});

test("parses Swift, Clang, Kotlin and Java into useful safe diagnostics and admitted locations", async () => {
  const f = fixture();
  f.push("SwiftCompile normal arm64 /outside/secret.swift\n");
  f.push("/project/src/App.swift:12:8: error: cannot find 'PRIVATE_TOKEN' in scope\n");
  f.push("    let x = PRIVATE_TOKEN\n    ^\n");
  f.push("/project/src/a.c:4:2: fatal error: 'PRIVATE_PATH' file not found\n", "stderr");
  f.push("e: file:///project/src/Main.kt:7:9 Unresolved reference: PRIVATE_VALUE\n", "stderr");
  f.push("e: /project/src/Other.kt: (8, 2): Type mismatch: PRIVATE_VALUE\n");
  f.push("src/Main.java:11: error: cannot find symbol\n");
  f.push("Ld /outside/private\n");
  await f.collector.finish();
  const snapshot = f.collector.snapshot();
  expect(snapshot.stage).toBe("linking");
  expect(snapshot.completedUnits).toBe(1);
  expect(snapshot.issues).toEqual([
    {
      severity: "error",
      message: "Cannot find a declaration in scope.",
      location: { path: "src/App.swift", line: 12, column: 8 },
    },
    {
      severity: "error",
      message: "A required header file could not be found.",
      location: { path: "src/a.c", line: 4, column: 2 },
    },
    {
      severity: "error",
      message: "Unresolved reference.",
      location: { path: "src/Main.kt", line: 7, column: 9 },
    },
    {
      severity: "error",
      message: "Cannot convert a value to the expected type.",
      location: { path: "src/Other.kt", line: 8, column: 2 },
    },
    {
      severity: "error",
      message: "Unresolved reference.",
      location: { path: "src/Main.java", line: 11 },
    },
  ]);
  expect(JSON.stringify(snapshot)).not.toMatch(/PRIVATE|outside|file:\/\/|let x/u);
  expect(NativeBuildDiagnosticsSchema.safeParse(snapshot).success).toBe(true);
  f.collector.dispose();
});

test("handles split UTF8, independent streams, CRLF, terminal output and deduplication", async () => {
  const f = fixture();
  const bytes = Buffer.from("/root/src/界.swift:3:2: warning: deprecated PRIVATE\r\n");
  for (const byte of bytes) f.collector.push({ stream: "stdout", chunk: Uint8Array.of(byte) });
  f.push("error: unknown PRIVATE=/outside/secret\n", "stderr");
  f.push("/root/src/界.swift:3:2: warning: deprecated PRIVATE\r\n");
  f.push("note: PRIVATE source text", "stderr");
  await f.collector.finish();
  expect(f.collector.snapshot().issues).toHaveLength(3);
  expect(f.collector.snapshot().issues[0]).toMatchObject({
    severity: "warning",
    location: { path: "src/界.swift", line: 3 },
  });
  expect(JSON.stringify(f.collector.snapshot())).not.toContain("PRIVATE");
  f.collector.dispose();
});

test("bounds lines, candidate queues, issue count and encoded response bytes", async () => {
  const f = fixture(async () => `src/${"界".repeat(150)}.swift`);
  f.push("x".repeat(9000) + "\n");
  for (let line = 1; line <= 150; line++) f.push(`/src/App.swift:${line}: error: PRIVATE\n`);
  await f.collector.finish();
  const snapshot = f.collector.snapshot();
  expect(snapshot.truncated).toBe(true);
  expect(snapshot.issues.length).toBeGreaterThan(0);
  expect(snapshot.issues.length).toBeLessThanOrEqual(64);
  expect(Buffer.byteLength(JSON.stringify(snapshot))).toBeLessThanOrEqual(32768);
  expect(NativeBuildDiagnosticsSchema.safeParse(snapshot).success).toBe(true);
  f.collector.dispose();
});

test("revocation during path admission suppresses outgoing results and disposal clears retained observations", async () => {
  let resolve!: (value: string) => void;
  const f = fixture(
    () =>
      new Promise<string>((done) => {
        resolve = done;
      }),
  );
  f.push("/root/src/App.swift:1: error: PRIVATE\n");
  await Promise.resolve();
  f.revoke();
  resolve("src/App.swift");
  await f.collector.finish();
  expect(f.changed).not.toHaveBeenCalled();
  expect(f.collector.snapshot().issues).toEqual([]);
  f.controller.abort();
  expect(f.collector.snapshot().issues).toEqual([]);
});

test("external paths and throwing observers do not disclose raw diagnostics or interrupt collection", async () => {
  const f = fixture(async () => null);
  f.changed.mockImplementation(() => {
    throw new Error("observer");
  });
  f.push("/private/credentials.swift:2: error: PRIVATE secret=password\n");
  await f.collector.finish();
  expect(f.collector.snapshot().issues).toEqual([
    { severity: "error", message: "The compiler reported an error." },
  ]);
  f.collector.dispose();
});

test("Windows compiler paths with spaces retain coordinates without exposing host roots", async () => {
  const admit = vi.fn(async () => "app/src/Main.kt");
  const f = fixture(admit);
  f.push("e: C:\\Work Area\\project\\app\\src\\Main.kt:19:7 Unresolved reference: PRIVATE\n");
  await f.collector.finish();
  expect(admit).toHaveBeenCalledWith("C:\\Work Area\\project\\app\\src\\Main.kt");
  expect(f.collector.snapshot().issues[0]).toEqual({
    severity: "error",
    message: "Unresolved reference.",
    location: { path: "app/src/Main.kt", line: 19, column: 7 },
  });
  expect(JSON.stringify(f.collector.snapshot())).not.toMatch(/Work Area|PRIVATE/u);
  f.collector.dispose();
});

test("input bytes are bounded even when chunks do not contain a newline", async () => {
  const f = fixture();
  f.collector.push({
    stream: "stdout",
    chunk: new Uint8Array(NATIVE_BUILD_DIAGNOSTICS_MAX_INPUT_BYTES + 1),
  });
  f.push("error: PRIVATE\n");
  await f.collector.finish();
  expect(f.collector.snapshot()).toMatchObject({ truncated: true, issues: [] });
  f.collector.dispose();
});

test("routine output beyond 256 KiB does not hide a final compiler error or split UTF8 source location", async () => {
  const f = fixture();
  const routine = Buffer.from("routine build output\n".repeat(16000));
  expect(routine.byteLength).toBeGreaterThan(256 * 1024);
  for (let offset = 0; offset < routine.byteLength; offset += 65536)
    f.collector.push({ stream: "stdout", chunk: routine.subarray(offset, offset + 65536) });
  const error = Buffer.from("/root/src/界.swift:21:4: error: cannot find 'PRIVATE' in scope");
  for (const byte of error) f.collector.push({ stream: "stderr", chunk: Uint8Array.of(byte) });
  await f.collector.finish();
  expect(f.collector.snapshot().issues).toEqual([
    {
      severity: "error",
      message: "Cannot find a declaration in scope.",
      location: { path: "src/界.swift", line: 21, column: 4 },
    },
  ]);
  expect(f.collector.snapshot().truncated).toBe(false);
  f.collector.dispose();
});

test("a bounded warning flood cannot crowd the final compiler error out of the issue list", async () => {
  const f = fixture();
  for (let line = 1; line <= 200; line++)
    f.push(`/root/src/App.swift:${line}: warning: deprecated PRIVATE\n`);
  f.push("/root/src/App.swift:300: error: cannot find 'PRIVATE' in scope\n");
  await f.collector.finish();
  const snapshot = f.collector.snapshot();
  expect(snapshot.issues).toHaveLength(64);
  expect(snapshot.truncated).toBe(true);
  expect(snapshot.issues.at(-1)).toEqual({
    severity: "error",
    message: "Cannot find a declaration in scope.",
    location: { path: "src/App.swift", line: 300 },
  });
  f.collector.dispose();
});

test("Gradle's missing SDK platform and unaccepted licence lines become fixed messages without the platform or path", async () => {
  const f = fixture();
  f.push(
    "* What went wrong:\nCould not determine the dependencies of task ':app:compileDebugJavaWithJavac'.\n> Failed to find target with hash string 'android-35' in: C:/Users/Someone/Android/Sdk\n",
    "stderr",
  );
  f.push(
    "> Failed to install the following Android SDK packages as some licences have not been accepted.\n",
    "stderr",
  );
  await f.collector.finish();
  const state = f.collector.snapshot();
  expect(NativeBuildDiagnosticsSchema.parse(state).issues).toEqual([
    { severity: "error", message: "A required Android SDK platform is not installed." },
    { severity: "error", message: "Android SDK licences have not been accepted." },
  ]);
  expect(JSON.stringify(state)).not.toContain("android-35");
  const g = fixture();
  g.push(
    "  1.  Dependency 'androidx.navigation3:navigation3-ui-android:1.2.0-alpha04' requires libraries and applications that\n           depend on it to compile against version 37 or later of the\n",
    "stderr",
  );
  await g.collector.finish();
  expect(g.collector.snapshot().issues).toEqual([
    { severity: "error", message: "A required Android SDK platform is not installed." },
  ]);
  g.collector.dispose();
  expect(JSON.stringify(state)).not.toContain("Someone");
  f.collector.dispose();
});
