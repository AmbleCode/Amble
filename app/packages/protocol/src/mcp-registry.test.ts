import { describe, expect, test } from "vitest";
import { mcpToolFilterAllows } from "./mcp-registry";

describe("mcpToolFilterAllows", () => {
  test("keeps all tools without a filter", () => {
    expect(mcpToolFilterAllows(undefined, "search")).toBe(true);
    expect(mcpToolFilterAllows({}, "search")).toBe(true);
  });

  test("include globs limit exposure and exclude globs win", () => {
    const filter = { include: ["search_*", "read_file"], exclude: ["search_secret"] };
    expect(mcpToolFilterAllows(filter, "search_docs")).toBe(true);
    expect(mcpToolFilterAllows(filter, "read_file")).toBe(true);
    expect(mcpToolFilterAllows(filter, "search_secret")).toBe(false);
    expect(mcpToolFilterAllows(filter, "write_file")).toBe(false);
  });

  test("treats regex punctuation in tool names literally", () => {
    expect(mcpToolFilterAllows({ include: ["read.file+"] }, "read.file+")).toBe(true);
    expect(mcpToolFilterAllows({ include: ["read.file+"] }, "readXfile+")).toBe(false);
  });
});
