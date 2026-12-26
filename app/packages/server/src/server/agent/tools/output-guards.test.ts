import { expect, test } from "vitest";
import {
  addModelVisibleStructuredContent,
  assertAmbleToolOutputCurrent,
  retainAmbleToolOutputGuard,
} from "./paseo-tool-serialization.js";
import type { AmbleToolResult } from "./types.js";

test("ordinary unguarded text keeps its exact result identity and wire shape", () => {
  const result: AmbleToolResult = { content: [{ type: "text", text: "ordinary" }] };
  expect(addModelVisibleStructuredContent(result)).toBe(result);
  expect(JSON.stringify(result)).toBe('{"content":[{"type":"text","text":"ordinary"}]}');
});

test("already-textual private output is fenced after an awaited continuation", async () => {
  const result: AmbleToolResult = { content: [{ type: "text", text: "private" }] };
  let current = true;
  retainAmbleToolOutputGuard(result, () => {
    if (!current) throw new Error("REVOKED");
  });
  await Promise.resolve().then(() => {
    current = false;
    return undefined;
  });
  expect(() => addModelVisibleStructuredContent(result)).toThrow("REVOKED");
});

test("a model-visible clone retains its original exact output proof without wire properties", () => {
  const original: AmbleToolResult = {
    content: [],
    structuredContent: { privateValue: "snapshot" },
  };
  let current = true;
  retainAmbleToolOutputGuard(original, () => {
    if (!current) throw new Error("REVOKED");
  });
  const visible = addModelVisibleStructuredContent(original);
  expect(visible).not.toBe(original);
  expect(Object.keys(visible).sort()).toEqual(["content", "structuredContent"]);
  current = false;
  expect(() => assertAmbleToolOutputCurrent(visible)).toThrow("REVOKED");
  expect(() => addModelVisibleStructuredContent(visible)).toThrow("REVOKED");
});

test("retaining a later no-op cannot erase an earlier output-authority fence", () => {
  const result: AmbleToolResult = { content: [] };
  const revoked = new Error("original-fence");
  let current = true;
  retainAmbleToolOutputGuard(result, () => {
    if (!current) throw revoked;
  });
  retainAmbleToolOutputGuard(result, () => {});
  current = false;
  expect(() => assertAmbleToolOutputCurrent(result)).toThrow(revoked);
});
