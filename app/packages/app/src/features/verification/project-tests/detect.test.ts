import { describe, expect, it } from "vitest";
import { detectTestCommand } from "./detect";

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe("detectTestCommand", () => {
  it("finds a declared test script in package.json bytes", () => {
    expect(detectTestCommand(bytes('{"scripts":{"test":"vitest run"}}'))).toEqual({
      script: "test",
      command: "npm",
      args: ["test"],
    });
  });

  it("accepts a plain string manifest", () => {
    expect(detectTestCommand('{"scripts":{"test":"node --test"}}')?.script).toBe("test");
  });

  it("rejects a missing, empty or non-string test script", () => {
    for (const text of [
      "{}",
      '{"scripts":{}}',
      '{"scripts":{"test":""}}',
      '{"scripts":{"test":"   "}}',
      '{"scripts":{"test":42}}',
      '{"scripts":"test"}',
      "[]",
      "null",
      "not json",
    ])
      expect(detectTestCommand(text)).toBeNull();
  });

  it("rejects the npm init placeholder", () => {
    for (const text of [
      '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}',
      '{"scripts":{"test":"echo Error: no test specified && exit 1"}}',
    ])
      expect(detectTestCommand(text)).toBeNull();
  });
});
