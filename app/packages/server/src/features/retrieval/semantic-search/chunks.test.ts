import { expect, test } from "vitest";
import { chunkSource, sourcePassage } from "./chunks.js";
import { declarationSpans } from "./declarations.js";

test("installed parser separates actual JS/TS declarations without executing source", async () => {
  const source =
    'throw new Error("never run");\nexport function revokeAccess() {\n  return false;\n}\nexport const grantAccess = () => true;';
  const spans = await declarationSpans("access.ts", source, new AbortController().signal);
  expect(spans).toEqual([
    { line: 2, endLine: 4, name: "revokeAccess" },
    { line: 5, endLine: 5, name: "grantAccess" },
  ]);
  const chunks = chunkSource(source, spans);
  expect(chunks.map(({ line, endLine }) => [line, endLine])).toEqual([
    [1, 1],
    [2, 4],
    [5, 5],
  ]);
  for (const chunk of chunks)
    expect(sourcePassage(source, chunk.line, chunk.endLine)?.text).toBe(chunk.text);
});

test("long functions retain exact ranges, overlap and declaration context within hard bounds", async () => {
  const source = [
    "export function revokeAccess() {",
    ...Array.from({ length: 85 }, (_, i) => `  const value${i} = ${i};`),
    "}",
  ].join("\n");
  const spans = await declarationSpans("access.ts", source, new AbortController().signal);
  const chunks = chunkSource(source, spans);
  expect(chunks.map((chunk) => chunk.line)).toEqual([1, 36, 71]);
  expect(chunks[1]?.context).toBe("revokeAccess");
  for (const chunk of chunks) {
    expect(chunk.endLine - chunk.line).toBeLessThan(40);
    expect(chunk.text.length).toBeLessThanOrEqual(3000);
    expect(sourcePassage(source, chunk.line, chunk.endLine)?.text).toBe(chunk.text);
  }
});

test("other languages use line declarations and headings; parser bounds/cancellation are explicit", async () => {
  expect(
    await declarationSpans("notes.md", "# Access\ntext", new AbortController().signal),
  ).toEqual([]);
  expect(
    chunkSource("preface\n# Access\ntext\n# Revocation\nother").map((chunk) => chunk.line),
  ).toEqual([1, 2, 4]);
  expect(chunkSource("x".repeat(3001))).toEqual([]);
  expect(sourcePassage("one\ntwo", 1, 3)).toBeNull();
  const cancelled = new AbortController();
  cancelled.abort();
  await expect(declarationSpans("access.ts", "", cancelled.signal)).rejects.toThrow(
    "SEMANTIC_SEARCH_CANCELLED",
  );
  const inFlight = new AbortController();
  const pending = declarationSpans("access.ts", "export function guarded() {}", inFlight.signal);
  inFlight.abort();
  await expect(pending).rejects.toThrow("SEMANTIC_SEARCH_CANCELLED");
  await expect(
    declarationSpans("access.ts", "x".repeat(65537), new AbortController().signal),
  ).rejects.toThrow("SEMANTIC_SEARCH_CHUNKING_LIMIT");
  await expect(
    declarationSpans("access.ts", "function f() {}\n".repeat(257), new AbortController().signal),
  ).rejects.toThrow("SEMANTIC_SEARCH_CHUNKING_LIMIT");
});
