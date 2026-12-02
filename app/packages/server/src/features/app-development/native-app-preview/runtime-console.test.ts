import { expect, test, vi } from "vitest";
import { createNativeRuntimeConsole } from "./runtime-console.js";
import { NativeRuntimeConsoleSchema } from "@getpaseo/protocol/native-preview-control";

function fixture(admitSource = async (_path: string): Promise<string | null> => "lib/界.dart") {
  const lease = new AbortController();
  let allowed = true;
  const changed = vi.fn();
  const console = createNativeRuntimeConsole({
    root: "/approved",
    signal: lease.signal,
    authorize: () => allowed,
    admitSource,
    changed,
    now: () => 1000,
  });
  const push = (text: string, level: "info" | "error" = "error") =>
    console.push({
      source: "flutter",
      stream: "stdout",
      level,
      chunk: new TextEncoder().encode(text),
    });
  return {
    console,
    push,
    changed,
    lease,
    deny: () => {
      allowed = false;
    },
  };
}
test("classifies split UTF8 and admitted frames while all arbitrary app details stay private", async () => {
  const f = fixture();
  const bytes = new TextEncoder().encode(
    "TypeError PRIVATE token=secret at /approved/lib/界.dart:8:2\n",
  );
  for (const byte of bytes)
    f.console.push({ source: "flutter", stream: "stdout", chunk: Uint8Array.of(byte) });
  await f.console.finish();
  expect(f.console.snapshot().records).toEqual([
    {
      sequence: 1,
      observedAt: 1000,
      source: "flutter",
      level: "error",
      code: "APP_TYPE_ERROR",
      occurrences: 1,
      location: { path: "lib/界.dart", line: 8, column: 2 },
    },
  ]);
  expect(JSON.stringify(f.console.snapshot())).not.toMatch(/PRIVATE|token|secret|approved/u);
  f.console.dispose();
});
test("sustained ordinary output does not prevent a later useful runtime error", async () => {
  const f = fixture(async () => null);
  for (let index = 0; index < 8; index++) {
    f.push("private ordinary message\n".repeat(100), "info");
    await f.console.finish();
  }
  f.push("Unhandled Exception: private password");
  await f.console.finish();
  expect(f.console.snapshot().records.at(-1)).toMatchObject({
    code: "APP_UNHANDLED_EXCEPTION",
    level: "error",
  });
  expect(f.console.snapshot().records[0]?.occurrences).toBe(800);
  expect(NativeRuntimeConsoleSchema.safeParse(f.console.snapshot()).success).toBe(true);
  f.console.dispose();
});
test("bounds line/candidate/state memory and rejects late source admission after revoke", async () => {
  let release!: (value: string) => void;
  const f = fixture(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  f.push("TypeError at /approved/app.dart:3\n");
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  f.deny();
  release("app.dart");
  await f.console.finish();
  expect(f.console.snapshot().records).toEqual([]);
  f.console.dispose();
  const bounded = fixture(async () => null);
  bounded.push("X".repeat(9000) + "\n");
  for (let index = 0; index < 200; index++) {
    bounded.push(index % 2 ? "TypeError\n" : "RangeError\n");
    await bounded.console.finish();
  }
  const result = bounded.console.snapshot();
  expect(result.records.length).toBeLessThanOrEqual(128);
  expect(result.truncated).toBe(true);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(32768);
  bounded.console.dispose();
});
